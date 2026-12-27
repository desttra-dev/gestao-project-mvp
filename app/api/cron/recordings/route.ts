export const dynamic = 'force-dynamic'

import { meetConfigured } from '@/lib/google-meet'
import { processarGravacoes } from '@/lib/gravacoes'

// Procura gravações prontas, envia à família e apaga as vencidas. Chamar a cada 15 minutos:
//   curl -H "Authorization: Bearer $CRON_SECRET" https://.../api/cron/recordings
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return Response.json({ error: 'CRON_SECRET não configurado' }, { status: 500 })
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Não autorizado' }, { status: 401 })
  }
  if (!meetConfigured()) return Response.json({ ok: true, skipped: 'Google Meet não autorizado' })

  const r = await processarGravacoes()
  return Response.json({ ok: r.erros.length === 0, ...r }, { status: r.erros.length ? 500 : 200 })
}
