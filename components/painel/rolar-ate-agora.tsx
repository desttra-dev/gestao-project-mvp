'use client'

import { useEffect, useRef, type ReactNode } from 'react'

/** Em tela estreita, abre a faixa do dia já perto da hora atual. */
export function RolarAteAgora({ fracao, children }: { fracao: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el) el.scrollLeft = 132 + fracao * (el.scrollWidth - 132) - el.clientWidth * 0.6
  }, [fracao])
  return <div ref={ref} className="overflow-x-auto">{children}</div>
}
