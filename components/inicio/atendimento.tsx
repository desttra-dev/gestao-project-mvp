'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import Link from 'next/link'

// Mensagens e tarefas vêm do CRM (src/app/api/resumo/inicio/route.ts de lá), pelo navegador:
// se ele demorar ou falhar, o resto do Início abre normalmente.

interface Resumo {
  semResposta: { total: number; abertas: number; itens: { id: number; nome: string; previa: string; prazo: string; naoLida: boolean }[] }
  tarefas: { total: number; itens: { id: number; titulo: string; quando: string; atrasada: boolean; leadId: number; lead: string }[] }
}
type Estado = { nome: 'buscando' | 'erro' | 'desligado' } | { nome: 'ok'; resumo: Resumo; em: number }
const Atendimento = createContext<Estado>({ nome: 'desligado' })

/** Busca uma vez e a cada minuto, para os blocos que estiverem dentro. */
export function ComAtendimento({ ligado, children }: { ligado: boolean; children: React.ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ nome: ligado ? 'buscando' : 'desligado' })
  useEffect(() => {
    if (!ligado) return
    let vivo = true
    const buscar = async () => {
      let novo: Estado = { nome: 'erro' }
      try {
        const r = await fetch('/api/resumo/inicio', { cache: 'no-store' })
        if (r.ok) novo = { nome: 'ok', resumo: await r.json(), em: Date.now() }
        else if (r.status === 403) novo = { nome: 'desligado' } // conta sem acesso ao atendimento
      } catch {}
      // Falha momentânea não apaga o que já está na tela
      if (vivo) setEstado(e => novo.nome === 'erro' && e.nome === 'ok' ? e : novo)
    }
    buscar()
    const t = setInterval(() => { if (document.visibilityState === 'visible') buscar() }, 60_000)
    return () => { vivo = false; clearInterval(t) }
  }, [ligado])
  return <Atendimento.Provider value={estado}>{children}</Atendimento.Provider>
}

/** Os três números do dia, em bolhas que crescem com a quantidade. */
export function NumerosDoDia({ aulas, pendencias }: { aulas: number; pendencias: number }) {
  const e = useContext(Atendimento)
  const r = e.nome === 'ok' ? e.resumo : null
  const total = pendencias + (r?.tarefas.total ?? 0)
  const semCrm = e.nome === 'desligado'
  return (
    <div className={`grid gap-2 sm:gap-4 ${semCrm ? 'grid-cols-2' : 'grid-cols-3'}`}>
      {!semCrm && (
        <Bolha href="#mensagens" n={r ? r.semResposta.total : null} nome="Sem resposta" fundo="var(--marca)" cor="#fff"
          nota={!r ? (e.nome === 'erro' ? 'Não deu para buscar' : 'Buscando…')
            : r.semResposta.abertas ? `${r.semResposta.abertas} no prazo de 24 h` : 'Nos últimos 7 dias'} />
      )}
      <Bolha href="#aulas" n={aulas} nome="Aulas hoje" fundo="var(--azul2)" cor="var(--marca-esc)" nota="Horário de Brasília" />
      <Bolha href="#pendencias" n={total} nome="Pendências" fundo="#fdebd9" cor="#9a3412" nota={total ? 'Para resolver' : 'Tudo em dia'} />
    </div>
  )
}

function Bolha({ href, n, nome, nota, fundo, cor }: { href: string; n: number | null; nome: string; nota: string; fundo: string; cor: string }) {
  const lado = n ? Math.min(72, 44 + 7 * Math.sqrt(n)) : 44
  return (
    <a href={href} className="cartao flex flex-col items-center gap-2 text-center hover:bg-gray-50 max-sm:!px-2 max-sm:!py-3 sm:flex-row sm:gap-4 sm:text-left">
      <span className="flex h-[72px] w-[72px] shrink-0 items-center justify-center">
        <span className="flex items-center justify-center rounded-full text-xl font-bold tabular-nums transition-all"
          style={{ width: lado, height: lado, background: n ? fundo : 'var(--fundo)', color: n ? cor : 'var(--suave)' }}>{n ?? '–'}</span>
      </span>
      <span className="min-w-0">
        <span className="text-h2 block max-sm:!text-sm">{nome}</span>
        <span className="text-label block max-sm:!text-xs">{nota}</span>
      </span>
    </a>
  )
}

export function SemResposta() {
  const e = useContext(Atendimento)
  if (e.nome === 'desligado') return null
  const s = e.nome === 'ok' ? e.resumo.semResposta : null
  return (
    <section id="mensagens" className="cartao scroll-mt-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-h2">Mensagens sem resposta</h2>
        {/* Conversas é tela do CRM: link comum, com carregamento completo */}
        <a href="/conversas" className="text-label hover:underline">Ver todas</a>
      </div>
      {!s && <p className="text-body">{e.nome === 'erro' ? 'Não deu para buscar as mensagens agora.' : 'Buscando mensagens…'}</p>}
      {s?.total === 0 && <p className="text-body">Ninguém esperando resposta nos últimos 7 dias.</p>}
      {s?.itens.map(c => (
        <a key={c.id} href={`/conversas?c=${c.id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-gray-50">
          <Prazo ate={c.prazo} agora={(e as { em: number }).em} />
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-sm ${c.naoLida ? 'font-semibold' : 'font-medium'}`} style={{ color: 'var(--tinta)' }}>{c.nome}</span>
            <span className="text-label block truncate">{c.previa}</span>
          </span>
          {c.naoLida && <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: 'var(--marca)' }} title="Não lida" />}
        </a>
      ))}
      {s && s.total > s.itens.length && <p className="text-label mt-2">E mais {s.total - s.itens.length}.</p>}
      {s && s.total > 0 && <p className="mt-2 text-xs" style={{ color: 'var(--suave)' }}>O círculo mostra quanto falta das 24 h para responder livremente por aqui. Depois disso, só com modelo pronto.</p>}
    </section>
  )
}

/** Relógio das 24 h: cheio quando a mensagem acabou de chegar, vazio quando o prazo passou. */
function Prazo({ ate, agora }: { ate: string; agora: number }) {
  const horas = (Date.parse(ate) - agora) / 3600_000
  const R = 15, C = 2 * Math.PI * R
  const texto = horas <= 0 ? 'Prazo de 24 h encerrado' : horas < 1 ? 'Menos de 1 hora para responder' : `${Math.floor(horas)} h para responder`
  return (
    <svg viewBox="0 0 36 36" width="36" height="36" className="shrink-0" role="img" aria-label={texto}>
      <title>{texto}</title>
      <circle cx="18" cy="18" r={R} fill="none" stroke="var(--linha2)" strokeWidth="3" />
      {horas > 0 && <circle cx="18" cy="18" r={R} fill="none" strokeWidth="3" strokeLinecap="round" transform="rotate(-90 18 18)"
        stroke={horas < 4 ? 'var(--pend)' : 'var(--marca)'} strokeDasharray={`${Math.min(1, horas / 24) * C} ${C}`} />}
      <text x="18" y="21.5" textAnchor="middle" fontSize="10" fontWeight="600" fill={horas > 0 ? 'var(--tinta)' : 'var(--suave)'}>
        {horas <= 0 ? '–' : horas < 1 ? '<1h' : `${Math.floor(horas)}h`}
      </text>
    </svg>
  )
}

export interface Pendencia { id: string; href: string; titulo: string; nota: string }

export function Pendencias({ itens }: { itens: Pendencia[] }) {
  const e = useContext(Atendimento)
  const t = e.nome === 'ok' ? e.resumo.tarefas : null
  return (
    <section id="pendencias" className="cartao scroll-mt-4">
      <h2 className="text-h2 mb-2">Pendências</h2>
      {t?.itens.map(x => (
        <a key={x.id} href={`/leads/${x.leadId}`} className="-mx-2 flex items-start justify-between gap-3 rounded-lg px-2 py-2 hover:bg-gray-50">
          <Texto titulo={x.titulo} nota={x.lead} />
          <span className="situ shrink-0" style={{ color: x.atrasada ? 'var(--erro)' : 'var(--pend)' }}>{x.quando}</span>
        </a>
      ))}
      {t && t.total > t.itens.length && <a href="/tarefas" className="text-label block py-2 hover:underline">E mais {t.total - t.itens.length} em Tarefas</a>}
      {itens.map(p => (
        <Link key={p.id} href={p.href} className="-mx-2 block rounded-lg px-2 py-2 hover:bg-gray-50"><Texto titulo={p.titulo} nota={p.nota} /></Link>
      ))}
      {e.nome === 'erro' && <p className="text-body">Não deu para buscar as tarefas agora.</p>}
      {!itens.length && (t?.total === 0 || e.nome === 'desligado') && <p className="text-body">Nada pendente.</p>}
    </section>
  )
}

const Texto = ({ titulo, nota }: { titulo: string; nota: string }) => (
  <span className="min-w-0">
    <span className="block text-sm font-medium" style={{ color: 'var(--tinta)' }}>{titulo}</span>
    {nota && <span className="text-label block">{nota}</span>}
  </span>
)
