'use client'

import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'

// Só no navegador: os horários dependem do fuso de quem está vendo
const AulasCalendar = dynamic(() => import('@/components/aulas-calendar').then(m => m.AulasCalendar), {
  ssr: false,
  loading: () => <div style={{ height: 640 }} />,
})

interface ClassItem {
  id: string
  scheduled_at: string
  ends_at?: string | null
  status: string
  level: string
  subject?: string | null
  series_id?: string | null
  meet_join_url?: string | null
  zoom_join_url?: string | null
  student: { name: string } | null
  professor: { name: string } | null
}

interface AulasViewProps {
  classes: ClassItem[]
  professors: { id: string; name: string }[]
  professorId: string
}

export function AulasView({ classes, professors, professorId }: AulasViewProps) {
  const router = useRouter()

  const buildHref = (professorId: string) => {
    const p = new URLSearchParams()
    if (professorId) p.set('professor_id', professorId)
    const s = p.toString()
    return s ? `?${s}` : '?'
  }

  return (
    <div className="space-y-4">
      {/* Filtro de professor */}
      {professors.length > 0 && (
        <div className="flex justify-end">
          <select
            value={professorId}
            onChange={e => router.push(buildHref(e.target.value))}
            className="rounded-lg px-3 py-1.5 text-sm font-medium"
            style={{
              backgroundColor: '#f3f4f6',
              border: '1px solid #e5e7eb',
              color: professorId ? '#1d4f8f' : '#6b7280',
              outline: 'none',
            }}
          >
            <option value="">Todos os professores</option>
            {professors.map(p => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
      )}

      <AulasCalendar classes={classes} />
    </div>
  )
}
