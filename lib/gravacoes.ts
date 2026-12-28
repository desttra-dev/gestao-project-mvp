import { createServiceClient } from '@/lib/supabase/service'
import { deleteFileForever, getFileSize, getStorage, listFinishedRecordings, shareByLink } from '@/lib/google-meet'
import { sendEmail } from '@/lib/email'
import { EMAIL_GESTAO, emailButton, emailDetails, emailLayout, emailNotice, esc } from '@/lib/email-layout'
import { dataNoFuso, diaBRT, horaBRT, horaNoFuso } from '@/lib/date-utils'
import { BRASILIA, fusoDoAluno, type AlunoComPais, type Fuso } from '@/lib/fuso'
import { subjectLabels } from '@/lib/labels'

export const DIAS_NO_AR = 15
export const LIMITE_AVISO_ESPACO = 0.7

const HORA = 3600_000
const DIA  = 24 * HORA

type Db = ReturnType<typeof createServiceClient>

/**
 * Uma série usa sempre a mesma sala, então a sala não diz qual aula foi gravada:
 * vale a aula com horário mais perto do início da gravação, a no máximo 12 horas.
 */
export function aulaDaGravacao<T extends { scheduled_at: string }>(aulas: T[], inicio: string): T | null {
  const t = Date.parse(inicio)
  let melhor: T | null = null
  let menor = 12 * HORA
  for (const a of aulas) {
    const d = Math.abs(Date.parse(a.scheduled_at) - t)
    if (d <= menor) { melhor = a; menor = d }
  }
  return melhor
}

/** Pode apagar? Só se a família recebeu, o prazo passou e ninguém marcou para guardar. */
export function podeApagar(g: {
  keep: boolean; emailed_to: string | null; expires_at: string | null; deleted_at: string | null
}, agora: number): boolean {
  return !g.keep && !g.deleted_at && !!g.emailed_to && !!g.expires_at && Date.parse(g.expires_at) <= agora
}

interface Gravacao {
  id: string; class_id: string | null; drive_file_id: string; view_url: string
  started_at: string; size_bytes: number | null; shared_at: string | null
}
interface Aula {
  id: string; scheduled_at: string; ends_at: string | null; subject: string | null
  student: (AlunoComPais & { name: string; email: string | null; responsible_name: string | null; responsible_email: string | null }) | null
  professor: { name: string } | null
}

export async function processarGravacoes() {
  const db = createServiceClient()
  const erros: string[] = []
  const etapa = async <T>(nome: string, f: () => Promise<T>, padrao: T): Promise<T> => {
    try { return await f() } catch (e) {
      const m = `${nome}: ${e instanceof Error ? e.message : String(e)}`
      console.error('[gravacoes]', m)
      erros.push(m)
      return padrao
    }
  }

  // Cada etapa segue mesmo que a anterior falhe: um erro ao procurar não impede enviar ou apagar
  const novas    = await etapa('procurar gravações', () => registrarNovas(db), 0)
  const enviadas = await etapa('enviar gravações', () => enviarPendentes(db, erros), 0)
  const apagadas = await etapa('apagar vencidas', () => apagarVencidas(db, erros), 0)
  await etapa('medir espaço', () => avisarEspaco(db), undefined)

  if (erros.length) {
    await etapa('avisar gestão', () => avisarGestao(db, 'gravacoes-erro', 'Gravações precisam de atenção',
      `<p style="margin:0 0 12px;">O sistema tentou e vai tentar de novo, mas estes pontos falharam:</p>
       <ul style="margin:0;padding-left:18px;">${erros.slice(0, 10).map(e => `<li>${esc(e)}</li>`).join('')}</ul>`), undefined)
  }
  return { novas, enviadas, apagadas, erros }
}

async function registrarNovas(db: Db): Promise<number> {
  const agora = Date.now()
  const { data: aulas, error } = await db.from('classes')
    .select('id, scheduled_at, meet_space_name')
    .not('meet_space_name', 'is', null)
    .not('status', 'in', '("cancelada","remarcada")')
    .gte('scheduled_at', new Date(agora - 9 * DIA).toISOString())
    .lte('scheduled_at', new Date(agora + 9 * DIA).toISOString())
  if (error) throw new Error(error.message)
  if (!aulas?.length) return 0

  const gravacoes = await listFinishedRecordings(new Date(agora - 7 * DIA), new Set(aulas.map(a => a.meet_space_name as string)))
  if (!gravacoes.length) return 0

  const { data, error: e2 } = await db.from('class_recordings').upsert(gravacoes.map(g => ({
    recording_name: g.name, meet_space_name: g.spaceName, drive_file_id: g.fileId, view_url: g.viewUrl,
    started_at: g.startTime, ended_at: g.endTime,
    class_id: aulaDaGravacao(aulas.filter(a => a.meet_space_name === g.spaceName), g.startTime)?.id ?? null,
  })), { onConflict: 'recording_name', ignoreDuplicates: true }).select('id')
  if (e2) throw new Error(e2.message)
  return data?.length ?? 0
}

async function enviarPendentes(db: Db, erros: string[]): Promise<number> {
  const travaVencida = new Date(Date.now() - HORA / 2).toISOString()
  // Reserva as pendentes numa única operação: duas verificações juntas não enviam em dobro
  const { data, error } = await db.from('class_recordings')
    .update({ claimed_at: new Date().toISOString() })
    .is('emailed_at', null).is('deleted_at', null)
    .or(`claimed_at.is.null,claimed_at.lt."${travaVencida}"`)
    .select('id, class_id, drive_file_id, view_url, started_at, size_bytes, shared_at')
  if (error) throw new Error(error.message)

  // Se a gravação parou e voltou, a mesma aula tem mais de um vídeo: vai tudo num e-mail só
  const grupos = new Map<string, Gravacao[]>()
  for (const g of (data ?? []) as Gravacao[]) {
    const k = g.class_id ?? g.id
    grupos.set(k, [...(grupos.get(k) ?? []), g])
  }

  let enviadas = 0
  for (const partes of grupos.values()) {
    partes.sort((a, b) => a.started_at.localeCompare(b.started_at))
    const ids = partes.map(p => p.id)
    try {
      await enviarAula(db, partes)
      enviadas += partes.length
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      erros.push(`gravação de ${diaBRT(partes[0].started_at)}, ${horaBRT(partes[0].started_at)}: ${m}`)
      await db.from('class_recordings').update({ claimed_at: null, last_error: m }).in('id', ids)
    }
  }
  return enviadas
}

async function enviarAula(db: Db, partes: Gravacao[]) {
  let aula: Aula | null = null
  if (partes[0].class_id) {
    const { data, error } = await db.from('classes')
      .select('id, scheduled_at, ends_at, subject, student:students(name, email, responsible_name, responsible_email, country, phone, responsible_phone), professor:professors(name)')
      .eq('id', partes[0].class_id).maybeSingle()
    if (error) throw new Error(error.message)
    aula = data as unknown as Aula | null
  }
  const aluno = aula?.student
  const para  = aluno?.responsible_email || aluno?.email || null

  for (const p of partes) {
    if (p.shared_at) continue
    // Sem família para receber, o vídeo fica só com a dona dele, a conta aulas@
    if (para) await shareByLink(p.drive_file_id)
    const size = await getFileSize(p.drive_file_id).catch(() => null)
    await db.from('class_recordings').update({ shared_at: new Date().toISOString(), size_bytes: size }).eq('id', p.id)
  }

  const quando   = aula?.scheduled_at ?? partes[0].started_at
  const detalhes = (fuso: Fuso) => emailDetails([
    ['Aluno', aluno?.name], ['Professor', aula?.professor?.name],
    ['Matéria', aula?.subject ? (subjectLabels[aula.subject] ?? aula.subject) : null],
    ['Data', dataNoFuso(quando, fuso.tz)], ['Horário', `${horaNoFuso(quando, aula?.ends_at, fuso.tz)} (${fuso.nome})`],
  ])
  const botoes = partes.map((p, i) =>
    emailButton(partes.length > 1 ? `Assistir parte ${i + 1}` : 'Assistir à gravação', p.view_url)).join('')

  if (para) {
    const fuso = fusoDoAluno(aluno)
    const nome = aluno?.responsible_email ? (aluno.responsible_name ?? aluno.name) : aluno?.name
    const ok = await sendEmail({
      to: para,
      subject: `Gravação da aula de ${dataNoFuso(quando, fuso.tz)}`,
      html: emailLayout({
        title: 'A gravação da aula está pronta',
        greeting: `Olá, ${esc(nome)}`,
        bodyHtml: `${detalhes(fuso)}${botoes}${emailNotice(
          `O vídeo fica disponível por <strong>${DIAS_NO_AR} dias</strong>. Para guardar, abra o link e baixe antes disso.`)}`,
      }),
    })
    if (!ok) throw new Error('o e-mail para a família não foi aceito')
  }

  const avisoGestao = () => sendEmail({
    to: EMAIL_GESTAO,
    subject: para ? `[Gravação] ${aluno?.name} — ${diaBRT(quando)}` : `[Verificar] Gravação sem destinatário — ${diaBRT(quando)}`,
    html: emailLayout({
      title: para ? 'Gravação enviada à família' : 'Gravação sem destinatário',
      greeting: 'Gestão Desttra',
      bodyHtml: `${detalhes(BRASILIA)}${botoes}${para ? '' : emailNotice(aula
        ? 'O aluno está sem e-mail no cadastro. Este vídeo não foi enviado e não será apagado sozinho.'
        : 'Não há aula marcada perto deste horário. Este vídeo não foi enviado e não será apagado sozinho.')}`,
    }),
  })


  // Sem família para receber, o aviso à gestão é o único: se falhar, tenta de novo depois
  if (!para && !(await avisoGestao())) throw new Error('o aviso à gestão não foi aceito')

  const agora = Date.now()
  const { error } = await db.from('class_recordings').update({
    emailed_at: new Date(agora).toISOString(), emailed_to: para, last_error: null,
    expires_at: para ? new Date(agora + DIAS_NO_AR * DIA).toISOString() : null,
  }).in('id', partes.map(p => p.id))
  if (error) throw new Error(error.message)

  // Já a cópia da gestão não pode fazer a família receber duas vezes
  if (para) await avisoGestao().catch(() => {})
}

async function apagarVencidas(db: Db, erros: string[]): Promise<number> {
  const { data, error } = await db.from('class_recordings').select('id')
    .eq('keep', false).is('deleted_at', null).not('emailed_to', 'is', null)
    .lte('expires_at', new Date().toISOString())
  if (error) throw new Error(error.message)

  let apagadas = 0
  for (const { id } of data ?? []) {
    // Apagar não tem volta: confere de novo na hora, alguém pode ter acabado de marcar "guardar"
    const { data: g } = await db.from('class_recordings')
      .select('drive_file_id, keep, emailed_to, expires_at, deleted_at').eq('id', id).maybeSingle()
    if (!g || !podeApagar(g, Date.now())) continue
    try {
      await deleteFileForever(g.drive_file_id)
      await db.from('class_recordings').update({ deleted_at: new Date().toISOString(), last_error: null }).eq('id', id)
      apagadas++
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      erros.push(`apagar gravação vencida: ${m}`)
      await db.from('class_recordings').update({ last_error: m }).eq('id', id)
    }
  }
  return apagadas
}

async function avisarEspaco(db: Db) {
  const { used, limit } = await getStorage()
  if (!limit || used / limit < LIMITE_AVISO_ESPACO) return
  const gb = (b: number) => `${Math.round(b / 1e9).toLocaleString('pt-BR')} GB`
  await avisarGestao(db, 'espaco', `Drive com ${Math.round((used / limit) * 100)}% do espaço usado`,
    `<p style="margin:0;">Uso atual: <strong>${gb(used)}</strong> de ${gb(limit)}. Veja na tela Gravações se há vídeos guardados que já podem sair.</p>`)
}

/** No máximo um aviso do mesmo tipo por dia. */
async function avisarGestao(db: Db, key: string, title: string, bodyHtml: string) {
  const { data } = await db.from('system_alerts').select('last_sent_at').eq('key', key).maybeSingle()
  if (data && Date.now() - Date.parse(data.last_sent_at) < DIA) return
  const ok = await sendEmail({
    to: EMAIL_GESTAO, subject: `[Atenção] ${title}`,
    html: emailLayout({ title, greeting: 'Gestão Desttra', bodyHtml }),
  })
  if (ok) await db.from('system_alerts').upsert({ key, last_sent_at: new Date().toISOString() })
}
