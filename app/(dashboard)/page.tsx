export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { Plus } from 'lucide-react'
import { Anel, BolhasDaSemana, LinhaDoDia } from '@/components/painel/graficos'
import { format, addDays, startOfWeek, endOfWeek } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { horaBRT, toBRT } from '@/lib/date-utils'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { TodayClassRow } from '@/components/today-class-row'

export default async function DashboardPage() {
  const supabase = await createClient()

  const nowUTC = new Date()
  const nowBRT = toBRT(nowUTC)

  const todayBRT    = format(nowBRT, 'yyyy-MM-dd')
  const tomorrowBRT = format(addDays(nowBRT, 1), 'yyyy-MM-dd')

  // UTC ranges for BRT days (BRT midnight = 03:00 UTC)
  const todayStartUTC = `${todayBRT}T03:00:00Z`
  const todayEndUTC   = `${tomorrowBRT}T03:00:00Z`

  const weekStartBRT = startOfWeek(nowBRT, { weekStartsOn: 0 })
  const weekEndBRT   = addDays(endOfWeek(nowBRT, { weekStartsOn: 0 }), 1)
  const weekStartUTC = `${format(weekStartBRT, 'yyyy-MM-dd')}T03:00:00Z`
  const weekEndUTC   = `${format(weekEndBRT, 'yyyy-MM-dd')}T03:00:00Z`

  const monthStartBRT = new Date(nowBRT.getFullYear(), nowBRT.getMonth(), 1)
  const monthEndBRT   = new Date(nowBRT.getFullYear(), nowBRT.getMonth() + 1, 1)
  const monthStartUTC = `${format(monthStartBRT, 'yyyy-MM-dd')}T03:00:00Z`
  const monthEndUTC   = `${format(monthEndBRT,   'yyyy-MM-dd')}T03:00:00Z`

  const [
    { data: todayClasses },
    { data: weekClasses },
    { data: monthClasses },
    { count: totalStudents },
    { count: totalProfessors },
    { data: followUpStudents },
  ] = await Promise.all([
    supabase.from('classes')
      .select('*, student:students(name), professor:professors(name)')
      .gte('scheduled_at', todayStartUTC)
      .lt('scheduled_at', todayEndUTC)
      .order('scheduled_at'),
    supabase.from('classes').select('id, status, scheduled_at')
      .gte('scheduled_at', weekStartUTC).lt('scheduled_at', weekEndUTC),
    supabase.from('classes').select('id, status')
      .gte('scheduled_at', monthStartUTC).lt('scheduled_at', monthEndUTC),
    supabase.from('students').select('*', { count: 'exact', head: true }).eq('status', 'ativo'),
    supabase.from('professors').select('*', { count: 'exact', head: true }).eq('active', true),
    supabase.from('students').select('id, name, follow_up, follow_up_notes')
      .neq('follow_up', 'none').eq('status', 'ativo'),
  ])

  const hojeAtivas = (todayClasses ?? []).filter(c => c.status !== 'cancelada')
  const conta = (status: string) => monthClasses?.filter(c => c.status === status).length ?? 0

  const semana = Array.from({ length: 7 }, (_, i) => {
    const data = format(addDays(weekStartBRT, i), 'yyyy-MM-dd')
    return {
      data,
      total: weekClasses?.filter(c =>
        c.status !== 'cancelada' && c.status !== 'remarcada' && format(toBRT(c.scheduled_at), 'yyyy-MM-dd') === data).length ?? 0,
    }
  })

  const hora = (iso: string) => {
    const [h, m] = horaBRT(iso).split(':').map(Number)
    return h + m / 60
  }
  const blocos = (todayClasses ?? []).map(c => {
    const inicio = hora(c.scheduled_at)
    const duracao = c.ends_at ? (Date.parse(c.ends_at) - Date.parse(c.scheduled_at)) / 3600_000 : 1
    return {
      id: c.id, professor: c.professor?.name ?? 'Sem professor', aluno: c.student?.name ?? 'Aluno', status: c.status,
      inicio, fim: Math.min(24, inicio + Math.max(duracao, 0.5)), hora: horaBRT(c.scheduled_at, c.ends_at),
    }
  })

  const nextClass = hojeAtivas.find(c => Date.parse(c.scheduled_at) > nowUTC.getTime())

  const dateLabel = format(nowBRT, "EEEE, dd 'de' MMMM", { locale: ptBR })

  const nextWeekStudents  = (followUpStudents ?? []).filter(s => s.follow_up === 'next_week')
  const curMonthShort     = format(nowBRT, 'MMM', { locale: ptBR })
    .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, 3)
  const thisMonthStudents = (followUpStudents ?? []).filter(s => s.follow_up === curMonthShort)

  const contatos = [
    ...nextWeekStudents.map(s => ({ ...s, quando: 'Semana que vem' })),
    ...thisMonthStudents.map(s => ({ ...s, quando: 'Este mês' })),
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h1">Início</h1>
          <p className="text-body mt-1 first-letter:uppercase">{dateLabel}</p>
        </div>
        <Link href="/aulas/nova"><Button><Plus />Nova aula</Button></Link>
      </div>

      <section className="cartao">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-h2">
            {hojeAtivas.length === 0 ? 'Nenhuma aula hoje' : `${hojeAtivas.length} aula${hojeAtivas.length > 1 ? 's' : ''} hoje`}
          </h2>
          {nextClass && <span className="text-label">Próxima às <b style={{ color: 'var(--tinta)' }}>{horaBRT(nextClass.scheduled_at)}</b>, {nextClass.student?.name}</span>}
        </div>
        {blocos.length > 0
          ? <LinhaDoDia aulas={blocos} agora={hora(nowUTC.toISOString())} />
          : <p className="text-body">Quando houver aulas marcadas, elas aparecem aqui por horário e professor.</p>}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="cartao">
          <h2 className="text-h2 mb-4">Aulas desta semana</h2>
          <BolhasDaSemana dias={semana} hoje={todayBRT} />
        </section>
        <section className="cartao">
          <h2 className="text-h2 mb-4 first-letter:uppercase">Aulas de {format(nowBRT, 'MMMM', { locale: ptBR })}</h2>
          <Anel rotulo="aulas" partes={[
            { nome: 'Realizadas', valor: conta('realizada'), cor: 'var(--marca)' },
            { nome: 'Agendadas',  valor: conta('agendada'),  cor: 'var(--azul2)' },
            { nome: 'Canceladas', valor: conta('cancelada'), cor: '#f47230' },
          ]} />
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <section className="cartao">
          <h2 className="text-h2 mb-3">Links de hoje</h2>
          {(todayClasses ?? []).length === 0
            ? <p className="text-body">Sem aulas hoje.</p>
            : <div className="divide-y" style={{ borderColor: 'var(--linha)' }}>
                {(todayClasses ?? []).map(c => <TodayClassRow key={c.id} aula={c} nowIso={nowUTC.toISOString()} />)}
              </div>}
        </section>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Link href="/alunos" className="cartao hover:bg-gray-50">
              <p className="text-label">Alunos ativos</p><p className="numero">{totalStudents ?? 0}</p>
            </Link>
            <Link href="/professores" className="cartao hover:bg-gray-50">
              <p className="text-label">Professores</p><p className="numero">{totalProfessors ?? 0}</p>
            </Link>
          </div>
          {contatos.length > 0 && (
            <section className="cartao">
              <h2 className="text-h2 mb-2">Contatos pendentes</h2>
              {contatos.map(s => (
                <Link key={s.id} href={`/alunos/${s.id}`} className="-mx-2 block rounded-lg px-2 py-2 hover:bg-gray-50">
                  <span className="flex justify-between gap-2 text-sm">
                    <b className="font-medium" style={{ color: 'var(--tinta)' }}>{s.name}</b>
                    <span className="text-label">{s.quando}</span>
                  </span>
                  {s.follow_up_notes && <span className="text-label block">{s.follow_up_notes}</span>}
                </Link>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
