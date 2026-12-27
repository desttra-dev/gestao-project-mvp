'use client'

import { useRouter } from 'next/navigation'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { horaBRT } from '@/lib/date-utils'
import { linkDaAula } from '@/lib/aula-link'

const statusStyle: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  agendada:  { bg: '#eaf2fc', text: '#1d4f8f', dot: '#1d4f8f', label: 'Agendada'  },
  realizada: { bg: '#f3f4f6', text: '#6b7280', dot: '#9ca3af', label: 'Realizada' },
  cancelada: { bg: '#fef3f2', text: '#b42318', dot: '#d92d20', label: 'Cancelada' },
}

interface TodayClass {
  id: string
  scheduled_at: string
  ends_at?: string | null
  status: string
  meet_join_url?: string | null
  zoom_join_url?: string | null
  student: { name: string } | null
  professor: { name: string } | null
}

export function TodayClassRow({ aula, nowIso }: { aula: TodayClass; nowIso: string }) {
  const router = useRouter()
  const st       = statusStyle[aula.status] ?? statusStyle.agendada
  const semConfirmar = aula.status === 'agendada' && Date.parse(aula.ends_at ?? aula.scheduled_at) < Date.parse(nowIso)

  const link     = linkDaAula(aula)

  const copiarLink = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.url)
      toast.success(`Link do ${link.nome} copiado!`)
    } catch {
      toast.error('Não foi possível copiar o link')
    }
  }

  return (
    <div
      onClick={() => router.push(`/aulas/${aula.id}`)}
      className="flex items-center gap-3 px-2 py-2.5 rounded-lg transition-colors hover:bg-gray-50 cursor-pointer"
      style={{ opacity: aula.status === 'cancelada' ? 0.6 : 1 }}
    >
      <div className="flex-shrink-0 text-center" style={{ minWidth: 50 }}>
        <p className="text-sm font-bold" style={{ color: '#111827' }}>
          {horaBRT(aula.scheduled_at)}
        </p>
        {aula.ends_at && (
          <p className="text-xs" style={{ color: '#6b7280' }}>{horaBRT(aula.ends_at)}</p>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold truncate" style={{ color: '#111827' }}>
          {aula.student?.name ?? '—'}
        </p>
        <p className="text-xs truncate" style={{ color: '#6b7280' }}>
          Prof. {aula.professor?.name ?? '—'}
        </p>
      </div>
      {link && (
        <button
          type="button"
          onClick={copiarLink}
          title={`Copiar link do ${link.nome}`}
          className="flex-shrink-0 p-1.5 rounded-md transition-colors hover:bg-gray-100"
          style={{ border: '1px solid #e5e7eb' }}
        >
          <Copy className="h-3.5 w-3.5" style={{ color: '#1d4f8f' }} />
          <span className="sr-only">Copiar link do {link.nome}</span>
        </button>
      )}
      <span className="situ flex-shrink-0" style={{ color: semConfirmar ? '#b45309' : st.text }}>
        {semConfirmar ? 'Confirmar' : st.label}
      </span>
    </div>
  )
}
