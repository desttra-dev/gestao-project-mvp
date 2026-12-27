export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { getStorage, meetConfigured } from '@/lib/google-meet'
import { LIMITE_AVISO_ESPACO } from '@/lib/gravacoes'
import { diaBRT, horaBRT } from '@/lib/date-utils'
import { GravacoesLista, type ItemGravacao } from './gravacoes-lista'

export default async function GravacoesPage() {
  const supabase = await createClient()
  const [{ data, error }, espaco] = await Promise.all([
    supabase.from('class_recordings')
      .select('id, view_url, started_at, size_bytes, emailed_at, emailed_to, expires_at, keep, deleted_at, last_error, class:classes(scheduled_at, ends_at, student:students(name), professor:professors(name))')
      .order('started_at', { ascending: false }).limit(200),
    meetConfigured() ? getStorage().catch(() => null) : null,
  ])

  const agora = new Date().getTime()
  const itens: ItemGravacao[] = (data ?? []).map(g => {
    const aula = g.class as unknown as {
      scheduled_at: string; ends_at: string | null; student: { name: string } | null; professor: { name: string } | null
    } | null
    const quando = aula?.scheduled_at ?? g.started_at
    return {
      id: g.id, url: g.view_url, keep: g.keep, apagada: !!g.deleted_at, erro: g.last_error,
      aluno: aula?.student?.name ?? 'Sem aula ligada', professor: aula?.professor?.name ?? null,
      dia: diaBRT(quando), hora: horaBRT(quando, aula?.ends_at),
      enviadaPara: g.emailed_to, processada: !!g.emailed_at,
      diasRestantes: g.expires_at ? Math.max(0, Math.ceil((Date.parse(g.expires_at) - agora) / 86400_000)) : null,
    }
  })

  const uso = espaco?.limit ? espaco.used / espaco.limit : null
  const gb  = (b: number) => (b / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 0 })

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-h1">Gravações</h1>
        <p className="text-body mt-1">Cada vídeo fica 15 dias no ar depois do envio e então é apagado. Marque “Guardar” para manter.</p>
      </div>

      {!meetConfigured() && (
        <p className="rounded-xl border px-4 py-3 text-sm" style={{ background: '#fffaeb', borderColor: '#f5dfae', color: '#b45309' }}>
          O Google Meet ainda não foi autorizado. As aulas novas continuam saindo pelo Zoom.
        </p>
      )}
      {error && (
        <p className="rounded-xl border px-4 py-3 text-sm" style={{ background: '#fef3f2', borderColor: '#f5c2bd', color: '#b42318' }}>
          Não foi possível carregar as gravações.
        </p>
      )}

      {espaco && uso !== null && (
        <section className="cartao">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-h2">Espaço no Drive</h2>
            <span className="text-label"><b style={{ color: 'var(--tinta)' }}>{gb(espaco.used)} GB</b> de {gb(espaco.limit!)} GB</span>
          </div>
          <div className="relative h-3 overflow-hidden rounded-full" style={{ background: 'var(--fundo)' }}>
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, uso * 100)}%`, background: uso >= LIMITE_AVISO_ESPACO ? '#f47230' : 'var(--marca)' }} />
            <span className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${LIMITE_AVISO_ESPACO * 100}%` }} />
          </div>
          <p className="text-label mt-2">A gestão recebe um aviso por e-mail quando passar de 70%.</p>
        </section>
      )}

      <GravacoesLista itens={itens} />
    </div>
  )
}
