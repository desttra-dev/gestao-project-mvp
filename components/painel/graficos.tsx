// Gráficos do Início, em SVG/HTML simples, no estilo da central de dados.
import Link from 'next/link'
import { RolarAteAgora } from './rolar-ate-agora'

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** Uma bolha por dia: quanto maior, mais aulas. */
export function BolhasDaSemana({ dias, hoje }: { dias: { data: string; total: number }[]; hoje: string }) {
  const max = Math.max(1, ...dias.map(d => d.total))
  return (
    <div className="grid grid-cols-7 items-center">
      {dias.map((d, i) => {
        const lado = d.total ? 22 + 34 * Math.sqrt(d.total / max) : 8
        const eHoje = d.data === hoje
        return (
          <div key={d.data} className="flex flex-col items-center gap-2" title={`${d.total} aula${d.total === 1 ? '' : 's'}`}>
            <div className="flex h-[60px] w-full items-center justify-center">
              <span className="flex items-center justify-center rounded-full text-sm font-semibold"
                style={{
                  width: `min(${lado}px, ${lado * 1.7}%)`, aspectRatio: '1',
                  background: !d.total ? 'var(--linha2)' : eHoje ? 'var(--marca)' : 'var(--azul2)',
                  color: eHoje ? '#fff' : 'var(--marca-esc)',
                }}>{d.total || ''}</span>
            </div>
            <span className="text-xs" style={{ color: eHoje ? 'var(--tinta)' : 'var(--suave)', fontWeight: eHoje ? 600 : 400 }}>{DIAS[i]}</span>
          </div>
        )
      })}
    </div>
  )
}

/** Anel com as partes do mês e a legenda ao lado. */
export function Anel({ partes, rotulo }: { partes: { nome: string; valor: number; cor: string }[]; rotulo: string }) {
  const total = partes.reduce((s, p) => s + p.valor, 0)
  const R = 46, C = 2 * Math.PI * R
  const arcos = partes.filter(p => p.valor).map((p, i, visiveis) => ({
    ...p,
    tamanho: (p.valor / total) * C,
    inicio: (visiveis.slice(0, i).reduce((s, x) => s + x.valor, 0) / total) * C,
  }))
  const vao = arcos.length > 1 ? 3 : 0
  return (
    <div className="flex items-center gap-6">
      <svg viewBox="0 0 120 120" width="120" height="120" className="flex-shrink-0" role="img" aria-label={`${total} ${rotulo}`}>
        <circle cx="60" cy="60" r={R} fill="none" stroke="var(--fundo)" strokeWidth="13" />
        {arcos.map(p => (
          <circle key={p.nome} cx="60" cy="60" r={R} fill="none" stroke={p.cor} strokeWidth="13"
            strokeDasharray={`${Math.max(p.tamanho - vao, 1)} ${C}`} strokeDashoffset={-p.inicio} transform="rotate(-90 60 60)" />
        ))}
        <text x="60" y="63" textAnchor="middle" fontSize="26" fontWeight="700" fill="var(--tinta)">{total}</text>
        <text x="60" y="78" textAnchor="middle" fontSize="11" fill="var(--suave)">{rotulo}</text>
      </svg>
      <ul className="flex-1 space-y-2 text-sm">
        {partes.map(p => (
          <li key={p.nome} className="flex items-center gap-2">
            <i className="h-2.5 w-2.5 rounded-[2px]" style={{ background: p.cor }} />
            {p.nome}<b className="ml-auto tabular-nums" style={{ color: 'var(--tinta)' }}>{p.valor}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

export interface BlocoAula { id: string; professor: string; aluno: string; inicio: number; fim: number; hora: string; status: string }

/** O dia em uma faixa por professor: aulas ao mesmo tempo ficam uma embaixo da outra. */
export function LinhaDoDia({ aulas, agora }: { aulas: BlocoAula[]; agora: number }) {
  const de  = Math.floor(Math.min(8, ...aulas.map(a => a.inicio)))
  const ate = Math.ceil(Math.max(20, ...aulas.map(a => a.fim)))
  const pct = (h: number) => ((h - de) / (ate - de)) * 100
  const professores = [...new Set(aulas.map(a => a.professor))]
  const marcas = Array.from({ length: Math.floor((ate - de) / 2) + 1 }, (_, i) => de + i * 2)

  return (
    <RolarAteAgora fracao={Math.min(1, Math.max(0, (agora - de) / (ate - de)))}>
      <div className="min-w-[620px]">
        <div className="grid grid-cols-[120px_1fr] gap-3">
          <span />
          <div className="relative h-5 text-xs" style={{ color: 'var(--suave)' }}>
            {marcas.map(h => <span key={h} className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full" style={{ left: `${pct(h)}%` }}>{h}h</span>)}
          </div>
        </div>
        {professores.map(nome => (
          <div key={nome} className="grid grid-cols-[120px_1fr] items-center gap-3 border-t py-1.5" style={{ borderColor: 'var(--linha)' }}>
            <span className="sticky left-0 z-10 truncate bg-white py-2 text-sm" title={nome}>{nome}</span>
            <div className="relative h-9">
              {agora >= de && agora <= ate && (
                <span className="absolute -inset-y-1.5 w-px" style={{ left: `${pct(agora)}%`, background: 'var(--erro)' }} />
              )}
              {aulas.filter(a => a.professor === nome).map(a => {
                const feita = a.status === 'realizada', cancelada = a.status === 'cancelada'
                return (
                  <Link key={a.id} href={`/aulas/${a.id}`} title={`${a.hora} · ${a.aluno}`}
                    className="absolute inset-y-0 flex items-center overflow-hidden rounded-lg px-1.5 text-xs font-medium hover:brightness-95"
                    style={{
                      left: `${pct(a.inicio)}%`, width: `calc(${pct(a.fim) - pct(a.inicio)}% - 2px)`,
                      background: cancelada ? '#fff' : feita ? 'var(--fundo)' : 'var(--azul2)',
                      border: cancelada ? '1px dashed #d1d5db' : undefined,
                      color: cancelada || feita ? 'var(--suave)' : 'var(--marca-esc)',
                      textDecoration: cancelada ? 'line-through' : undefined,
                    }}>
                    <span className="truncate">{a.fim - a.inicio > 1.2 ? a.aluno : a.aluno.split(' ')[0]}</span>
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </RolarAteAgora>
  )
}
