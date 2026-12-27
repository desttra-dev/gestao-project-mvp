// Google Meet + Drive da conta que organiza as aulas (aulas@...).
// Usa autorização própria, separada da agenda (lib/google-calendar.ts).
//
// Permissões (escopos) que a autorização precisa ter:
//   https://www.googleapis.com/auth/meetings.space.created   criar sala, coorganizador, ler gravações
//   https://www.googleapis.com/auth/meetings.space.settings  ligar a gravação automática
//   https://www.googleapis.com/auth/drive                    liberar o link, medir espaço e apagar

const MEET  = 'https://meet.googleapis.com/v2'
const DRIVE = 'https://www.googleapis.com/drive/v3'

export class GoogleApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

function credentials() {
  return {
    clientId:     process.env.GOOGLE_MEET_CLIENT_ID     || process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_MEET_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET,
    refreshToken: process.env.GOOGLE_MEET_REFRESH_TOKEN,
  }
}

export function meetConfigured(): boolean {
  const c = credentials()
  return !!(c.clientId && c.clientSecret && c.refreshToken)
}

let cachedToken: { value: string; expiresAt: number } | null = null

async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value

  const { clientId, clientSecret, refreshToken } = credentials()
  if (!clientId || !clientSecret || !refreshToken) throw new GoogleApiError(0, 'Google Meet não configurado')

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId, client_secret: clientSecret,
      refresh_token: refreshToken, grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const data = await res.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string }
  if (!res.ok || !data.access_token) {
    throw new GoogleApiError(res.status, `Autorização do Google recusada (${data.error ?? res.status})`)
  }
  cachedToken = { value: data.access_token, expiresAt: Date.now() + ((data.expires_in ?? 3600) - 120) * 1000 }
  return data.access_token
}

async function google<T>(url: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = await getAccessToken()
  const res = await fetch(url, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20_000),
  })
  const text = await res.text()
  if (!res.ok) {
    let message = text.slice(0, 300)
    try { message = JSON.parse(text).error?.message ?? message } catch {}
    throw new GoogleApiError(res.status, message || `erro ${res.status}`)
  }
  return (text ? JSON.parse(text) : {}) as T
}

// ── Sala ────────────────────────────────────────────────────────────────────

export interface MeetSpace { spaceName: string; joinUrl: string }

export async function createMeetSpace(): Promise<MeetSpace> {
  const space = await google<{ name: string; meetingUri: string }>(`${MEET}/spaces`, {
    method: 'POST',
    body: {
      config: {
        accessType: 'OPEN',   // quem tem o link entra direto, como era no Zoom
        moderation: 'ON',     // necessário para existir coorganizador
        artifactConfig: { recordingConfig: { autoRecordingGeneration: 'ON' } },
      },
    },
  })
  return { spaceName: space.name, joinUrl: space.meetingUri }
}

/** Quem é coorganizador também faz a gravação começar sozinha ao entrar. */
export async function addCoHost(spaceName: string, email: string): Promise<void> {
  try {
    await google(`${MEET}/${spaceName}/members`, { method: 'POST', body: { email, role: 'COHOST' } })
  } catch (e) {
    if (e instanceof GoogleApiError && e.status === 409) return // já era coorganizador
    throw e
  }
}

// ── Gravações ───────────────────────────────────────────────────────────────

export interface MeetRecording {
  name: string
  spaceName: string
  startTime: string
  endTime: string | null
  fileId: string
  viewUrl: string
}

/** Gravações já prontas das reuniões que começaram depois de `since`. */
export async function listFinishedRecordings(since: Date, onlySpaces: Set<string>): Promise<MeetRecording[]> {
  const conferences: { name: string; space: string }[] = []
  let pageToken = ''
  do {
    const q = new URLSearchParams({ pageSize: '100', filter: `start_time>="${since.toISOString()}"` })
    if (pageToken) q.set('pageToken', pageToken)
    const page = await google<{ conferenceRecords?: { name: string; space: string }[]; nextPageToken?: string }>(
      `${MEET}/conferenceRecords?${q}`)
    conferences.push(...(page.conferenceRecords ?? []))
    pageToken = page.nextPageToken ?? ''
  } while (pageToken)

  // Reuniões criadas à mão na mesma conta não são aulas: ficam de fora
  const ours = conferences.filter(c => onlySpaces.has(c.space))
  const found: MeetRecording[] = []

  for (let i = 0; i < ours.length; i += 8) {
    const pages = await Promise.all(ours.slice(i, i + 8).map(async c => ({
      space: c.space,
      data: await google<{ recordings?: {
        name: string; state: string; startTime: string; endTime?: string
        driveDestination?: { file: string; exportUri: string }
      }[] }>(`${MEET}/${c.name}/recordings?pageSize=100`),
    })))
    for (const { space, data } of pages) {
      for (const r of data.recordings ?? []) {
        if (r.state !== 'FILE_GENERATED' || !r.driveDestination?.file) continue
        found.push({
          name: r.name, spaceName: space, startTime: r.startTime, endTime: r.endTime ?? null,
          fileId: r.driveDestination.file, viewUrl: r.driveDestination.exportUri,
        })
      }
    }
  }
  return found
}

// ── Drive ───────────────────────────────────────────────────────────────────

export async function getFileSize(fileId: string): Promise<number | null> {
  const f = await google<{ size?: string }>(`${DRIVE}/files/${encodeURIComponent(fileId)}?fields=size`)
  return f.size ? Number(f.size) : null
}

/** Quem tem o link consegue assistir, mesmo sem conta Google. */
export async function shareByLink(fileId: string): Promise<void> {
  await google(`${DRIVE}/files/${encodeURIComponent(fileId)}/permissions`, {
    method: 'POST',
    body: { type: 'anyone', role: 'reader', allowFileDiscovery: false },
  })
}

export async function shareWithPerson(fileId: string, email: string): Promise<void> {
  await google(`${DRIVE}/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=false`, {
    method: 'POST',
    body: { type: 'user', role: 'reader', emailAddress: email },
  })
}

/** Apaga de vez, sem passar pela lixeira (que continuaria ocupando espaço por 30 dias). */
export async function deleteFileForever(fileId: string): Promise<void> {
  try {
    await google(`${DRIVE}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' })
  } catch (e) {
    if (e instanceof GoogleApiError && e.status === 404) return // já não existe
    throw e
  }
}

export async function getStorage(): Promise<{ used: number; limit: number | null }> {
  const { storageQuota: q } = await google<{ storageQuota: { limit?: string; usage: string } }>(
    `${DRIVE}/about?fields=storageQuota`)
  return { used: Number(q.usage), limit: q.limit ? Number(q.limit) : null }
}
