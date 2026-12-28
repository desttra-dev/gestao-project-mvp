import { toast } from 'sonner'

/** Mostra na tela o que a resposta pede para a gestão conferir. */
export async function mostrarAvisos(res: Response) {
  const { avisos } = await res.json().catch(() => ({})) as { avisos?: string[] }
  avisos?.forEach(a => toast.warning(a, { duration: 12_000 }))
}
