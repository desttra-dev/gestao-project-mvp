import type { SupabaseClient } from '@supabase/supabase-js'
import { createMeetSpace, addCoHost, meetConfigured } from '@/lib/google-meet'
import { createZoomMeeting } from '@/lib/zoom'
import { sendEmail } from '@/lib/email'
import { EMAIL_GESTAO, emailButton, emailDetails, emailLayout, emailNotice, esc } from '@/lib/email-layout'
import { dataNoFuso, horaNoFuso } from '@/lib/date-utils'
import { BRASILIA, horaEmOutroFuso, type Fuso } from '@/lib/fuso'
import { levelLabels, subjectLabels } from '@/lib/labels'

export interface AulaHorario { id: string; scheduledAt: string; endsAt: string | null }

export interface Sala {
  joinUrl: string | null
  plataforma: 'Meet' | 'Zoom'
  /** O que a gestão precisa resolver à mão, em português simples. */
  avisos: string[]
}

/** Sala do Meet para a aula ou para a série inteira (o link é o mesmo na série). */
export async function criarSalaMeet(
  supabase: SupabaseClient, aulaIds: string[], professorEmail: string | null | undefined,
): Promise<Sala> {
  const avisos: string[] = []
  let sala
  try {
    sala = await createMeetSpace()
  } catch (e) {
    console.error('[meet] criar sala:', e)
    return { joinUrl: null, plataforma: 'Meet', avisos: ['O link do Meet não foi criado. Abra a aula no sistema e clique em "Gerar link do Meet".'] }
  }

  const cohost = await incluirCoorganizador(sala.spaceName, professorEmail)
  if (cohost.aviso) avisos.push(cohost.aviso)

  const { error } = await supabase.from('classes').update({
    meet_space_name: sala.spaceName, meet_join_url: sala.joinUrl, meet_cohost_email: cohost.email,
  }).in('id', aulaIds)
  if (error) {
    // Sem isto no banco, a gravação não seria ligada à aula: melhor não mandar este link
    console.error('[meet] salvar sala:', error.message)
    return { joinUrl: null, plataforma: 'Meet', avisos: ['O link do Meet foi criado, mas não ficou salvo na aula. Gere de novo pela tela da aula.'] }
  }
  return { joinUrl: sala.joinUrl, plataforma: 'Meet', avisos }
}

export async function incluirCoorganizador(spaceName: string, email: string | null | undefined) {
  if (!email) {
    return { email: null, aviso: 'O professor está sem e-mail no cadastro. Sem ele como coorganizador, a gravação não começa sozinha.' }
  }
  try {
    await addCoHost(spaceName, email)
    return { email, aviso: null }
  } catch (e) {
    console.error('[meet] coorganizador:', e)
    return { email: null, aviso: `O Google não aceitou ${email} como coorganizador. O e-mail precisa ser de uma conta Google; sem isso, a gravação não começa sozinha.` }
  }
}

/** Meet quando a conta estiver autorizada; até lá, continua no Zoom. */
export async function criarSala(supabase: SupabaseClient, o: {
  aulas: AulaHorario[]; topic: string; durationMinutes: number
  repeatMode: 'none' | 'daily' | 'weekly'; repeatUntil?: string; professorEmail?: string | null
}): Promise<Sala> {
  const ids = o.aulas.map(a => a.id)
  if (meetConfigured()) return criarSalaMeet(supabase, ids, o.professorEmail)

  const zoom = await createZoomMeeting({
    topic: o.topic, scheduledAt: o.aulas[0].scheduledAt, durationMinutes: o.durationMinutes,
    repeatMode: o.repeatMode, repeatUntil: o.repeatUntil,
  })
  if (!zoom) return { joinUrl: null, plataforma: 'Zoom', avisos: ['O link do Zoom não foi criado.'] }
  const { error } = await supabase.from('classes')
    .update({ zoom_meeting_id: zoom.meetingId, zoom_join_url: zoom.joinUrl }).in('id', ids)
  if (error) console.error('[zoom] salvar reunião:', error.message)
  return { joinUrl: zoom.joinUrl, plataforma: 'Zoom', avisos: [] }
}

export async function enviarEmailsDaAula(o: {
  motivo: 'agendada' | 'novo-link'
  aulas: AulaHorario[]
  sala: Sala
  professorName: string; professorEmail?: string | null
  studentName: string; studentEmail?: string | null; responsibleEmail?: string | null
  subject?: string | null; level: string; notes?: string | null
  /** Fuso da família: ela lê no horário dela; professor e gestão, no de Brasília. */
  fusoFamilia: Fuso
}) {
  const n = o.aulas.length
  const serie = n > 1
  const novoLink = o.motivo === 'novo-link'

  const foraDoBrasil = o.fusoFamilia.tz !== BRASILIA.tz
  const linhas = (fuso: Fuso) => o.aulas.map(a => `
    <tr>
      <td style="padding:9px 0;border-bottom:1px solid #f0f1f3;color:#111827;font-size:14px;">${esc(dataNoFuso(a.scheduledAt, fuso.tz))}</td>
      <td style="padding:9px 0;border-bottom:1px solid #f0f1f3;color:#111827;font-size:14px;font-weight:600;text-align:right;white-space:nowrap;">${esc(horaNoFuso(a.scheduledAt, a.endsAt, fuso.tz))}${foraDoBrasil ? `
        <div style="color:#6b7280;font-size:12px;font-weight:400;">${esc(horaEmOutroFuso(a.scheduledAt, a.endsAt, fuso === BRASILIA ? o.fusoFamilia : BRASILIA, fuso))}</div>` : ''}</td>
    </tr>`).join('')

  const corpo = (fuso: Fuso, intro: string, extra = '') => `
    <p style="margin:0 0 20px;">${intro}</p>
    ${emailDetails([
      ['Aluno', o.studentName], ['Professor', o.professorName],
      ['Matéria', o.subject ? (subjectLabels[o.subject] ?? o.subject) : null],
      ['Nível', levelLabels[o.level] ?? o.level], ['Observação', o.notes],
    ])}
    <p style="margin:0 0 4px;color:#6b7280;font-size:13px;">Pelo <strong style="color:#111827;">${esc(fuso.nome)}</strong></p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">${linhas(fuso)}</table>
    ${o.sala.joinUrl ? emailButton(`Entrar no ${o.sala.plataforma}`, o.sala.joinUrl,
      serie ? 'O link é o mesmo para todas estas aulas.' : undefined) : ''}
    ${extra}`

  const jobs: Promise<unknown>[] = []

  if (o.professorEmail) {
    jobs.push(sendEmail({
      to: o.professorEmail,
      subject: novoLink ? `Novo link da aula com ${o.studentName}`
        : serie ? `${n} aulas agendadas com ${o.studentName}` : `Nova aula agendada com ${o.studentName}`,
      html: emailLayout({
        title: novoLink ? 'O link da aula mudou' : serie ? `${n} aulas agendadas` : 'Nova aula agendada',
        greeting: `Olá, ${esc(o.professorName)}`,
        bodyHtml: corpo(BRASILIA,
          novoLink ? `As aulas com ${esc(o.studentName)} passam a usar este link. O link antigo não vale mais.`
            : `${serie ? 'As aulas' : 'A aula'} com ${esc(o.studentName)} já ${serie ? 'estão' : 'está'} na sua agenda.`,
          o.sala.plataforma === 'Meet' && o.sala.joinUrl
            ? emailNotice(`Entre pelo computador, no navegador, com a conta Google <strong>${esc(o.professorEmail)}</strong>. Assim a gravação começa sozinha.`)
            : ''),
      }),
    }))
  }

  const familia = o.studentEmail || o.responsibleEmail
  if (familia) {
    jobs.push(sendEmail({
      to: familia,
      subject: novoLink ? `Novo link da aula com ${o.professorName}`
        : serie ? `${n} aulas agendadas com ${o.professorName}` : `Nova aula agendada com ${o.professorName}`,
      html: emailLayout({
        title: novoLink ? 'O link da aula mudou' : serie ? `${n} aulas agendadas` : 'Aula agendada',
        greeting: o.studentEmail ? `Olá, ${esc(o.studentName)}` : `Olá, responsável de ${esc(o.studentName)}`,
        bodyHtml: corpo(o.fusoFamilia, novoLink
          ? `As aulas com ${esc(o.professorName)} passam a usar este link. O link antigo não vale mais.`
          : `${serie ? 'As aulas foram agendadas' : 'A aula foi agendada'} com ${esc(o.professorName)}.`),
      }),
    }))
  }

  jobs.push(sendEmail({
    to: EMAIL_GESTAO,
    subject: `${o.sala.avisos.length ? '[Verificar] ' : ''}${novoLink ? '[Novo link]' : serie ? '[Nova série]' : '[Nova aula]'} ${o.studentName} com ${o.professorName}`,
    html: emailLayout({
      title: novoLink ? 'Link trocado' : serie ? `Série de ${n} aulas` : 'Nova aula',
      greeting: 'Gestão Desttra',
      bodyHtml: corpo(BRASILIA, `${esc(o.studentName)} com ${esc(o.professorName)}.`,
        o.sala.avisos.map(a => emailNotice(esc(a))).join('')),
    }),
  }))

  const r = await Promise.allSettled(jobs)
  r.forEach(x => { if (x.status === 'rejected') console.error('[agendamento] e-mail:', x.reason) })
}
