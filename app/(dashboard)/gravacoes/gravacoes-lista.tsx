'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Bookmark, Play } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

export interface ItemGravacao {
  id: string; url: string; keep: boolean; apagada: boolean; erro: string | null
  aluno: string; professor: string | null; dia: string; hora: string
  enviadaPara: string | null; processada: boolean; diasRestantes: number | null
}

const FILTROS = [
  { id: 'ar',       nome: 'No ar',     f: (g: ItemGravacao) => !g.apagada },
  { id: 'guardar',  nome: 'Guardadas', f: (g: ItemGravacao) => g.keep && !g.apagada },
  { id: 'apagadas', nome: 'Apagadas',  f: (g: ItemGravacao) => g.apagada },
] as const

/** Anel que vai esvaziando conforme o prazo de 15 dias passa. */
function Prazo({ g }: { g: ItemGravacao }) {
  if (g.apagada) return <span className="situ" style={{ color: 'var(--suave)' }}>Apagada</span>
  if (g.keep) return <span className="situ" style={{ color: 'var(--marca-esc)' }}>Guardada</span>
  if (g.diasRestantes === null) return <span className="situ" style={{ color: 'var(--pend)' }}>{g.processada ? 'Não será apagada' : 'Aguardando envio'}</span>
  const C = 2 * Math.PI * 11
  const cor = g.diasRestantes <= 3 ? '#f47230' : 'var(--marca)'
  return (
    <span className="flex items-center gap-2 text-sm">
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
        <circle cx="14" cy="14" r="11" fill="none" stroke="var(--linha2)" strokeWidth="4" />
        <circle cx="14" cy="14" r="11" fill="none" stroke={cor} strokeWidth="4" transform="rotate(-90 14 14)"
          strokeDasharray={`${C * Math.min(1, g.diasRestantes / 15)} ${C}`} />
      </svg>
      {g.diasRestantes === 0 ? 'Sai hoje' : `${g.diasRestantes} dia${g.diasRestantes === 1 ? '' : 's'}`}
    </span>
  )
}

export function GravacoesLista({ itens }: { itens: ItemGravacao[] }) {
  const router = useRouter()
  const [filtro, setFiltro]   = useState<(typeof FILTROS)[number]['id']>('ar')
  const [salvando, setSalvando] = useState<string | null>(null)
  const visiveis = itens.filter(FILTROS.find(f => f.id === filtro)!.f)

  const guardar = async (g: ItemGravacao) => {
    setSalvando(g.id)
    const res = await fetch(`/api/gravacoes/${g.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keep: !g.keep }),
    }).catch(() => null)
    setSalvando(null)
    if (!res?.ok) {
      toast.error((await res?.json().catch(() => null))?.error ?? 'Não foi possível salvar')
      return
    }
    toast.success(g.keep ? 'Volta a valer o prazo de 15 dias.' : 'Gravação guardada. Ela não será apagada.')
    router.refresh()
  }

  return (
    <section className="cartao">
      <div className="mb-3 inline-flex flex-wrap gap-0.5 rounded-lg p-[3px]" style={{ background: 'var(--fundo)' }}>
        {FILTROS.map(f => (
          <button key={f.id} onClick={() => setFiltro(f.id)} aria-pressed={filtro === f.id}
            className={cn('rounded-md px-3 py-1.5 text-[13px]', filtro === f.id ? 'bg-white font-medium shadow-sm' : 'hover:text-gray-900')}
            style={{ color: filtro === f.id ? 'var(--tinta)' : 'var(--suave)' }}>
            {f.nome} {itens.filter(f.f).length}
          </button>
        ))}
      </div>

      {visiveis.length === 0 ? <p className="text-body py-6">Nenhuma gravação aqui.</p> : (
        <ul className="divide-y">
          {visiveis.map(g => (
            <li key={g.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-3 md:grid-cols-[1.4fr_1.4fr_140px_210px]"
              style={{ borderColor: 'var(--linha)' }}>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium" style={{ color: 'var(--tinta)' }}>{g.aluno}</p>
                <p className="text-label truncate">{g.dia}, {g.hora}</p>
              </div>
              <div className="order-last col-span-2 min-w-0 md:order-none md:col-span-1">
                {g.professor && <p className="truncate text-sm">{g.professor}</p>}
                <p className="text-label truncate" style={g.erro || (g.processada && !g.enviadaPara) ? { color: 'var(--pend)' } : undefined}>
                  {g.erro ? `Erro: ${g.erro}` : g.enviadaPara ? `Enviada para ${g.enviadaPara}` : g.processada ? 'Família sem e-mail no cadastro' : 'Ainda não enviada'}
                </p>
              </div>
              <Prazo g={g} />
              {!g.apagada && (
                <div className="col-span-2 flex gap-2 md:col-span-1 md:justify-end">
                  <a href={g.url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] hover:bg-gray-50">
                    <Play className="h-3.5 w-3.5" />Assistir
                  </a>
                  <button onClick={() => guardar(g)} disabled={salvando === g.id} aria-pressed={g.keep}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] hover:bg-gray-50 disabled:opacity-50"
                    style={g.keep ? { background: 'var(--marca-cla)', borderColor: 'var(--azul2)', color: 'var(--marca-esc)' } : undefined}>
                    <Bookmark className="h-3.5 w-3.5" fill={g.keep ? 'currentColor' : 'none'} />{g.keep ? 'Guardada' : 'Guardar'}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
