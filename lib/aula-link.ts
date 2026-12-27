/** Link da aula. Aulas marcadas antes da mudança continuam com o link do Zoom. */
export function linkDaAula(aula: { meet_join_url?: string | null; zoom_join_url?: string | null }) {
  if (aula.meet_join_url) return { url: aula.meet_join_url, nome: 'Meet' as const }
  if (aula.zoom_join_url) return { url: aula.zoom_join_url, nome: 'Zoom' as const }
  return null
}
