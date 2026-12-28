'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  eachDayOfInterval, format, isSameMonth, isSameDay, isToday,
  addMonths, subMonths, addWeeks, subWeeks, addDays, subDays, addHours,
  getHours, getMinutes,
} from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { ChevronLeft, ChevronRight, CalendarDays, CalendarRange, Clock, X, Pencil, CheckCircle, XCircle, Trash2, AlertTriangle, Video, Copy, List } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { mostrarAvisos } from '@/lib/avisos'
import { linkDaAula } from '@/lib/aula-link'

// ─── Constants ────────────────────────────────────────────────────────────────

const HOUR_H  = 60   // px per hour
const START_H = 7
const END_H   = 23
const TOTAL_H = END_H - START_H
const HOURS   = Array.from({ length: TOTAL_H }, (_, i) => START_H + i)
const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const LABEL_W = 56  // px — width of the hour labels column (w-14)

const subjectLabels: Record<string, string> = {
  matematica: 'Matemática', fisica: 'Física', quimica: 'Química', portugues: 'Português',
  historia: 'História', geografia: 'Geografia', filosofia: 'Filosofia',
  redacao: 'Redação', sociologia: 'Sociologia',
}
const levelLabels: Record<string, string> = {
  fundamental: 'Fund.', medio: 'Médio', superior: 'Sup.', internacional: 'Intl.',
}
const statusStyle: Record<string, { bg: string; text: string; dot: string; border: string; label: string }> = {
  agendada:  { bg: '#eaf2fc', text: '#1d4f8f', dot: '#1d4f8f', border: '#257de0', label: 'Agendada'  },
  realizada: { bg: '#f3f4f6', text: '#6b7280', dot: '#9ca3af', border: '#9ca3af', label: 'Realizada' },
  cancelada: { bg: '#fef3f2', text: '#b42318', dot: '#d92d20', border: '#d92d20', label: 'Cancelada' },
}

// ─── Types ────────────────────────────────────────────────────────────────────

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

type CalView = 'mes' | 'semana' | 'dia' | 'lista'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getEndsAt(c: ClassItem): Date {
  return c.ends_at ? new Date(c.ends_at) : addHours(new Date(c.scheduled_at), 1)
}

function eventPosition(start: Date, end: Date) {
  const startFrac = Math.max(getHours(start) + getMinutes(start) / 60, START_H)
  const endFrac   = Math.min(getHours(end)   + getMinutes(end)   / 60, END_H)
  return {
    top:    (startFrac - START_H) * HOUR_H,
    height: Math.max((endFrac - startFrac) * HOUR_H, 22),
  }
}

/** Aulas que se cruzam dividem a largura do dia, lado a lado. */
function dividirColunas(classes: ClassItem[]): Map<string, { col: number; cols: number }> {
  const res = new Map<string, { col: number; cols: number }>()
  const ordem = [...classes].sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at))
  let grupo: { id: string; col: number }[] = []
  let fins: number[] = [] // quando cada coluna do grupo fica livre
  const fechar = () => {
    grupo.forEach(g => res.set(g.id, { col: g.col, cols: fins.length }))
    grupo = []
    fins = []
  }
  for (const c of ordem) {
    const inicio = Date.parse(c.scheduled_at)
    if (fins.length && fins.every(f => f <= inicio)) fechar()
    let col = fins.findIndex(f => f <= inicio)
    if (col < 0) col = fins.length
    fins[col] = getEndsAt(c).getTime()
    grupo.push({ id: c.id, col })
  }
  fechar()
  return res
}

function currentTimeTop(now: Date) {
  return (getHours(now) + getMinutes(now) / 60 - START_H) * HOUR_H
}

// ─── Event Popup ──────────────────────────────────────────────────────────────

function EventPopup({
  event,
  onClose,
  onUpdated,
}: {
  event: ClassItem
  onClose: () => void
  onUpdated: () => void
}) {
  const router = useRouter()
  const [loading, setLoading]       = useState(false)
  const [deleteStep, setDeleteStep] = useState(false)
  const start = new Date(event.scheduled_at)
  const end   = getEndsAt(event)
  const st    = statusStyle[event.status] ?? statusStyle.agendada

  const link  = linkDaAula(event)

  const copiarLink = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.url)
      toast.success('Link copiado!')
    } catch {
      toast.error('Não foi possível copiar o link')
    }
  }

  const marcarRealizada = async () => {
    setLoading(true)
    const res = await fetch('/api/aulas/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aulaId: event.id }),
    })
    setLoading(false)
    if (!res.ok) { toast.error('Erro ao atualizar'); return }
    toast.success('Aula marcada como realizada!')
    onClose()
    onUpdated()
  }

  const cancelar = async () => {
    setLoading(true)
    const res = await fetch('/api/aulas/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aulaId: event.id }),
    })
    setLoading(false)
    if (!res.ok) { toast.error('Erro ao cancelar aula'); return }
    toast.success('Aula cancelada.')
    await mostrarAvisos(res)
    onClose()
    onUpdated()
  }

  const excluir = async (scope: 'single' | 'following') => {
    setLoading(true)
    const res = await fetch('/api/aulas/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        aulaId:      event.id,
        scope,
        seriesId:    event.series_id,
        scheduledAt: event.scheduled_at,
      }),
    })
    setLoading(false)
    if (!res.ok) { toast.error('Erro ao excluir'); return }
    toast.success(scope === 'single' ? 'Aula excluída.' : 'Aulas excluídas.')
    await mostrarAvisos(res)
    onClose()
    onUpdated()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-xl p-5 w-full max-w-sm mx-4"
        style={{ border: '1px solid #e5e7eb' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-4">
          <div>
            <p className="font-semibold text-base" style={{ color: '#111827' }}>
              {event.student?.name ?? '—'}
            </p>
            <p className="text-sm first-letter:uppercase" style={{ color: '#6b7280' }}>
              {format(start, "EEEE, dd 'de' MMMM", { locale: ptBR })}
            </p>
            <p className="text-sm font-medium" style={{ color: '#1d4f8f' }}>
              {format(start, 'HH:mm')} – {format(end, 'HH:mm')}
            </p>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100">
            <X className="h-4 w-4" style={{ color: '#6b7280' }} />
          </button>
        </div>

        <div className="rounded-lg p-3 mb-4 space-y-1" style={{ backgroundColor: '#f3f4f6' }}>
          <p className="text-xs" style={{ color: '#374151' }}>
            <span style={{ color: '#6b7280' }}>Professor: </span>
            {event.professor?.name ?? '—'}
          </p>
          {event.subject && (
            <p className="text-xs" style={{ color: '#374151' }}>
              <span style={{ color: '#6b7280' }}>Matéria: </span>
              {subjectLabels[event.subject] ?? event.subject}
            </p>
          )}
          <p className="text-xs" style={{ color: '#374151' }}>
            <span style={{ color: '#6b7280' }}>Nível: </span>
            {levelLabels[event.level] ?? event.level}
          </p>
          <div className="pt-1">
            <Badge variant="outline" style={{ fontSize: '0.7rem', color: st.text, borderColor: st.border }}>
              {st.label}
            </Badge>
          </div>
        </div>

        {link ? (
          <div className="rounded-lg p-2.5 mb-3" style={{ border: '1px solid #e5e7eb', backgroundColor: '#f9fafb' }}>
            <p className="text-xs flex items-center gap-1 mb-1.5" style={{ color: '#6b7280' }}>
              <Video className="h-3.5 w-3.5" style={{ color: '#257de0' }} />
              Link do {link.nome}
            </p>
            <div className="flex items-center gap-1.5">
              <input
                readOnly
                value={link.url}
                onFocus={e => e.target.select()}
                className="flex-1 min-w-0 text-xs px-2 py-1.5 rounded-md bg-white truncate"
                style={{ border: '1px solid #e5e7eb', color: '#111827' }}
              />
              <button
                type="button"
                onClick={copiarLink}
                title="Copiar link"
                className="flex-shrink-0 p-1.5 rounded-md transition-colors hover:bg-gray-100"
                style={{ border: '1px solid #e5e7eb' }}
              >
                <Copy className="h-3.5 w-3.5" style={{ color: '#1d4f8f' }} />
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs mb-3" style={{ color: '#6b7280' }}>
            Esta aula ainda não tem link. Abra em Editar para gerar.
          </p>
        )}

        {!deleteStep ? (
          <div className="space-y-2">
            <button
              onClick={() => router.push(`/aulas/${event.id}`)}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors hover:bg-gray-50"
              style={{ border: '1px solid #e5e7eb', color: '#111827' }}
            >
              <Pencil className="h-4 w-4" style={{ color: '#1d4f8f' }} />
              Editar / Reagendar
            </button>

            {event.status === 'agendada' && (
              <button
                onClick={marcarRealizada}
                disabled={loading}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors hover:bg-gray-50"
                style={{ border: '1px solid #b7e1c7', color: '#1d4f8f' }}
              >
                <CheckCircle className="h-4 w-4" />
                Confirmar como Realizada
              </button>
            )}

            {event.status !== 'cancelada' && (
              <button
                onClick={cancelar}
                disabled={loading}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors hover:bg-red-50"
                style={{ border: '1px solid #f5c2bd', color: '#b42318' }}
              >
                <XCircle className="h-4 w-4" />
                Cancelar Aula
              </button>
            )}

            <button
              onClick={() => setDeleteStep(true)}
              disabled={loading}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors hover:bg-red-50"
              style={{ border: '1px solid #f5c2bd', color: '#b42318' }}
            >
              <Trash2 className="h-4 w-4" />
              Excluir Aula
            </button>
          </div>
        ) : (
          <div>
            <div
              className="flex items-start gap-2 rounded-lg p-3 mb-3"
              style={{ backgroundColor: '#fff7ed', border: '1px solid #fed7aa' }}
            >
              <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" style={{ color: '#c2410c' }} />
              <p className="text-xs" style={{ color: '#9a3412' }}>
                Esta ação é <strong>permanente e irreversível</strong>. O registro será removido do banco de dados.
              </p>
            </div>

            <div className="space-y-2">
              <button
                onClick={() => excluir('single')}
                disabled={loading}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors hover:bg-red-50"
                style={{ border: '1px solid #f5c2bd', color: '#b42318' }}
              >
                <Trash2 className="h-4 w-4" />
                Excluir apenas esta aula
              </button>

              {event.series_id && (
                <button
                  onClick={() => excluir('following')}
                  disabled={loading}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors hover:bg-red-50"
                  style={{ border: '1px solid #f5c2bd', color: '#b42318' }}
                >
                  <Trash2 className="h-4 w-4" />
                  Excluir esta e as seguintes
                </button>
              )}

              <button
                onClick={() => setDeleteStep(false)}
                disabled={loading}
                className="w-full px-3 py-2 rounded-lg text-sm font-medium transition-colors hover:bg-gray-50"
                style={{ border: '1px solid #e5e7eb', color: '#6b7280' }}
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Time Grid (Week & Day) ───────────────────────────────────────────────────

function TimeGrid({
  days,
  classes,
  onEventClick,
}: {
  days: Date[]
  classes: ClassItem[]
  onEventClick: (c: ClassItem) => void
}) {
  const [now, setNow] = useState(new Date())
  const scrollRef     = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (scrollRef.current) {
      const top = Math.max(currentTimeTop(now) - 120, 0)
      scrollRef.current.scrollTop = top
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const forDay = (d: Date) => classes.filter(c => isSameDay(new Date(c.scheduled_at), d))

  const minW = LABEL_W + days.length * 80

  return (
    <div className="flex flex-col relative" style={{ border: '1px solid #e5e7eb', borderRadius: 12, overflow: 'hidden', minWidth: minW }}>
      {/* Day header */}
      <div className="flex" style={{ borderBottom: '1px solid #e5e7eb', backgroundColor: '#f3f4f6' }}>
        <div className="flex-shrink-0" style={{ width: LABEL_W }} />
        {days.map((d, i) => (
          <div key={i} className="flex-1 text-center py-2" style={{ borderLeft: '1px solid #e5e7eb' }}>
            <p className="text-xs font-medium" style={{ color: '#6b7280' }}>{DIAS_CURTOS[d.getDay()]}</p>
            <p
              className="text-sm font-bold w-7 h-7 mx-auto flex items-center justify-center rounded-full"
              style={{
                backgroundColor: isToday(d) ? '#111827' : 'transparent',
                color: isToday(d) ? 'white' : '#111827',
              }}
            >
              {format(d, 'd')}
            </p>
          </div>
        ))}
      </div>

      {/* Scrollable grid */}
      <div ref={scrollRef} className="overflow-y-auto" style={{ maxHeight: 560 }}>
        <div className="flex relative" style={{ height: TOTAL_H * HOUR_H }}>
          {/* Hour labels */}
          <div className="flex-shrink-0 relative" style={{ width: LABEL_W }}>
            {HOURS.map(h => (
              <div
                key={h}
                style={{ position: 'absolute', top: (h - START_H) * HOUR_H - 9, left: 0, width: '100%' }}
                className="pr-2 text-right"
              >
                <span className="text-xs" style={{ color: '#6b7280' }}>{h}:00</span>
              </div>
            ))}
          </div>

          {/* Day columns */}
          {days.map((d, di) => {
            const dayClasses = forDay(d)
            const colunas    = dividirColunas(dayClasses)
            const todayLine  = isToday(d) ? currentTimeTop(now) : null
            return (
              <div key={di} className="flex-1 relative" style={{ borderLeft: '1px solid #e5e7eb' }}>
                {HOURS.map(h => (
                  <div key={h} style={{ position: 'absolute', top: (h - START_H) * HOUR_H, left: 0, right: 0, borderTop: '1px solid #f0f1f3' }} />
                ))}
                {todayLine !== null && todayLine >= 0 && todayLine <= TOTAL_H * HOUR_H && (
                  <div style={{ position: 'absolute', top: todayLine, left: 0, right: 0, zIndex: 10 }}>
                    <div style={{ height: 2, backgroundColor: '#d92d20', position: 'relative' }}>
                      <div style={{ position: 'absolute', left: -4, top: -4, width: 10, height: 10, borderRadius: '50%', backgroundColor: '#d92d20' }} />
                    </div>
                  </div>
                )}

                {dayClasses.map(c => {
                  const start = new Date(c.scheduled_at)
                  const end   = getEndsAt(c)
                  const { top, height } = eventPosition(start, end)
                  const st = statusStyle[c.status] ?? statusStyle.agendada
                  const { col, cols } = colunas.get(c.id)!
                  return (
                    <div
                      key={c.id}
                      title={`${format(start, 'HH:mm')} · ${c.student?.name ?? 'Aluno'} · Prof. ${c.professor?.name ?? '—'}`}
                      onClick={() => onEventClick(c)}
                      style={{
                        position: 'absolute', top: top + 1, height: height - 2,
                        left: `calc(${(col / cols) * 100}% + 3px)`, width: `calc(${100 / cols}% - 6px)`,
                        backgroundColor: st.bg,
                        color: st.text,
                        borderLeft: `3px solid ${st.border}`,
                        borderRadius: 8, padding: '4px 8px',
                        overflow: 'hidden',
                        cursor: 'pointer',
                        zIndex: 5,
                      }}
                    >
                      <p className="text-xs font-semibold leading-tight truncate">
                        {format(start, 'HH:mm')}{c.ends_at ? `–${format(end, 'HH:mm')}` : ''}
                      </p>
                      <p className="text-xs leading-tight truncate">{(days.length === 1 ? c.student?.name : c.student?.name?.split(' ')[0]) ?? '—'}</p>
                      {height > 44 && (
                        <p className="text-xs leading-tight truncate" style={{ opacity: 0.75 }}>
                          {c.subject ? subjectLabels[c.subject] : levelLabels[c.level]}
                          {days.length === 1 && c.professor && ` · Prof. ${c.professor.name}`}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ─── Month View ───────────────────────────────────────────────────────────────

function MonthView({
  current,
  classes,
  onEventClick,
}: {
  current: Date
  classes: ClassItem[]
  onEventClick: (c: ClassItem) => void
}) {
  const [selectedDay, setSelectedDay] = useState<Date | null>(null)

  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(current), { weekStartsOn: 0 }),
    end:   endOfWeek(endOfMonth(current),     { weekStartsOn: 0 }),
  })

  const forDay = (d: Date) => classes.filter(c => isSameDay(new Date(c.scheduled_at), d))
  const selectedClasses = selectedDay ? forDay(selectedDay) : []

  return (
    <div className="space-y-3">
      <div className="rounded-xl overflow-hidden" style={{ border: '1px solid #e5e7eb' }}>
        <div className="grid grid-cols-7" style={{ backgroundColor: '#f3f4f6', borderBottom: '1px solid #e5e7eb' }}>
          {DIAS_CURTOS.map(d => (
            <div key={d} className="p-2 text-center text-xs font-semibold" style={{ color: '#6b7280' }}>{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day, i) => {
            const dc       = forDay(day)
            const inMonth  = isSameMonth(day, current)
            const selected = selectedDay && isSameDay(day, selectedDay)
            return (
              <div
                key={i}
                onClick={() => setSelectedDay(selected ? null : day)}
                className="min-h-[72px] p-1.5 cursor-pointer"
                style={{
                  borderRight: '1px solid #e5e7eb', borderBottom: '1px solid #e5e7eb',
                  backgroundColor: selected ? '#eaf2fc' : 'white',
                  opacity: inMonth ? 1 : 0.3,
                }}
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className="text-xs font-semibold w-6 h-6 flex items-center justify-center rounded-full"
                    style={{
                      backgroundColor: isToday(day) ? '#111827' : 'transparent',
                      color: isToday(day) ? 'white' : '#111827',
                    }}
                  >
                    {format(day, 'd')}
                  </span>
                  {dc.length > 0 && (
                    <span className="text-xs font-bold" style={{ color: '#1d4f8f' }}>{dc.length}</span>
                  )}
                </div>
                <div className="space-y-0.5">
                  {dc.slice(0, 2).map(c => {
                    const st = statusStyle[c.status] ?? statusStyle.agendada
                    return (
                      <div key={c.id} className="text-xs px-1 py-0.5 rounded truncate"
                        style={{ backgroundColor: st.bg, color: st.text }}>
                        {format(new Date(c.scheduled_at), 'HH:mm')} {c.student?.name?.split(' ')[0]}
                      </div>
                    )
                  })}
                  {dc.length > 2 && <div className="text-xs" style={{ color: '#6b7280' }}>+{dc.length - 2} mais</div>}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {selectedDay && (
        <div className="rounded-xl border p-4 space-y-2" style={{ borderColor: '#e5e7eb', backgroundColor: '#f3f4f6' }}>
          <p className="font-semibold first-letter:uppercase text-sm" style={{ color: '#1d4f8f' }}>
            {format(selectedDay, "EEEE, dd 'de' MMMM", { locale: ptBR })}
          </p>
          {selectedClasses.length === 0 ? (
            <p className="text-sm" style={{ color: '#6b7280' }}>Nenhuma aula.</p>
          ) : selectedClasses.map(c => {
            const st  = statusStyle[c.status] ?? statusStyle.agendada
            const end = getEndsAt(c)
            return (
              <div
                key={c.id}
                onClick={() => onEventClick(c)}
                className="flex items-center gap-3 p-3 rounded-lg bg-white border cursor-pointer hover:shadow-sm transition-shadow"
                style={{ borderColor: '#e5e7eb' }}
              >
                <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: st.dot }} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold" style={{ color: '#111827' }}>
                    {format(new Date(c.scheduled_at), 'HH:mm')}–{format(end, 'HH:mm')} · {c.student?.name ?? '—'}
                  </p>
                  <p className="text-xs" style={{ color: '#6b7280' }}>
                    Prof. {c.professor?.name ?? '—'} · {c.subject ? subjectLabels[c.subject] : levelLabels[c.level]}
                  </p>
                </div>
                <Badge variant="outline" style={{ fontSize: '0.7rem' }}>{st.label}</Badge>
              </div>
            )
          })}
        </div>
      )}

      <div className="flex gap-4 text-xs" style={{ color: '#6b7280' }}>
        {Object.values(statusStyle).map(s => (
          <span key={s.label} className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: s.dot }} />
            {s.label}
          </span>
        ))}
        <span className="ml-auto italic hidden sm:inline">Arraste eventos na vista semana/dia para reagendar</span>
      </div>
    </div>
  )
}

// ─── List View ────────────────────────────────────────────────────────────────

function ListView({
  classes,
  onEventClick,
}: {
  classes: ClassItem[]
  onEventClick: (c: ClassItem) => void
}) {
  const sorted = [...classes].sort(
    (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime()
  )

  const groups: { dayKey: string; day: Date; items: ClassItem[] }[] = []
  for (const c of sorted) {
    const day    = new Date(c.scheduled_at)
    const dayKey = format(day, 'yyyy-MM-dd')
    const last   = groups[groups.length - 1]
    if (last?.dayKey === dayKey) last.items.push(c)
    else groups.push({ dayKey, day, items: [c] })
  }

  if (groups.length === 0) {
    return (
      <div className="rounded-xl border py-12 text-center" style={{ borderColor: '#e5e7eb' }}>
        <p style={{ color: '#6b7280' }}>Nenhuma aula encontrada.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {groups.map(g => (
        <div key={g.dayKey}>
          <p
            className="font-semibold first-letter:uppercase text-sm mb-2 px-1"
            style={{ color: isToday(g.day) ? '#1d4f8f' : '#6b7280' }}
          >
            {format(g.day, "EEEE, dd 'de' MMMM", { locale: ptBR })}
            {isToday(g.day) && ' · hoje'}
          </p>
          <div className="space-y-1.5">
            {g.items.map(c => {
              const st  = statusStyle[c.status] ?? statusStyle.agendada
              const end = getEndsAt(c)
              return (
                <div
                  key={c.id}
                  onClick={() => onEventClick(c)}
                  className="flex items-center gap-3 p-3 rounded-lg bg-white border cursor-pointer hover:shadow-sm transition-shadow"
                  style={{ borderColor: '#e5e7eb' }}
                >
                  <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: st.dot }} />
                  <div className="flex-shrink-0 text-center" style={{ minWidth: 48 }}>
                    <p className="text-sm font-bold" style={{ color: '#111827' }}>
                      {format(new Date(c.scheduled_at), 'HH:mm')}
                    </p>
                    <p className="text-xs" style={{ color: '#6b7280' }}>{format(end, 'HH:mm')}</p>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate" style={{ color: '#111827' }}>
                      {c.student?.name ?? '—'}
                    </p>
                    <p className="text-xs truncate" style={{ color: '#6b7280' }}>
                      Prof. {c.professor?.name ?? '—'} · {c.subject ? subjectLabels[c.subject] : levelLabels[c.level]}
                    </p>
                  </div>
                  {linkDaAula(c) && (
                    <Video className="h-3.5 w-3.5 flex-shrink-0" style={{ color: '#257de0' }} />
                  )}
                  <Badge variant="outline" style={{ fontSize: '0.7rem', flexShrink: 0 }}>{st.label}</Badge>
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function AulasCalendar({ classes }: { classes: ClassItem[] }) {
  const router = useRouter()
  const [view, setView]               = useState<CalView>('dia')
  const [current, setCurrent]         = useState(new Date())
  const [selectedEvent, setSelectedEvent] = useState<ClassItem | null>(null)

  const goNext = () => {
    if (view === 'mes')    setCurrent(d => addMonths(d, 1))
    if (view === 'semana') setCurrent(d => addWeeks(d, 1))
    if (view === 'dia')    setCurrent(d => addDays(d, 1))
  }
  const goPrev = () => {
    if (view === 'mes')    setCurrent(d => subMonths(d, 1))
    if (view === 'semana') setCurrent(d => subWeeks(d, 1))
    if (view === 'dia')    setCurrent(d => subDays(d, 1))
  }

  const weekDays = eachDayOfInterval({
    start: startOfWeek(current, { weekStartsOn: 0 }),
    end:   endOfWeek(current,   { weekStartsOn: 0 }),
  })

  const title = view === 'mes'
    ? format(current, 'MMMM yyyy', { locale: ptBR })
    : view === 'semana'
    ? `${format(weekDays[0], "dd 'de' MMM", { locale: ptBR })} – ${format(weekDays[6], "dd 'de' MMM yyyy", { locale: ptBR })}`
    : view === 'lista'
    ? 'Todas as aulas'
    : format(current, "EEEE, dd 'de' MMMM yyyy", { locale: ptBR })

  return (
    <div className="space-y-4">
      {selectedEvent && (
        <EventPopup
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          onUpdated={() => router.refresh()}
        />
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          {view !== 'lista' && (
            <button onClick={goPrev} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
              <ChevronLeft className="h-4 w-4" style={{ color: '#1d4f8f' }} />
            </button>
          )}
          <h2 className="text-base font-semibold first-letter:uppercase px-1 min-w-[200px] text-center" style={{ color: '#111827' }}>
            {title}
          </h2>
          {view !== 'lista' && (
            <button onClick={goNext} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
              <ChevronRight className="h-4 w-4" style={{ color: '#1d4f8f' }} />
            </button>
          )}
          {view !== 'lista' && (
            <button
              onClick={() => setCurrent(new Date())}
              className="ml-1 px-3 py-1 rounded-lg text-xs font-medium transition-colors hover:bg-gray-100"
              style={{ color: '#1d4f8f', border: '1px solid #e5e7eb' }}
            >
              Hoje
            </button>
          )}
        </div>

        <div className="flex p-0.5 rounded-lg gap-0.5" style={{ backgroundColor: '#f3f4f6', border: '1px solid #e5e7eb' }}>
          {([
            { key: 'mes',    icon: CalendarRange, label: 'Mês'    },
            { key: 'semana', icon: CalendarDays,  label: 'Semana' },
            { key: 'dia',    icon: Clock,         label: 'Dia'    },
            { key: 'lista',  icon: List,          label: 'Lista'  },
          ] as const).map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              onClick={() => setView(key)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors"
              style={{
                backgroundColor: view === key ? 'white' : 'transparent',
                color: view === key ? '#1d4f8f' : '#6b7280',
                boxShadow: view === key ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === 'mes'    && <MonthView current={current} classes={classes} onEventClick={setSelectedEvent} />}
      {view === 'semana' && (
        <div className="overflow-x-auto -mx-1 px-1">
          <TimeGrid days={weekDays}  classes={classes} onEventClick={setSelectedEvent} />
        </div>
      )}
      {view === 'dia'    && (
        <div className="overflow-x-auto -mx-1 px-1">
          <TimeGrid days={[current]} classes={classes} onEventClick={setSelectedEvent} />
        </div>
      )}
      {view === 'lista'  && <ListView classes={classes} onEventClick={setSelectedEvent} />}
    </div>
  )
}
