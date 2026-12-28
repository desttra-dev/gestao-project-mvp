export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { atualizarAgenda } from '@/lib/agenda'

/** Chamada depois de editar aulas: deixa a agenda do Google igual ao sistema. */
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Não autorizado' }, { status: 401 })

  const { aulaIds } = await request.json() as { aulaIds?: unknown }
  if (!Array.isArray(aulaIds) || !aulaIds.length || aulaIds.length > 200 || aulaIds.some(i => typeof i !== 'string')) {
    return Response.json({ error: 'dados insuficientes' }, { status: 400 })
  }
  return Response.json({ ok: true, avisos: await atualizarAgenda(supabase, aulaIds) })
}
