export function readLocal<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback } catch { return fallback }
}
export function writeLocal(key: string, value: unknown) {
  // Throw before changing UI state if storage is full or blocked.
  localStorage.setItem(key, JSON.stringify(value))
}
