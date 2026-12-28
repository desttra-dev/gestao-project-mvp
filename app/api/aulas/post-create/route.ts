export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { atualizarAgenda } from '@/lib/agenda'
import { criarSala, enviarEmailsDaAula, type AulaHorario } from '@/lib/agendamento'
import { fusoDoAluno, type AlunoComPais } from '@/lib/fuso'

export async function POST(request: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return Response.json({ error: 'Não autorizado' }, { status: 401 })

  const body = await request.json() as {
    classes: AulaHorario[]
    repeatMode: 'none' | 'daily' | 'weekly'
    repeatUntil?: string
    durationMinutes: number
    topic: string
    professorEmail?: string | null
    professorName: string
    studentName: string
    studentEmail?: string | null
    responsibleEmail?: string | null
    subject?: string | null
    level: string
    notes?: string | null
  }
  if (!body.classes?.length) return Response.json({ error: 'dados insuficientes' }, { status: 400 })

  const db   = createServiceClient()
  const sala = await criarSala(db, { ...body, aulas: body.classes })
  // Depois da sala, para o evento já nascer com o link
  sala.avisos.push(...await atualizarAgenda(db, body.classes.map(c => c.id)))
  const { data: aula } = await db.from('classes')
    .select('student:students(country, phone, responsible_phone)').eq('id', body.classes[0].id).maybeSingle()
  await enviarEmailsDaAula({
    ...body, motivo: 'agendada', aulas: body.classes, sala,
    fusoFamilia: fusoDoAluno(aula?.student as unknown as AlunoComPais | null),
  })

  return Response.json({ ok: true, joinUrl: sala.joinUrl, avisos: sala.avisos })
}
