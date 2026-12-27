'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { LogOut, Menu, PanelLeft, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { itemAtivo, MENU, type Avisos } from '@/lib/menu-unico'
import { createClient } from '@/lib/supabase/client'

/** Menu lateral, barra do topo e área da tela. `fechado` vem do cookie, para não piscar ao abrir. */
export function Moldura({ fechado: inicial, crm, children }: { fechado: boolean; crm: boolean; children: React.ReactNode }) {
  const pathname = usePathname()
  const router   = useRouter()
  const [fechado, setFechado] = useState(inicial)
  const [aberto, setAberto]   = useState(false) // só no celular

  const [avisos, setAvisos]   = useState<Avisos | null>(null)

  // Mensagens não lidas e tarefas do dia, para os números do menu
  useEffect(() => {
    if (!crm) return
    const buscar = () => {
      if (document.visibilityState !== 'visible') return
      fetch('/api/resumo', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(a => a && setAvisos(a)).catch(() => {})
    }
    buscar()
    const t = setInterval(buscar, 60_000)
    return () => clearInterval(t)
  }, [crm])

  const grupos = crm ? MENU : MENU.map(g => ({ ...g, itens: g.itens.filter(i => i.sistema === 'gestao') })).filter(g => g.itens.length)
  const tela   = itemAtivo(pathname)
  const grupo  = grupos.find(g => g.itens.some(i => i === tela))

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
          {grupos.map((g, i) => (
            <div key={i} className="grupo">
              {g.titulo && <div className="grupo-titulo rotulo">{g.titulo}</div>}
              {g.itens.map(item => {
                const { label, href, icon: Icone, sistema, aviso } = item
                const n = aviso ? avisos?.[aviso] ?? 0 : 0
                const props = {
                  href, title: label, onClick: () => setAberto(false),
                  className: cn('nav', item === tela && 'ativo'), 'aria-current': item === tela ? 'page' as const : undefined,
                }
                const dentro = <><Icone aria-hidden /><span className="rotulo">{label}</span>{n > 0 && <span className="aviso">{n > 99 ? '99+' : n}</span>}</>
                // As telas do CRM são de outro sistema: precisam de link comum, com carregamento completo
                return sistema === 'gestao'
                  ? <Link key={href} {...props}>{dentro}</Link>
                  : <a key={href} {...props}>{dentro}</a>
              })}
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
