'use client'

import { useRouter, usePathname } from 'next/navigation'
import Link from 'next/link'
import { useState } from 'react'
import { Menu, X } from 'lucide-react'
import { cn } from '@/lib/utils'

const NAV = [
  { href: '/professor',               label: 'Início' },
  { href: '/professor/historico',     label: 'Histórico' },
  { href: '/professor/pagamentos',    label: 'Pagamentos' },
  { href: '/professor/configuracoes', label: 'Configurações' },
  { href: '/professor/ajuda',         label: 'Ajuda' },
]

export function ProfessorHeader({ professorName }: { professorName: string }) {
  const router   = useRouter()
  const pathname = usePathname()
  const [open, setOpen]         = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const logout = async () => {
    setLoggingOut(true)
    await fetch('/api/professor/logout', { method: 'POST' })
    router.push('/professor/login')
  }

  const isActive = (href: string) =>
    href === '/professor' ? pathname === '/professor' : pathname.startsWith(href)

  return (
    <>
      <header className="sticky top-0 z-50 border-b bg-white" style={{ borderColor: 'var(--linha)' }}>
        <div className="mx-auto flex h-[60px] max-w-[760px] items-center gap-3 px-4">
          <span className="logo">D</span>
          <span className="text-sm font-semibold" style={{ color: 'var(--tinta)' }}>Desttra</span>

          <nav className="mx-auto hidden gap-0.5 sm:flex" aria-label="Menu">
            {NAV.map(n => (
              <Link key={n.href} href={n.href} aria-current={isActive(n.href) ? 'page' : undefined}
                className={cn('nav !h-9 !w-auto', isActive(n.href) && 'ativo')}>{n.label}</Link>
            ))}
          </nav>

          <span className="text-label ml-auto sm:ml-0">{professorName.split(' ')[0]}</span>
          <button onClick={logout} disabled={loggingOut}
            className="hidden h-9 rounded-lg border px-3 text-[13px] hover:bg-gray-50 sm:block">Sair</button>
          <button onClick={() => setOpen(v => !v)} aria-label={open ? 'Fechar menu' : 'Abrir menu'} aria-expanded={open}
            className="rounded-lg border p-2 sm:hidden">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {open && (
          <nav className="absolute inset-x-0 top-full border-b bg-white p-2 shadow-lg sm:hidden" aria-label="Menu">
            {NAV.map(n => (
              <Link key={n.href} href={n.href} onClick={() => setOpen(false)}
                className={cn('nav', isActive(n.href) && 'ativo')}>{n.label}</Link>
            ))}
            <button onClick={logout} disabled={loggingOut} className="nav">Sair</button>
          </nav>
        )}
      </header>
    </>
  )
}
