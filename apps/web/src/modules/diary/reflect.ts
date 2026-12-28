import { askAssistant } from '../../lib/assistant'
import { longDay } from './api'

/** The optional guided conversation. It adds to the open entry, or makes one. */
export const reflectWithAI = (date: string, entryId: string | null = null) =>
  askAssistant(
    `Let's do my diary check-in for ${longDay(date)} (${date}). Use the diary-check-in skill.` +
      (entryId ? ` Add it to my entry ${entryId}.` : ''),
  )
