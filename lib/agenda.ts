import type { SupabaseClient } from '@supabase/supabase-js'
import { GoogleApiError, google, meetConfigured } from '@/lib/google-meet'
import { linkDaAula } from '@/lib/aula-link'
import { levelLabels, subjectLabels } from '@/lib/labels'

// Agenda do Google da conta que organiza as aulas (aulas@...). O sistema manda, o Google acompanha.
//
// classes.google_event_id guarda "abc" (aula avulsa) ou "abc_20270104T170000Z" (uma aula da
// série "abc"; a parte final é o horário original dela, regra do próprio Google).
// A série é um evento só, que se repete: assim o professor recebe um convite, e não um por aula.

const EVENTOS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
const FUSO    = 'America/Sao_Paulo'
const HORA    = 3_600_000
const DIA     = 24 * HORA
const CAMPOS  = 'id, scheduled_at, ends_at, status, level, subject, notes, meet_join_url, zoom_join_url, google_event_id, student:students(name), professor:professors(name, email)'

interface Linha {
  id: string; scheduled_at: string; ends_at: string | null; status: string
  level: string; subject: string | null; notes: string | null
  meet_join_url: string | null; zoom_join_url: string | null; google_event_id: string | null
  student: { name: string } | null; professor: { name: string; email: string | null } | null
}
interface Evento {
  status?: string; summary?: string; description?: string; location?: string
  start?: { dateTime?: string }; end?: { dateTime?: string }
  attendees?: { email: string }[]
}
export interface EventoRemovido { google_event_id: string | null; scheduled_at: string }

const inicio = (l: { scheduled_at: string }) => Date.parse(l.scheduled_at)
const fim    = (l: Linha) => {
  const f = l.ends_at ? Date.parse(l.ends_at) : NaN
  return f > inicio(l) ? f : inicio(l) + HORA
}
const compacto = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '')
const original = (s: string) => Date.parse(s.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'))
const separar  = (eventoId: string) => { const [base, vez] = eventoId.split('_'); return { base, vez: vez ?? null } }
const avisar   = (futura: boolean) => `sendUpdates=${futura ? 'all' : 'none'}` // aula que já passou não gera e-mail

function conteudo(l: Linha) {
  const materia = l.subject ? (subjectLabels[l.subject] ?? l.subject) : null
  const link    = linkDaAula(l)?.url ?? null
  const limpo   = (s: string) => s.replace(/[<>]/g, '').trim()
  return {
    summary: limpo(`${materia ? `Aula de ${materia}` : 'Aula'} — ${l.student?.name ?? 'Aluno'}`),
    description: [
      `Aluno: ${l.student?.name ?? '—'}`, `Professor: ${l.professor?.name ?? '—'}`,
      `Nível: ${levelLabels[l.level] ?? l.level}`,
      l.notes ? `Observação: ${l.notes}` : null, link ? `Link: ${link}` : null,
    ].filter((x): x is string => !!x).map(limpo).join('\n'),
    location: link ?? '',
    attendees: l.professor?.email ? [{ email: l.professor.email.trim() }] : [],
  }
}
const horario = (l: Linha) => ({
  start: { dateTime: new Date(inicio(l)).toISOString(), timeZone: FUSO },
  end:   { dateTime: new Date(fim(l)).toISOString(), timeZone: FUSO },
})

const sumiu = (e: unknown) => e instanceof GoogleApiError && (e.status === 404 || e.status === 410)

async function apagar(eventoId: string, futura: boolean) {
  try { await google(`${EVENTOS}/${eventoId}?${avisar(futura)}`, { method: 'DELETE' }) }
  catch (e) { if (!sumiu(e)) throw e }
}

async function anotar(db: SupabaseClient, aulaId: string, eventoId: string | null) {
  const { error } = await db.from('classes').update({ google_event_id: eventoId }).eq('id', aulaId)
  if (error) throw new Error(error.message)
}

/** Aulas seguidas, no mesmo horário, de dia em dia ou de semana em semana, viram um evento que se repete. */
function agrupar(linhas: Linha[]): { passo: number; aulas: Linha[] }[] {
  const grupos: { passo: number; aulas: Linha[] }[] = []
  const igual = (a: Linha, b: Linha) =>
    fim(a) - inicio(a) === fim(b) - inicio(b) && JSON.stringify(conteudo(a)) === JSON.stringify(conteudo(b))
  for (const l of [...linhas].sort((a, b) => inicio(a) - inicio(b))) {
    const g = grupos.at(-1)
    const ultima = g?.aulas.at(-1)
    const passo = ultima ? inicio(l) - inicio(ultima) : 0
    if (g && ultima && igual(ultima, l) && (g.passo ? passo === g.passo : passo === DIA || passo === 7 * DIA)) {
      g.passo = passo
      g.aulas.push(l)
    } else grupos.push({ passo: 0, aulas: [l] })
  }
  return grupos
}

async function criar(db: SupabaseClient, linhas: Linha[]) {
  for (const { passo, aulas } of agrupar(linhas)) {
    const base   = `aula${crypto.randomUUID().replace(/-/g, '')}`
    const futura = aulas.some(l => fim(l) > Date.now())
    await google(`${EVENTOS}?${avisar(futura)}`, {
      method: 'POST',
      body: {
        id: base, ...conteudo(aulas[0]), ...horario(aulas[0]), guestsCanInviteOthers: false,
        ...(passo ? { recurrence: [`RRULE:FREQ=${passo === DIA ? 'DAILY' : 'WEEKLY'};COUNT=${aulas.length}`] } : {}),
      },
    })
    try {
      for (let i = 0; i < aulas.length; i += 10) {
        await Promise.all(aulas.slice(i, i + 10).map(l =>
          anotar(db, l.id, passo ? `${base}_${compacto(inicio(l))}` : base)))
      }
    } catch (e) {
      // Sem a anotação, o evento ficaria solto e nunca mais seria atualizado
      await apagar(base, futura).catch(() => {})
      await db.from('classes').update({ google_event_id: null }).in('id', aulas.map(l => l.id))
      throw e
    }
  }
}

async function acertarUma(db: SupabaseClient, l: Linha) {
  const futura = fim(l) > Date.now()
  if (l.status === 'cancelada') {
    if (!l.google_event_id) return
    await apagar(l.google_event_id, futura)
    return anotar(db, l.id, null)
  }
  if (l.google_event_id) {
    const url = `${EVENTOS}/${l.google_event_id}`
    const atual = await google<Evento>(url).catch(e => { if (sumiu(e)) return null; throw e })
    if (atual && atual.status !== 'cancelled') {
      const { attendees, ...texto } = conteudo(l)
      const quando = horario(l)
      const emails = (x?: { email: string }[]) => (x ?? []).map(a => a.email.toLowerCase()).sort().join()
      const mudou: Record<string, unknown> = {}
      for (const k of ['summary', 'description', 'location'] as const) if ((atual[k] ?? '') !== texto[k]) mudou[k] = texto[k]
      if (Date.parse(atual.start?.dateTime ?? '') !== inicio(l) || Date.parse(atual.end?.dateTime ?? '') !== fim(l)) Object.assign(mudou, quando)
      // Só mexe nos convidados se o professor mudou, para não perder a resposta que ele já deu
      if (emails(atual.attendees) !== emails(attendees)) mudou.attendees = attendees
      if (Object.keys(mudou).length) await google(`${url}?${avisar(futura)}`, { method: 'PATCH', body: mudou })
      return
    }
  }
  if (futura) await criar(db, [l])
}

/**
 * Encerra a série `base` antes do horário `corte`. Devolve as aulas que ainda existem no
 * sistema e perderam o evento com isso (elas precisam de um evento novo).
 */
async function cortarSerie(db: SupabaseClient, base: string, corte: string, futura: boolean): Promise<Linha[]> {
  const { data, error } = await db.from('classes').select(CAMPOS)
    .like('google_event_id', `${base}%`).gte('google_event_id', `${base}_${corte}`)
  if (error) throw new Error(error.message)
  const orfas = (data ?? []) as unknown as Linha[]

  const serie = await google<Evento>(`${EVENTOS}/${base}`).catch(e => { if (sumiu(e)) return null; throw e })
  if (serie && serie.status !== 'cancelled') {
    const comeco = Date.parse(serie.start?.dateTime ?? '')
    if (comeco >= original(corte)) await apagar(base, futura)
    else {
      const { recurrence } = serie as Evento & { recurrence?: string[] }
      const freq = /FREQ=(\w+)/.exec(recurrence?.join() ?? '')?.[1] ?? 'WEEKLY'
      await google(`${EVENTOS}/${base}?${avisar(futura)}`, {
        method: 'PATCH', body: { recurrence: [`RRULE:FREQ=${freq};UNTIL=${compacto(original(corte) - 1000)}`] },
      })
    }
  }
  if (orfas.length) {
    const { error: e } = await db.from('classes').update({ google_event_id: null }).in('id', orfas.map(l => l.id))
    if (e) throw new Error(e.message)
  }
  return orfas
}

/** Junta os eventos por série. Série com duas aulas ou mais é cortada; o resto é tratado um a um. */
function porSerie<T extends { google_event_id: string | null }>(itens: T[]) {
  const series = new Map<string, T[]>()
  for (const i of itens) {
    if (!i.google_event_id) continue
    const { base, vez } = separar(i.google_event_id)
    if (vez) series.set(base, [...(series.get(base) ?? []), i])
  }
  for (const [base, l] of series) if (l.length < 2) series.delete(base)
  return series
}
const primeiraVez = (l: { google_event_id: string | null }[]) => l.map(x => separar(x.google_event_id!).vez!).sort()[0]

/** A aula já está salva no sistema: um problema no Google vira aviso, nunca erro. */
async function semDerrubar(oQueFazer: string, fazer: () => Promise<void>): Promise<string[]> {
  if (!meetConfigured()) return []
  try { await fazer(); return [] }
  catch (e) {
    console.error('[agenda]', e)
    const semPermissao = e instanceof GoogleApiError && e.status === 403 && /scope|permission/i.test(e.message)
    return [semPermissao
      ? 'A conta aulas@ ainda não autorizou a agenda do Google. No sistema está tudo salvo.'
      : `No sistema está tudo salvo, mas a agenda do Google não foi atualizada. ${oQueFazer}`]
  }
}

/** Deixa a agenda do Google igual ao sistema para estas aulas (novas, alteradas ou canceladas). */
export function atualizarAgenda(db: SupabaseClient, aulaIds: string[]): Promise<string[]> {
  return semDerrubar('Abra a aula e salve de novo.', async () => {
    if (!aulaIds.length) return
    const { data, error } = await db.from('classes').select(CAMPOS).in('id', aulaIds)
    if (error) throw new Error(error.message)
    const linhas = (data ?? []) as unknown as Linha[]

    const refazer = new Map<string, Linha>()
    for (const [base, l] of porSerie(linhas)) {
      const futura = l.some(x => fim(x) > Date.now())
      for (const o of await cortarSerie(db, base, primeiraVez(l), futura)) refazer.set(o.id, o)
    }
    for (const l of linhas) {
      if (refazer.has(l.id)) continue
      if (!l.google_event_id && fim(l) > Date.now()) refazer.set(l.id, l)
      else await acertarUma(db, l)
    }
    await criar(db, [...refazer.values()].filter(l => l.status !== 'cancelada'))
  })
}

/** Aulas que acabaram de ser apagadas do sistema. */
export function tirarDaAgenda(db: SupabaseClient, apagadas: EventoRemovido[]): Promise<string[]> {
  return semDerrubar('Apague o evento na agenda de aulas@.', async () => {
    const feitos = new Set<string>()
    for (const [base, l] of porSerie(apagadas)) {
      const futura = l.some(x => inicio(x) > Date.now())
      const sobraram = await cortarSerie(db, base, primeiraVez(l), futura)
      feitos.add(base)
      await criar(db, sobraram.filter(x => x.status !== 'cancelada'))
    }
    for (const a of apagadas) {
      if (a.google_event_id && !feitos.has(separar(a.google_event_id).base)) await apagar(a.google_event_id, inicio(a) > Date.now())
    }
  })
}
