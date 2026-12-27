// Brazil is permanently UTC-3 (no DST since 2019)
export function toBRT(d: Date | string): Date {
  const date = typeof d === 'string' ? new Date(d) : d
  return new Date(date.getTime() - 3 * 60 * 60 * 1000)
}

const TZ = 'America/Sao_Paulo'

/** "terça-feira, 05/01/2027" no horário de Brasília, seja qual for o fuso do servidor. */
export function diaBRT(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    timeZone: TZ, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric',
  })
}

/** "15:00" ou "15:00 – 16:00" no horário de Brasília. */
export function horaBRT(inicio: string, fim?: string | null): string {
  const h = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
  return fim ? `${h(inicio)} – ${h(fim)}` : h(inicio)
}
