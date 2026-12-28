import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Popover } from './Popover'

interface EmojiPickerProps {
  icon: string
  onChange: (icon: string) => void
  /** The user's favourite emojis (Settings → General). */
  presets: string[]
  label?: string
  /** Replaces the default square trigger's look and content. */
  triggerClassName?: string
  triggerContent?: React.ReactNode
}

interface EmojiGroup {
  name: string
  items: { emoji: string; keywords: string }[]
}

const RECENT_KEY = 'sb-recent-emojis'
const RECENT_LIMIT = 16
// The shortest icon column in the database; longer values would be rejected.
const ICON_MAX = 16

function readRecent(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(stored)
      ? stored.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

function rememberRecent(emoji: string) {
  try {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify(
        [emoji, ...readRecent().filter((item) => item !== emoji)].slice(
          0,
          RECENT_LIMIT,
        ),
      ),
    )
  } catch {
    // Private mode or full storage — recents are only a convenience.
  }
}

/** ~100 KB of names, so it loads with the first picker, not with the app. */
let emojiGroups: Promise<EmojiGroup[]> | undefined
const loadEmojiGroups = () =>
  (emojiGroups ??= import('./emojiData.json').then(({ default: data }) =>
    Object.entries(data).map(([name, list]) => ({
      name,
      items: list.split('|').map((entry) => {
        const split = entry.indexOf(' ')
        return { emoji: entry.slice(0, split), keywords: entry.slice(split) }
      }),
    })),
  ))

/** A pasted emoji or Nerd Font glyph — anything without plain letters. */
const isGlyph = (value: string) =>
  value.length > 0 && value.length <= ICON_MAX && !/[\p{ASCII}]/u.test(value)

export function EmojiPicker({
  icon,
  onChange,
  presets,
  label = 'icon',
  triggerClassName = 'editor-icon-trigger',
  triggerContent,
}: EmojiPickerProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const close = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }
  const pick = (value: string) => {
    if (value) rememberRecent(value)
    onChange(value)
    close()
  }

  return (
    <div className="editor-icon-picker">
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={`Choose ${label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {triggerContent ??
          (icon ? (
            <span className="event-icon-glyph" aria-hidden="true">
              {icon}
            </span>
          ) : (
            <svg
              className="editor-icon-empty"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M8.5 14.5a4 4 0 0 0 7 0" />
              <path d="M9 9.5h.01M15 9.5h.01" />
            </svg>
          ))}
      </button>
      {open && (
        <Popover
          anchorRef={triggerRef}
          open
          onClose={() => setOpen(false)}
          className="emoji-popover"
          role="dialog"
          ariaLabel={`${label} picker`}
        >
          <EmojiPanel
            icon={icon}
            presets={presets}
            onPick={pick}
            onClose={close}
          />
        </Popover>
      )}
    </div>
  )
}

function EmojiPanel({
  icon,
  presets,
  onPick,
  onClose,
}: {
  icon: string
  presets: string[]
  onPick: (value: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [groups, setGroups] = useState<EmojiGroup[]>([])
  const [recent] = useState(readRecent)
  const searchRef = useRef<HTMLInputElement>(null)
  const needle = useDeferredValue(query).trim().toLowerCase()

  useEffect(() => {
    let active = true
    void loadEmojiGroups().then((loaded) => active && setGroups(loaded))
    // Not on touch: the keyboard would cover the emojis being offered.
    if (!window.matchMedia?.('(pointer: coarse)').matches)
      searchRef.current?.focus()
    return () => {
      active = false
    }
  }, [])

  const sections = useMemo(() => {
    if (!needle) {
      const favourites = [...new Set(presets)]
      return [
        { name: 'Favourites', items: favourites.map((emoji) => ({ emoji })) },
        {
          name: 'Recent',
          items: recent
            .filter((emoji) => !favourites.includes(emoji))
            .map((emoji) => ({ emoji })),
        },
        ...groups,
      ]
    }
    const words = needle.split(/\s+/)
    const items = groups
      .flatMap((group) => group.items)
      .filter(
        ({ emoji, keywords }) =>
          emoji === needle ||
          words.every((word) => keywords.includes(` ${word}`)),
      )
    if (isGlyph(needle) && !items.some(({ emoji }) => emoji === needle))
      items.unshift({ emoji: needle, keywords: '' })
    return [{ name: 'Results', items }]
  }, [groups, needle, presets, recent])

  const visible = sections.filter((section) => section.items.length > 0)

  return (
    // Keyboard handling for the whole panel; the controls inside are native.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="emoji-panel"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          // Close only the picker, not the dialog it may be opened from.
          event.stopPropagation()
          onClose()
          return
        }
        if (event.key === 'Enter' && event.target === searchRef.current) {
          event.preventDefault()
          const first = needle && visible[0]?.items[0]
          if (first) onPick(first.emoji)
          return
        }
        const step = {
          ArrowRight: 1,
          ArrowLeft: -1,
          ArrowDown: 8,
          ArrowUp: -8,
        }[event.key]
        const inSearch = event.target === searchRef.current
        if (!step || (inSearch && event.key !== 'ArrowDown')) return
        event.preventDefault()
        const choices = Array.from(
          event.currentTarget.querySelectorAll<HTMLButtonElement>(
            '.emoji-choice',
          ),
        )
        const next = inSearch
          ? 0
          : choices.indexOf(event.target as HTMLButtonElement) + step
        if (next < 0) searchRef.current?.focus()
        else choices[Math.min(next, choices.length - 1)]?.focus()
      }}
    >
      <div className="emoji-search">
        <input
          ref={searchRef}
          className="input"
          type="text"
          aria-label="Search emojis"
          placeholder="Search or paste an emoji…"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {icon && (
          <button
            type="button"
            className="emoji-remove"
            onClick={() => onPick('')}
          >
            Remove
          </button>
        )}
      </div>
      <div className="emoji-scroll">
        {visible.map((section) => (
          <section key={section.name} className="emoji-section">
            <h4>{section.name}</h4>
            <div className="emoji-grid">
              {section.items.map(({ emoji }) => (
                <button
                  key={emoji}
                  type="button"
                  className="emoji-choice"
                  aria-pressed={icon === emoji}
                  onClick={() => onPick(emoji)}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </section>
        ))}
        {needle && groups.length > 0 && !visible.length && (
          <p className="emoji-empty">No emoji found</p>
        )}
      </div>
    </div>
  )
}
