import { createClient } from '@/lib/supabase/server'

// Usado pelo botão Sair das telas do CRM
export async function POST() {
  await (await createClient()).auth.signOut({ scope: 'local' })
  return new Response(null, { status: 303, headers: { Location: '/login' } })
}
