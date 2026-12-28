import type { Page } from './types'

/** A page's icon, or a quiet outline of what it is when it has none. */
export function PageGlyph({ page }: { page: Pick<Page, 'icon' | 'type'> }) {
  if (page.icon) return page.icon
  return (
    <svg
      className="notes-glyph"
      width="15"
      height="15"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {page.type === 'folder' ? (
        <path d="M2.5 5.5a1 1 0 011-1h4l2 2h7a1 1 0 011 1v8a1 1 0 01-1 1h-13a1 1 0 01-1-1z" />
      ) : (
        <path d="M11.5 2.5h-6a1 1 0 00-1 1v13a1 1 0 001 1h9a1 1 0 001-1v-10zM11.5 2.5v4h4M7.5 10.5h5M7.5 13.5h5" />
      )}
    </svg>
  )
}
