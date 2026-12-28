import { notesApi } from './api'
import type { Page } from './types'

export type PagePatch = Parameters<typeof notesApi.patch>[1]
/** `status` is missing when the server was never reached. */
export type SaveError = Error & { status?: number }
export type SaveState = 'saved' | 'saving' | 'error'

type SendPatch = (
  id: string,
  input: PagePatch,
  keepalive?: boolean,
) => Promise<Page>

interface Entry {
  /** Fields changed since the last request started. */
  pending: PagePatch
  /** Fields in the request currently on the wire. */
  sending: PagePatch | null
  timer?: ReturnType<typeof setTimeout>
  attempts: number
  failed: boolean
  /** The editor holds keystrokes it has not handed over yet. */
  editing: boolean
  /** Clock value of the latest local change. */
  touched: number
}

const RETRY_MAX_MS = 30_000

const isEmpty = (patch: PagePatch) => Object.keys(patch).length === 0

/**
 * The one write path for pages. Every edit to a page is merged into a single
 * queue and sent one request at a time, so a title, an icon and the document
 * can never cancel each other or arrive out of order, and nothing depends on
 * the component that made the edit still being mounted.
 */
export function createPageSaver(send: SendPatch) {
  const entries = new Map<string, Entry>()
  const stateListeners = new Set<() => void>()
  const savedListeners = new Set<(page: Page) => void>()
  const errorListeners = new Set<(error: SaveError) => void>()
  let clock = 0

  const entryFor = (id: string) => {
    let entry = entries.get(id)
    if (!entry) {
      entry = {
        pending: {},
        sending: null,
        attempts: 0,
        failed: false,
        editing: false,
        touched: 0,
      }
      entries.set(id, entry)
    }
    return entry
  }
  const changed = () => stateListeners.forEach((listener) => listener())

  const flush = async (id: string, keepalive = false): Promise<void> => {
    const entry = entries.get(id)
    if (!entry) return
    clearTimeout(entry.timer)
    entry.timer = undefined
    // The request in flight picks up `pending` as soon as it finishes.
    if (entry.sending || isEmpty(entry.pending)) return
    const sending = entry.pending
    entry.sending = sending
    entry.pending = {}
    changed()
    try {
      const saved = await send(id, sending, keepalive)
      entry.sending = null
      entry.attempts = 0
      entry.failed = false
      savedListeners.forEach((listener) => listener(saved))
      if (!entry.timer) void flush(id)
    } catch (reason) {
      const error: SaveError =
        reason instanceof Error ? reason : new Error('Could not save')
      const status = error.status ?? 0
      entry.sending = null
      if (status === 403 || status === 404) {
        // Deleted or no longer shared: there is nothing left to write to.
        entries.delete(id)
      } else if (status >= 400 && status < 500) {
        // The server refused a value (an impossible move, say). Never lose
        // writing over it: drop the refused fields and resend only the text.
        const text: PagePatch = {}
        if ('title' in sending) text.title = sending.title
        if ('content' in sending) text.content = sending.content
        const retry =
          !isEmpty(text) &&
          Object.keys(text).length < Object.keys(sending).length
        entry.pending = { ...text, ...entry.pending }
        entry.failed = !isEmpty(text)
        if (retry) void flush(id)
      } else {
        // Offline or a server hiccup: keep everything and try again.
        entry.pending = { ...sending, ...entry.pending }
        entry.failed = true
        entry.attempts += 1
        entry.timer ??= setTimeout(
          () => void flush(id),
          Math.min(1000 * 2 ** entry.attempts, RETRY_MAX_MS),
        )
      }
      errorListeners.forEach((listener) => listener(error))
    }
    changed()
  }

  const subscribe =
    <T>(listeners: Set<T>) =>
    (listener: T) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }

  return {
    /** Merge a change; `delay` debounces it, 0 sends right away. */
    queue(id: string, patch: PagePatch, delay = 0) {
      const entry = entryFor(id)
      entry.pending = { ...entry.pending, ...patch }
      entry.touched = ++clock
      if ('content' in patch) entry.editing = false
      clearTimeout(entry.timer)
      entry.timer = undefined
      if (delay > 0) entry.timer = setTimeout(() => void flush(id), delay)
      else void flush(id)
      changed()
    },
    /** The editor has keystrokes that will be queued shortly. */
    markEditing(id: string) {
      const entry = entryFor(id)
      entry.touched = ++clock
      if (entry.editing) return
      entry.editing = true
      changed()
    },
    flushAll(keepalive = false) {
      for (const id of entries.keys()) void flush(id, keepalive)
    },
    state(id: string): SaveState {
      const entry = entries.get(id)
      if (!entry) return 'saved'
      if (entry.failed) return 'error'
      return entry.editing || entry.sending || !isEmpty(entry.pending)
        ? 'saving'
        : 'saved'
    },
    hasFailed: () => [...entries.values()].some((entry) => entry.failed),
    /** Local changes the server has not confirmed yet. */
    unsaved(id: string): PagePatch {
      const entry = entries.get(id)
      return entry ? { ...entry.sending, ...entry.pending } : {}
    },
    isEditing: (id: string) => entries.get(id)?.editing ?? false,
    /** Take before a read; `changedSince` then tells whether it went stale. */
    now: () => clock,
    changedSince: (id: string, time: number) =>
      (entries.get(id)?.touched ?? 0) > time,
    onState: subscribe(stateListeners),
    onSaved: subscribe(savedListeners),
    onError: subscribe(errorListeners),
  }
}

export const pageSaver = createPageSaver(notesApi.patch)

// The editor flushes itself in the capture phase, so its last keystrokes are
// already queued when these run.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') pageSaver.flushAll(true)
})
window.addEventListener('beforeunload', (event) => {
  pageSaver.flushAll(true)
  if (pageSaver.hasFailed()) event.preventDefault()
})
window.addEventListener('online', () => pageSaver.flushAll())
