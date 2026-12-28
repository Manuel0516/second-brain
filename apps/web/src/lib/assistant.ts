/** Lets any page talk to the assistant panel, which lives outside the routes. */

const OPEN = 'assistant:open'
const CHANGED = 'assistant:changed'

/** Open the panel and start a new conversation with this message. */
export function askAssistant(prompt: string) {
  window.dispatchEvent(new CustomEvent(OPEN, { detail: prompt }))
}

export function onAskAssistant(listener: (prompt: string) => void) {
  const handle = (event: Event) =>
    listener((event as CustomEvent<string>).detail)
  window.addEventListener(OPEN, handle)
  return () => window.removeEventListener(OPEN, handle)
}

/** The assistant finished a turn and may have changed app data. */
export function announceAssistantChange() {
  window.dispatchEvent(new Event(CHANGED))
}

export function onAssistantChange(listener: () => void) {
  window.addEventListener(CHANGED, listener)
  return () => window.removeEventListener(CHANGED, listener)
}
