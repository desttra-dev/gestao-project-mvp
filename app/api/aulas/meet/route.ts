export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { meetConfigured } from '@/lib/google-meet'
import { atualizarAgenda } from '@/lib/agenda'
import { criarSalaMeet, enviarEmailsDaAula, incluirCoorganizador } from '@/lib/agendamento'
import { fusoDoAluno } from '@/lib/fuso'

/**
 * Aula sem sala do Meet: cria a sala (para ela e as próximas da série) e avisa por e-mail.
 * Aula que já tem sala: só confere se o professor atual é coorganizador.
 * Com `somenteConferir`, nunca cria sala nem manda e-mail.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Não autorizado' }, { status: 401 })

  const { aulaId, somenteConferir } = await request.json() as { aulaId?: string; somenteConferir?: boolean }
  if (!aulaId) return Response.json({ error: 'aulaId obrigatório' }, { status: 400 })

  const { data: aula } = await supabase.from('classes')
    .select('*, student:students(name, email, responsible_email, country, phone, responsible_phone), professor:professors(name, email)')
    .eq('id', aulaId).single()
  if (!aula) return Response.json({ error: 'Aula não encontrada' }, { status: 404 })

  if (aula.meet_space_name) {
    if (!meetConfigured() || aula.professor?.email === aula.meet_cohost_email) return Response.json({ ok: true, avisos: [] })
    const { email, aviso } = await incluirCoorganizador(aula.meet_space_name, aula.professor?.email)
    if (email) {
      await supabase.from('classes').update({ meet_cohost_email: email })
        .eq('meet_space_name', aula.meet_space_name).eq('teacher_id', aula.teacher_id)
    }
    return Response.json({ ok: true, avisos: aviso ? [aviso] : [] })
  }
  if (somenteConferir) return Response.json({ ok: true, avisos: [] })
  if (!meetConfigured()) return Response.json({ error: 'O Google Meet ainda não foi autorizado no sistema.' }, { status: 409 })

  let aulas = [{ id: aula.id, scheduledAt: aula.scheduled_at, endsAt: aula.ends_at }]
  if (aula.series_id) {
    const { data: proximas } = await supabase.from('classes').select('id, scheduled_at, ends_at')
      .eq('series_id', aula.series_id).eq('status', 'agendada').eq('teacher_id', aula.teacher_id)
      .is('meet_space_name', null)
      .gt('scheduled_at', aula.scheduled_at).order('scheduled_at')
    aulas = aulas.concat((proximas ?? []).map(c => ({ id: c.id, scheduledAt: c.scheduled_at, endsAt: c.ends_at })))
  }

  const sala = await criarSalaMeet(supabase, aulas.map(a => a.id), aula.professor?.email)
  if (!sala.joinUrl) return Response.json({ error: sala.avisos[0] }, { status: 502 })
  sala.avisos.push(...await atualizarAgenda(supabase, aulas.map(a => a.id)))

  await enviarEmailsDaAula({
    motivo: 'novo-link', aulas, sala,
    professorName: aula.professor?.name ?? 'Professor', professorEmail: aula.professor?.email,
    studentName: aula.student?.name ?? 'Aluno', studentEmail: aula.student?.email,
    responsibleEmail: aula.student?.responsible_email,
    subject: aula.subject, level: aula.level, notes: aula.notes,
    fusoFamilia: fusoDoAluno(aula.student),
  })
  return Response.json({ ok: true, joinUrl: sala.joinUrl, total: aulas.length, avisos: sala.avisos })
}
