export const dynamic = 'force-dynamic'

import { createServiceClient } from '@/lib/supabase/service'
import { sendEmail } from '@/lib/email'
import { emailButton, emailDetails, emailLayout, emailNotice, esc } from '@/lib/email-layout'
import { linkDaAula } from '@/lib/aula-link'
import { levelLabels, subjectLabels } from '@/lib/labels'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'

function toBRT(iso: string) {
  return new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000)
}

function reminderEmail({
  greeting, intro, studentName, professorName, levelLabel, subjectLabel, dateStr, timeStr, link,
}: {
  greeting: string; intro: string; studentName: string; professorName: string
  levelLabel: string; subjectLabel: string | null; dateStr: string; timeStr: string
  link: ReturnType<typeof linkDaAula>
}) {
  return emailLayout({
    title: 'Sua aula começa em 2 horas',
    greeting,
    bodyHtml: `<p style="margin:0 0 20px;">${intro}</p>
      ${emailDetails([
        ['Aluno', studentName], ['Professor', professorName], ['Matéria', subjectLabel], ['Nível', levelLabel],
        ['Data', dateStr], ['Horário', timeStr],
      ])}
      ${link ? emailButton(`Entrar no ${link.nome}`, link.url)
        : emailNotice('O link da aula ainda não está disponível. Fale com a gestão.')}`,
  })
}

export async function GET(request: Request) {
  // Verificar secret do cron
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('[cron/reminders] CRON_SECRET não configurado')
    return Response.json({ error: 'CRON_SECRET não configurado' }, { status: 500 })
  }

  const authHeader = request.headers.get('authorization')
  const urlSecret  = new URL(request.url).searchParams.get('secret')
  const provided   = authHeader?.replace('Bearer ', '') ?? urlSecret ?? ''

  if (provided !== secret) {
    return Response.json({ error: 'Não autorizado' }, { status: 401 })
  }

  const supabase = createServiceClient()
  const now      = new Date()

  // Janela: aulas que começam entre 1h45 e 2h15 a partir de agora (em UTC)
  const windowStart = new Date(now.getTime() + 105 * 60 * 1000).toISOString() // +1h45
  const windowEnd   = new Date(now.getTime() + 135 * 60 * 1000).toISOString() // +2h15

  const { data: classes, error } = await supabase
    .from('classes')
    .select(`
      id, scheduled_at, ends_at, level, subject, meet_join_url, zoom_join_url,
      student:students(name, email, responsible_name, responsible_email),
      professor:professors(name, email)
    `)
    .gte('scheduled_at', windowStart)
    .lte('scheduled_at', windowEnd)
    .is('reminder_sent_at', null)
    .not('status', 'in', '("cancelada","remarcada")')

  if (error) {
    console.error('[cron/reminders] erro ao buscar aulas:', error.message)
    return Response.json({ error: error.message }, { status: 500 })
  }

  if (!classes?.length) {
    console.log('[cron/reminders] nenhuma aula para lembrete neste ciclo')
    return Response.json({ ok: true, sent: 0 })
  }

  console.log(`[cron/reminders] ${classes.length} aula(s) para lembrete`)

  let sent = 0
  const errors: string[] = []

  for (const cls of classes) {
    try {
      const student   = cls.student as unknown as { name: string; email: string | null; responsible_name: string | null; responsible_email: string | null } | null
      const professor = cls.professor as unknown as { name: string; email: string | null } | null

      const startBRT = toBRT(cls.scheduled_at as string)
      const endBRT   = cls.ends_at ? toBRT(cls.ends_at as string) : null
      const dateStr  = format(startBRT, "EEEE, dd 'de' MMMM", { locale: ptBR })
      const timeStr  = endBRT
        ? `${format(startBRT, 'HH:mm')} – ${format(endBRT, 'HH:mm')}`
        : format(startBRT, 'HH:mm')

      const levelLabel   = levelLabels[(cls.level as string)] ?? (cls.level as string)
      const subjectLabel = cls.subject ? (subjectLabels[cls.subject as string] ?? (cls.subject as string)) : null
      const link         = linkDaAula(cls)

      const emailJobs: Promise<unknown>[] = []

      // Email para o aluno ou responsável
      const recipientEmail = student?.responsible_email || student?.email
      const recipientName  = student?.responsible_email
        ? (student.responsible_name ?? student?.name ?? 'Responsável')
        : (student?.name ?? 'Aluno')

      if (recipientEmail) {
        emailJobs.push(sendEmail({
          to: recipientEmail,
          subject: `🔔 Lembrete: aula em 2 horas — ${format(startBRT, 'HH:mm')}`,
          html: reminderEmail({
            greeting: `Olá, <strong>${esc(recipientName)}</strong>`,
            intro: `Sua aula começa em aproximadamente 2 horas!`,
            studentName:  student?.name ?? '—',
            professorName: professor?.name ?? '—',
            levelLabel, subjectLabel, dateStr, timeStr, link,
          }),
        }))
      }

      // Email para o professor
      if (professor?.email) {
        emailJobs.push(sendEmail({
          to: professor.email,
          subject: `🔔 Lembrete: aula com ${student?.name ?? 'aluno'} em 2 horas — ${format(startBRT, 'HH:mm')}`,
          html: reminderEmail({
            greeting: `Olá, <strong>${esc(professor.name)}</strong>`,
            intro: `Você tem uma aula com <strong>${esc(student?.name ?? '—')}</strong> em aproximadamente 2 horas.`,
            studentName:  student?.name ?? '—',
            professorName: professor.name,
            levelLabel, subjectLabel, dateStr, timeStr, link,
          }),
        }))
      }

      await Promise.allSettled(emailJobs)

      // Marcar lembrete como enviado
      await supabase.from('classes')
        .update({ reminder_sent_at: now.toISOString() })
        .eq('id', cls.id)

      sent++
      console.log(`[cron/reminders] lembrete enviado para aula ${cls.id}`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      errors.push(`aula ${cls.id}: ${msg}`)
      console.error(`[cron/reminders] erro na aula ${cls.id}:`, msg)
    }
  }

  return Response.json({ ok: true, sent, errors: errors.length ? errors : undefined })
}
