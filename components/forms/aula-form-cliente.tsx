'use client'

import dynamic from 'next/dynamic'

// Só no navegador: no servidor (UTC) os campos de data e hora nasciam 3 horas adiantados
export const AulaForm = dynamic(() => import('./aula-form').then(m => m.AulaForm), {
  ssr: false,
  loading: () => <div style={{ height: 720 }} />,
})
