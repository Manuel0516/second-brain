import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatDistanceToNowStrict } from 'date-fns'
import { useDialogFocus } from '../../components/useDialogFocus'
import { notesApi } from './api'
import { PageGlyph } from './PageGlyph'
import type { Page, SearchResult } from './types'

interface QuickSearchProps {
  pages: Page[]
  onOpenPage: (id: string) => void
  onOpenEvent: (id: string) => void
  onCreate: (title: string) => void
  onClose: () => void
}

interface Row {
  key: string
  icon: React.ReactNode
  title: string
  detail?: string | null
  run: () => void
}

/** Most recently edited pages first. */
export function recentPages(pages: Page[], limit: number): Page[] {
  return pages
    .filter((page) => page.type !== 'folder' && !page.is_template)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, limit)
}

export const editedAgo = (page: Page) =>
  formatDistanceToNowStrict(new Date(page.updated_at), { addSuffix: true })

/** Ctrl/⌘ K: titles match instantly from memory, full text follows. */
export function QuickSearch({
  pages,
  onOpenPage,
  onOpenEvent,
  onCreate,
  onClose,
}: QuickSearchProps) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ query: string; items: SearchResult[] }>({
    query: '',
    items: [],
  })
  const [index, setIndex] = useState(0)
  const dialogRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const needle = query.trim().toLowerCase()

  useDialogFocus({
    open: true,
    dialogRef,
    initialFocusRef: inputRef,
    onEscape: onClose,
  })

  useEffect(() => {
    if (!needle) return
    let active = true
    const timer = setTimeout(() => {
      notesApi
        .search(needle)
        .then((items) => active && setFound({ query: needle, items }))
        // Title matches still work without the server.
        .catch(() => {})
    }, 150)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [needle])

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [index])

  const byId = new Map(pages.map((page) => [page.id, page]))
  const pageRow = (page: Page, detail?: string | null): Row => ({
    key: page.id,
    icon: <PageGlyph page={page} />,
    title: page.title || 'Untitled',
    detail:
      detail ??
      (page.parent_page_id
        ? byId.get(page.parent_page_id)?.title
        : editedAgo(page)),
    run: () => onOpenPage(page.id),
  })

  let rows: Row[]
  if (!needle) {
    rows = recentPages(pages, 8).map((page) => pageRow(page))
  } else {
    const local = pages
      .filter((page) => page.title.toLowerCase().includes(needle))
      .sort(
        (a, b) =>
          Number(b.title.toLowerCase().startsWith(needle)) -
            Number(a.title.toLowerCase().startsWith(needle)) ||
          b.updated_at.localeCompare(a.updated_at),
      )
      .slice(0, 8)
    const shown = new Set(local.map((page) => page.id))
    rows = local.map((page) => pageRow(page))
    // Results of the previous query stay up while the next ones load, so the
    // list does not blink on every keystroke.
    for (const item of found.items) {
      if (shown.has(item.id)) continue
      rows.push({
        key: item.id,
        icon:
          item.type === 'event' ? (
            item.icon || '◷'
          ) : (
            <PageGlyph page={{ icon: item.icon ?? null, type: 'page' }} />
          ),
        title: item.title || 'Untitled',
        detail: item.type === 'event' ? 'Event' : item.snippet,
        run: () =>
          item.type === 'event' ? onOpenEvent(item.id) : onOpenPage(item.id),
      })
    }
    rows.push({
      key: 'create',
      icon: '+',
      title: `Create “${query.trim()}”`,
      run: () => onCreate(query.trim()),
    })
  }
  const active = Math.min(index, rows.length - 1)

  const choose = (row: Row | undefined) => {
    if (!row) return
    onClose()
    row.run()
  }

  return createPortal(
    // Pointer convenience only; Escape closes it from the keyboard.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="scope-prompt notes-search-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="notes-search"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search notes"
      >
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="notes-search-results"
          aria-activedescendant={rows[active] && `notes-search-${active}`}
          aria-label="Search notes and events"
          placeholder="Search notes and events…"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setIndex(0)
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              const step = event.key === 'ArrowDown' ? 1 : -1
              if (rows.length)
                setIndex((active + step + rows.length) % rows.length)
            } else if (event.key === 'Enter') {
              event.preventDefault()
              choose(rows[active])
            }
          }}
        />
        <div
          id="notes-search-results"
          className="notes-search-results"
          role="listbox"
          aria-label={needle ? 'Results' : 'Recent notes'}
          ref={listRef}
        >
          {!needle && rows.length > 0 && <h4>Recent</h4>}
          {rows.map((row, position) => (
            <button
              key={row.key}
              id={`notes-search-${position}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={position === active}
              onPointerMove={() => position !== active && setIndex(position)}
              onClick={() => choose(row)}
            >
              <span className="notes-search-icon" aria-hidden="true">
                {row.icon}
              </span>
              <span className="notes-search-title">{row.title}</span>
              {row.detail && <small>{row.detail}</small>}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}
