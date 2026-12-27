export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { criarSala, enviarEmailsDaAula, type AulaHorario } from '@/lib/agendamento'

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

  const sala = await criarSala(createServiceClient(), { ...body, aulas: body.classes })
  await enviarEmailsDaAula({ ...body, motivo: 'agendada', aulas: body.classes, sala })

  return Response.json({ ok: true, joinUrl: sala.joinUrl, avisos: sala.avisos })
}
