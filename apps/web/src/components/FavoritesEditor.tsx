import { useCallback, useRef, useState } from 'react'

function RemoveIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M5 5l10 10M15 5L5 15" />
    </svg>
  )
}

function EmojiTile({
  emoji,
  onRemove,
}: {
  emoji: string
  onRemove: () => void
}) {
  return (
    <div className="fav-tile fav-tile-emoji">
      <span className="event-icon-glyph">{emoji}</span>
      <button
        type="button"
        className="fav-remove"
        onClick={onRemove}
        aria-label={`Remove ${emoji}`}
      >
        <RemoveIcon />
      </button>
    </div>
  )
}

function ColorSwatch({
  color,
  onRemove,
}: {
  color: string
  onRemove: () => void
}) {
  return (
    <div className="fav-tile fav-tile-color" style={{ background: color }}>
      <button
        type="button"
        className="fav-remove"
        onClick={onRemove}
        aria-label={`Remove colour ${color}`}
      >
        <RemoveIcon />
      </button>
    </div>
  )
}

function CoverTile({
  cover,
  onRemove,
}: {
  cover: string
  onRemove: () => void
}) {
  const isGradient = cover.startsWith('gradient:')
  return (
    <div
      className="fav-tile fav-tile-cover"
      style={{
        backgroundImage: isGradient ? undefined : `url("${cover}")`,
        backgroundColor: isGradient ? 'var(--bg-raised)' : undefined,
      }}
    >
      <button
        type="button"
        className="fav-remove"
        onClick={onRemove}
        aria-label="Remove cover"
      >
        <RemoveIcon />
      </button>
    </div>
  )
}

interface FavoriteEmojiEditorProps {
  emojis: string[]
  onChange: (emojis: string[]) => void
  max?: number
}

/** Manage a list of favourite emojis — shown first in emoji pickers (calendar, notes). */
export function FavoriteEmojiEditor({
  emojis,
  onChange,
  max = 32,
}: FavoriteEmojiEditorProps) {
  const [input, setInput] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const add = useCallback(() => {
    const trimmed = input.trim()
    if (!trimmed || emojis.length >= max) return
    onChange([...emojis, trimmed])
    setInput('')
    inputRef.current?.focus()
  }, [input, emojis, max, onChange])

  const remove = useCallback(
    (index: number) => onChange(emojis.filter((_, i) => i !== index)),
    [emojis, onChange],
  )

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 6,
        alignItems: 'center',
      }}
    >
      {emojis.map((emoji, i) => (
        <EmojiTile
          key={`${emoji}-${i}`}
          emoji={emoji}
          onRemove={() => remove(i)}
        />
      ))}
      <div className="editor-icon-custom">
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          aria-label="Add emoji"
          placeholder="➕"
          maxLength={8}
          className="event-icon-glyph fav-emoji-input"
          onFocus={(e) => {
            e.currentTarget.parentElement!.style.borderColor = 'var(--accent)'
          }}
          onBlur={(e) => {
            e.currentTarget.parentElement!.style.borderColor =
              'var(--border-strong)'
            if (e.currentTarget.value.trim()) add()
          }}
        />
      </div>
    </div>
  )
}

interface FavoriteColorEditorProps {
  colors: string[]
  onChange: (colors: string[]) => void
  max?: number
}

/** Manage a list of favourite hex colours — shown first in colour pickers. */
export function FavoriteColorEditor({
  colors,
  onChange,
  max = 24,
}: FavoriteColorEditorProps) {
  const add = useCallback(
    (color: string) => {
      if (colors.length >= max) return
      onChange([...colors, color])
    },
    [colors, max, onChange],
  )

  const remove = useCallback(
    (index: number) => onChange(colors.filter((_, i) => i !== index)),
    [colors, onChange],
  )

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        alignItems: 'center',
      }}
    >
      {colors.map((color, i) => (
        <ColorSwatch
          key={`${color}-${i}`}
          color={color}
          onRemove={() => remove(i)}
        />
      ))}
      <label className="color-custom fav-color-custom" title="Add colour">
        <input
          type="color"
          aria-label="Add colour"
          onChange={(e) => add(e.target.value)}
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0,
            cursor: 'pointer',
            width: '100%',
            height: '100%',
          }}
        />
        <span className="fav-hint">+</span>
      </label>
    </div>
  )
}

interface FavoriteCoverEditorProps {
  covers: string[]
  onChange: (covers: string[]) => void
  max?: number
}

/** Manage a list of favourite cover image URLs — shown first in the cover picker. */
export function FavoriteCoverEditor({
  covers,
  onChange,
  max = 12,
}: FavoriteCoverEditorProps) {
  const [input, setInput] = useState('')

  const add = useCallback(() => {
    const trimmed = input.trim()
    if (!trimmed || covers.length >= max) return
    onChange([...covers, trimmed])
    setInput('')
  }, [input, covers, max, onChange])

  const remove = useCallback(
    (index: number) => onChange(covers.filter((_, i) => i !== index)),
    [covers, onChange],
  )

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
        }}
      >
        {covers.map((cover, i) => (
          <CoverTile
            key={`${cover}-${i}`}
            cover={cover}
            onRemove={() => remove(i)}
          />
        ))}
      </div>
      <input
        className="input"
        type="url"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add()
          }
        }}
        onBlur={add}
        placeholder="Paste image URL, press Enter…"
        aria-label="Add favourite cover image URL"
      />
    </div>
  )
}
