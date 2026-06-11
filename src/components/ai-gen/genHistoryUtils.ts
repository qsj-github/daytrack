export interface HistoryEntry {
  mode: string
  subject: string
  knowledgePoint: string
  difficulty: string
  count: number
  timestamp: number
}

const STORAGE_KEY = 'ai-gen-history'
const MAX_ENTRIES = 10

export function loadGenHistory(): HistoryEntry[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
  } catch { return [] }
}

export function saveGenHistory(entry: Omit<HistoryEntry, 'timestamp'>) {
  const list = loadGenHistory()
  const filtered = list.filter(
    e => e.mode !== entry.mode || e.subject !== entry.subject || e.knowledgePoint !== entry.knowledgePoint || e.difficulty !== entry.difficulty || e.count !== entry.count
  )
  filtered.unshift({ ...entry, timestamp: Date.now() })
  localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered.slice(0, MAX_ENTRIES)))
}

export function deleteHistoryEntry(idx: number) {
  const list = loadGenHistory()
  list.splice(idx, 1)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
}
