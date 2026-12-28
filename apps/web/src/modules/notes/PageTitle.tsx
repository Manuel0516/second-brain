import { useImperativeHandle, useRef, useState } from 'react'

export interface PageTitleHandle {
  focusEnd: () => void
}

interface PageTitleProps {
  ref?: React.Ref<PageTitleHandle>
  title: string
  readOnly: boolean
  startFocused?: boolean
  onChange: (title: string) => void
  /** Enter was pressed; `rest` is the text that followed the caret. */
  onEnter: (rest: string) => void
  onArrowDown: () => void
}

/** "Untitled" is what the server stores for a blank title, not a title. */
const shown = (title: string) => (title === 'Untitled' ? '' : title)

/**
 * The page title, written like the first line of the document. While focused
 * it shows its own draft, so a save response or a remote edit can never
 * rewrite the text under the caret.
 */
export function PageTitle({
  ref,
  title,
  readOnly,
  startFocused = false,
  onChange,
  onEnter,
  onArrowDown,
}: PageTitleProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const value = draft ?? shown(title)

  const edit = (next: string) => {
    setDraft(next)
    onChange(next)
  }

  useImperativeHandle(ref, () => ({
    focusEnd: () => {
      const input = inputRef.current
      input?.focus()
      input?.setSelectionRange(input.value.length, input.value.length)
    },
  }))

  return (
    // The wrapper mirrors the text so the textarea grows with it, CSS only.
    <div className="notes-title" data-value={value}>
      <textarea
        ref={inputRef}
        className="notes-title-input"
        aria-label="Page title"
        rows={1}
        maxLength={255}
        placeholder="Untitled"
        value={value}
        readOnly={readOnly}
        // A page the user just created: naming it is the next thing they do.
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus={startFocused}
        onFocus={() => setDraft(shown(title))}
        onBlur={() => setDraft(null)}
        onChange={(event) => edit(event.target.value.replace(/\s*\n\s*/g, ' '))}
        onKeyDown={(event) => {
          // Enter that confirms an IME composition belongs to the IME.
          if (event.nativeEvent.isComposing || readOnly) return
          const input = event.currentTarget
          if (event.key === 'Enter') {
            event.preventDefault()
            const rest = value.slice(input.selectionEnd).trimStart()
            if (input.selectionStart < value.length)
              edit(value.slice(0, input.selectionStart).trimEnd())
            onEnter(rest)
          } else if (event.key === 'ArrowDown' && !event.shiftKey) {
            const lineHeight = parseFloat(getComputedStyle(input).lineHeight)
            const oneLine = input.clientHeight < lineHeight * 2
            if (!oneLine && input.selectionEnd < value.length) return
            event.preventDefault()
            onArrowDown()
          }
        }}
      />
    </div>
  )
}
