import { cookies } from 'next/headers'
import { Moldura } from '@/components/layout/sidebar'
import { Toaster } from '@/components/ui/sonner'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const fechado = (await cookies()).get('menu')?.value === 'fechado'
  return (
    <>
      <Moldura fechado={fechado}>{children}</Moldura>
      <Toaster richColors position="top-right" />
    </>
  )
}
