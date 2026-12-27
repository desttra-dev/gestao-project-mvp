export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { DIAS_NO_AR } from '@/lib/gravacoes'

/** Marca ou desmarca "guardar". */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Não autorizado' }, { status: 401 })

  const { id } = await params
  const { keep } = await request.json() as { keep?: unknown }
  if (typeof keep !== 'boolean') return Response.json({ error: 'keep obrigatório' }, { status: 400 })

  const { data: g } = await supabase.from('class_recordings').select('expires_at, deleted_at').eq('id', id).maybeSingle()
  if (!g) return Response.json({ error: 'Gravação não encontrada' }, { status: 404 })
  if (g.deleted_at) return Response.json({ error: 'Esta gravação já foi apagada' }, { status: 409 })

  // Ao deixar de guardar um vídeo já vencido, o prazo recomeça: nada some logo após um clique
  const vencida = g.expires_at && Date.parse(g.expires_at) <= Date.now()
  const { error } = await supabase.from('class_recordings').update({
    keep, ...(!keep && vencida ? { expires_at: new Date(Date.now() + DIAS_NO_AR * 86400_000).toISOString() } : {}),
  }).eq('id', id)
  if (error) return Response.json({ error: error.message }, { status: 500 })
  return Response.json({ ok: true })
}
