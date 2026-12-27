import { createClient } from '@/lib/supabase/server'
import { linkDaAula } from '@/lib/aula-link'
import { subjectLabels } from '@/lib/labels'
import { mesmoTelefone, padraoTelefone } from '@/lib/telefone'

// Dados do aluno para a tela de Conversas (que é do CRM), a partir do telefone da conversa.
// ATENÇÃO: o formato da resposta está copiado no CRM, em conversas/aluno-painel.tsx.

const H = 3600_000
type Pessoa = { name: string } | null

export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Entre de novo' }, { status: 401 })

  const telefone = new URL(request.url).searchParams.get('telefone') ?? ''
  if (!/^\d{8,15}$/.test(telefone)) return Response.json({ error: 'Telefone inválido' }, { status: 400 })

  const padrao = padraoTelefone(telefone)
  const { data: candidatos, error } = await supabase.from('students')
    .select('id, name, status, country, phone, responsible_name, responsible_phone')
    .or(`phone.ilike.${padrao},responsible_phone.ilike.${padrao}`)
    .order('name')
  if (error) return falha(error.message)

  const encontrados = (candidatos ?? []).flatMap(s => {
    const responsavel = mesmoTelefone(telefone, s.responsible_phone, s.country)
    if (!responsavel && !mesmoTelefone(telefone, s.phone, s.country)) return []
    return [{ ...s, responsavel }]
  })

  try {
    const alunos = await Promise.all(encontrados.map(async s => ({
      id: s.id, nome: s.name, situacao: s.status,
      responsavel: s.responsavel ? (s.responsible_name || 'Responsável') : null,
      ...await aulasDoAluno(supabase, s.id),
    })))
    return Response.json({ alunos }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    return falha(e instanceof Error ? e.message : String(e))
  }
}

function falha(motivo: string) {
  console.error('[conversa/aluno]', motivo)
  return Response.json({ error: 'Não foi possível buscar o aluno' }, { status: 500 })
}

async function aulasDoAluno(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const agora = Date.now()
  const aulas = () => supabase.from('classes')
    .select('id, scheduled_at, ends_at, subject, meet_join_url, zoom_join_url, professor:professors(name)')
    .eq('student_id', id).not('status', 'in', '("cancelada","remarcada")')

  const [proximas, passadas] = await Promise.all([
    // Começa 4 h antes para incluir a aula que está acontecendo agora
    aulas().gte('scheduled_at', new Date(agora - 4 * H).toISOString()).order('scheduled_at').limit(10),
    aulas().lte('scheduled_at', new Date(agora).toISOString()).order('scheduled_at', { ascending: false }).limit(60),
  ])
  if (proximas.error) throw new Error(proximas.error.message)
  if (passadas.error) throw new Error(passadas.error.message)

  const fim = (a: { scheduled_at: string; ends_at: string | null }) =>
    a.ends_at ? Date.parse(a.ends_at) : Date.parse(a.scheduled_at) + H
  const p = proximas.data.find(a => fim(a) > agora)

  return {
    proxima: p ? {
      id: p.id, inicio: p.scheduled_at, fim: p.ends_at, agora: Date.parse(p.scheduled_at) <= agora,
      materia: p.subject ? (subjectLabels[p.subject] ?? p.subject) : null,
      professor: (p.professor as unknown as Pessoa)?.name ?? null,
      link: linkDaAula(p),
    } : null,
    gravacao: await ultimaGravacao(supabase, passadas.data),
  }
}

async function ultimaGravacao(
  supabase: Awaited<ReturnType<typeof createClient>>, aulas: { id: string; scheduled_at: string }[],
) {
  if (!aulas.length) return null
  const { data, error } = await supabase.from('class_recordings')
    .select('class_id, view_url, started_at, emailed_to, expires_at, keep')
    .in('class_id', aulas.map(a => a.id)).is('deleted_at', null)
    .order('started_at', { ascending: false }).limit(20)
  if (error) throw new Error(error.message)
  if (!data.length) return null

  // Uma aula pode ter mais de um vídeo, quando a gravação foi interrompida
  const partes = data.filter(g => g.class_id === data[0].class_id).reverse()
  return {
    dia: aulas.find(a => a.id === partes[0].class_id)?.scheduled_at ?? partes[0].started_at,
    links: partes.map(g => g.view_url),
    enviada: partes.every(g => g.emailed_to),
    ate: partes[0].keep ? null : partes[0].expires_at,
  }
}
