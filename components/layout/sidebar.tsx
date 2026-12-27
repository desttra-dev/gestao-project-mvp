'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import {
  LayoutDashboard, Users, GraduationCap, CalendarDays, Clapperboard,
  BookCheck, Percent, LogOut, Menu, PanelLeft, X, type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'

const GRUPOS: { titulo: string | null; itens: { label: string; href: string; icon: LucideIcon }[] }[] = [
  { titulo: null, itens: [
    { label: 'Início', href: '/', icon: LayoutDashboard },
  ] },
  { titulo: 'Aulas', itens: [
    { label: 'Agenda',    href: '/aulas',     icon: CalendarDays },
    { label: 'Gravações', href: '/gravacoes', icon: Clapperboard },
  ] },
  { titulo: 'Pessoas', itens: [
    { label: 'Alunos',      href: '/alunos',      icon: Users },
    { label: 'Professores', href: '/professores', icon: GraduationCap },
  ] },
  { titulo: 'Configurações', itens: [
    { label: 'Planos',           href: '/configuracoes/planos', icon: BookCheck },
    { label: 'Taxas de repasse', href: '/configuracoes/taxas',  icon: Percent },
  ] },
]

/** Menu lateral, barra do topo e área da tela. `fechado` vem do cookie, para não piscar ao abrir. */
export function Moldura({ fechado: inicial, children }: { fechado: boolean; children: React.ReactNode }) {
  const pathname = usePathname()
  const router   = useRouter()
  const [fechado, setFechado] = useState(inicial)
  const [aberto, setAberto]   = useState(false) // só no celular

  const ativo = (href: string) => href === '/' ? pathname === '/' : pathname.startsWith(href)
  const grupo = GRUPOS.find(g => g.itens.some(i => ativo(i.href)))
  const tela  = grupo?.itens.find(i => ativo(i.href))

  const alternar = () => {
    document.cookie = `menu=${fechado ? 'aberto' : 'fechado'}; path=/; max-age=31536000; samesite=lax`
    setFechado(!fechado)
  }
  const sair = async () => {
    await createClient().auth.signOut()
    router.push('/login')
  }

  return (
    <div className={cn('app', fechado && 'menu-fechado')}>
      {aberto && <div className="so-celular fixed inset-0 z-40 bg-black/40" onClick={() => setAberto(false)} />}

      <aside className={cn('trilho', aberto && 'aberto')}>
        <div className="marca">
          <span className="logo">D</span>
          <span className="rotulo flex-1"><b>Desttra Educação</b>Gestão</span>
          <button className="so-celular p-1.5" onClick={() => setAberto(false)} aria-label="Fechar menu"><X className="h-5 w-5" /></button>
        </div>

        <nav aria-label="Menu">
          {GRUPOS.map((g, i) => (
            <div key={i} className="grupo">
              {g.titulo && <div className="grupo-titulo rotulo">{g.titulo}</div>}
              {g.itens.map(({ label, href, icon: Icone }) => (
                <Link key={href} href={href} title={label} onClick={() => setAberto(false)}
                  className={cn('nav', ativo(href) && 'ativo')} aria-current={ativo(href) ? 'page' : undefined}>
                  <Icone aria-hidden /><span className="rotulo">{label}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <div className="trilho-pe">
          <button className="nav" onClick={sair} title="Sair"><LogOut aria-hidden /><span className="rotulo">Sair</span></button>
          <button className="nav recolher" onClick={alternar} title={fechado ? 'Abrir menu' : 'Recolher menu'} aria-expanded={!fechado}>
            <PanelLeft aria-hidden /><span className="rotulo">Recolher menu</span>
          </button>
        </div>
      </aside>

      <div className="area">
        <header className="topo">
          <button className="so-celular p-1.5 -ml-1.5" onClick={() => setAberto(true)} aria-label="Abrir menu"><Menu className="h-5 w-5" /></button>
          <span>{grupo?.titulo && `${grupo.titulo} / `}<b>{tela?.label ?? 'Gestão'}</b></span>
        </header>
        <main className="conteudo">{children}</main>
      </div>
    </div>
  )
}
