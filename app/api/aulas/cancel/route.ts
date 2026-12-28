import { createClient } from '@/lib/supabase/server'
import { atualizarAgenda } from '@/lib/agenda'
import { sendEmail } from '@/lib/email'
import { emailDetails, emailLayout, esc } from '@/lib/email-layout'
import { diaBRT, horaBRT } from '@/lib/date-utils'

export async function POST(request: Request) {
  const { aulaId } = await request.json() as { aulaId: string }
  if (!aulaId) return Response.json({ error: 'aulaId obrigatório' }, { status: 400 })

  const supabase = await createClient()

  const { data: aula, error } = await supabase
    .from('classes')
    .select('*, student:students(name), professor:professors(name, email)')
    .eq('id', aulaId)
    .single()

  if (error || !aula) return Response.json({ error: 'Aula não encontrada' }, { status: 404 })

  const { error: erroAoCancelar } = await supabase.from('classes').update({ status: 'cancelada' }).eq('id', aulaId)
  if (erroAoCancelar) return Response.json({ error: erroAoCancelar.message }, { status: 500 })
  const avisos = await atualizarAgenda(supabase, [aulaId])

  const professor = aula.professor as { name: string; email: string | null } | null
  if (professor?.email) {
    const studentName = (aula.student as { name: string } | null)?.name ?? 'Aluno'
    const quando = aula.scheduled_at as string

    await sendEmail({
      to: professor.email,
      subject: `Aula cancelada — ${studentName} em ${diaBRT(quando)}`,
      html: emailLayout({
        title: 'Aula cancelada',
        greeting: `Olá, ${esc(professor.name)}`,
        bodyHtml: `<p style="margin:0 0 20px;">A aula com ${esc(studentName)} foi cancelada.</p>
          ${emailDetails([['Aluno', studentName], ['Data', diaBRT(quando)], ['Horário', horaBRT(quando)]])}`,
      }),
    }).catch(() => {})
  }

  return Response.json({ ok: true, avisos })
}
