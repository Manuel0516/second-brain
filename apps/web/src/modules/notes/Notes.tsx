import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { AppRail } from '../../components/AppRail'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { notesApi } from './api'
import { CreatePageMenu } from './CreatePageMenu'
import { Sidebar } from './Sidebar'
import { PageGlyph } from './PageGlyph'
import { PageView } from './PageView'
import { TrashView } from './TrashView'
import { QuickSearch, editedAgo, recentPages } from './QuickSearch'
import { usePages } from './usePages'
import type { Page } from './types'
import './notes.css'

/** Skeleton loader that mirrors the SettingsSkeleton pattern:
 *  staggered cards of pulse-shimmer placeholders shown while pages load. */
function NotesSkeleton({ type }: { type: 'overview' | 'page' }) {
  if (type === 'page') {
    return (
      <div className="notes-skeleton-page">
        {/* Breadcrumbs placeholder */}
        <div className="skeleton" style={{ height: 14, width: 160 }} />
        {/* Icon + title head */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="skeleton notes-skeleton-icon" />
          <div className="skeleton" style={{ height: 34, width: 300 }} />
        </div>
        {/* Content lines */}
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ display: 'grid', gap: 8 }}>
            <div className="skeleton" style={{ height: 14, width: '100%' }} />
            <div className="skeleton" style={{ height: 14, width: '85%' }} />
            <div className="skeleton" style={{ height: 14, width: '60%' }} />
          </div>
        ))}
        <div className="skeleton" style={{ height: 14, width: '40%' }} />
      </div>
    )
  }
  return (
    <div className="notes-skeleton-overview">
      <div className="skeleton" style={{ height: 26, width: 120 }} />
      {[0, 1, 2, 3, 4].map((i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '6px 10px',
          }}
        >
          <div className="skeleton notes-skeleton-glyph" />
          <div className="skeleton" style={{ height: 14, width: 180 }} />
        </div>
      ))}
    </div>
  )
}

export function Notes() {
  const navigate = useNavigate()
  const { pageId } = useParams<{ pageId: string }>()
  const {
    pages,
    addPage,
    removePages,
    loading,
    error,
    setError,
    refreshList,
    loadPage,
    patchPage,
    applyRemotePatch,
  } = usePages(pageId)
  /** The page created in this visit, whose title should take the caret. */
  const [newPageId, setNewPageId] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [trash, setTrash] = useState<Page[] | null>(null)
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 640,
  )
  const [isRailMobile, setIsRailMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 800,
  )
  const [sidebarOpen, setSidebarOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth > 800,
  )
  const [pendingDelete, setPendingDelete] = useState<Page | null>(null)
  const [createMenu, setCreateMenu] = useState<'topbar' | null>(null)
  const newPageRef = useRef<HTMLButtonElement>(null)
  // Minimal toast: one message + timeout, used for safe/undoable feedback.
  const [toast, setToast] = useState('')
  const toastTimer = useRef(0)
  const showToast = (message: string) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2500)
  }
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey)
        return
      if (event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      setSearchOpen((open) => !open)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const openPage = useCallback(
    (id: string) => {
      setTrash(null)
      navigate(`/notes/${id}`)
    },
    [navigate],
  )
  const openEvent = useCallback(
    (id: string) => navigate('/calendar', { state: { openEventId: id } }),
    [navigate],
  )
  useEffect(() => {
    const drawer = window.matchMedia('(max-width: 800px)')
    const updateDrawer = () => {
      setIsRailMobile(drawer.matches)
      setSidebarOpen(!drawer.matches)
    }
    drawer.addEventListener('change', updateDrawer)
    return () => drawer.removeEventListener('change', updateDrawer)
  }, [])
  useEffect(() => {
    const media = window.matchMedia('(max-width: 640px)')
    const update = () => setIsMobile(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  const selected = pages.find((page) => page.id === pageId)
  const ancestors = useMemo(() => {
    const result: Page[] = []
    let current = selected
    while (current?.parent_page_id) {
      const parent = pages.find((page) => page.id === current?.parent_page_id)
      if (!parent) break
      result.unshift(parent)
      current = parent
    }
    return result
  }, [pages, selected])

  const createPage = async (
    parentId: string | null,
    type: Page['type'] = 'page',
    title = 'Untitled',
  ): Promise<Page | null> => {
    try {
      const page = await notesApi.create({
        parent_page_id: parentId,
        title,
        type,
      })
      addPage(page)
      return page
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Could not create page',
      )
      return null
    }
  }

  const create = async (
    parentId: string | null,
    type: Page['type'] = 'page',
    title?: string,
  ) => {
    const page = await createPage(parentId, type, title)
    if (page) {
      setNewPageId(page.id)
      openPage(page.id)
    }
  }

  const applyTemplate = async (id: string) => {
    try {
      const copy = await notesApi.duplicate(id)
      // The copy brings a whole subtree — refetch to pick it all up.
      await refreshList()
      openPage(copy.id)
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Could not use template',
      )
    }
  }

  const openTrash = async () => {
    setTrash([])
    try {
      setTrash(await notesApi.trash())
      navigate('/notes')
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Could not load trash',
      )
    }
  }

  const remove = async () => {
    if (!pendingDelete) return
    const id = pendingDelete.id
    try {
      await notesApi.remove(id)
      const removed = new Set(
        pages
          .filter((page) => page.id === id || isChildOf(page, id, pages))
          .map((page) => page.id),
      )
      setPendingDelete(null)
      if (pageId && removed.has(pageId)) navigate('/notes')
      removePages(removed)
      showToast('Moved to trash')
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Could not delete page',
      )
    }
  }

  // Search results, mentions and backlinks can point at a diary entry.
  if (selected?.type === 'diary')
    return <Navigate to={`/diary/${selected.id}`} replace />

  return (
    <div className="notes-shell">
      {(!isRailMobile || sidebarOpen) && (
        <AppRail active="notes" onNavigate={navigate} />
      )}
      <div className="notes-workspace">
        <Sidebar
          pages={pages}
          selectedId={pageId}
          onSelect={openPage}
          onPrefetch={(id) => {
            if (pages.find((page) => page.id === id)?.content === null)
              void loadPage(id)
          }}
          onSearch={() => setSearchOpen(true)}
          onCreate={(parentId, type) => void create(parentId, type)}
          onRename={(id, title) => patchPage(id, { title })}
          onSetType={(id, type) => patchPage(id, { type })}
          onSetTemplate={(id, is_template) => patchPage(id, { is_template })}
          onUseTemplate={(id) => void applyTemplate(id)}
          onMove={(id, parent_page_id, position) =>
            patchPage(id, { parent_page_id, position })
          }
          onDelete={setPendingDelete}
          onOpenTrash={() => void openTrash()}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />
        {sidebarOpen && (
          <div
            className="sidebar-backdrop"
            role="presentation"
            onClick={() => setSidebarOpen(false)}
          />
        )}
        <div className="notes-main">
          <div
            className="notes-topbar"
            style={
              isMobile
                ? {
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    gap: 10,
                    padding: '12px 14px 10px',
                    position: 'relative',
                  }
                : { position: 'relative' }
            }
          >
            <div
              style={
                isMobile
                  ? {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '100%',
                      position: 'relative',
                    }
                  : { display: 'contents' }
              }
            >
              <button
                type="button"
                className="notes-nav-btn"
                aria-label={sidebarOpen ? 'Hide navigation' : 'Show navigation'}
                aria-pressed={sidebarOpen}
                onClick={() => setSidebarOpen((open) => !open)}
                style={
                  isMobile
                    ? { position: 'absolute', left: 0, flexShrink: 0 }
                    : undefined
                }
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="2.5" y="3.5" width="15" height="13" rx="2" />
                  <path d="M7.5 3.5v13" />
                </svg>
              </button>
              <h2
                className="notes-topbar-title"
                style={
                  isMobile
                    ? {
                        textAlign: 'center',
                        flex: '0 1 auto',
                        // Clears the buttons floating on both sides.
                        margin: '0 40px',
                      }
                    : undefined
                }
              >
                {trash ? 'Trash' : selected?.title || 'Notes'}
              </h2>
            </div>
            <button
              className="notes-new-page-fab"
              ref={newPageRef}
              type="button"
              aria-label="New page"
              aria-expanded={createMenu === 'topbar'}
              onClick={() =>
                setCreateMenu(createMenu === 'topbar' ? null : 'topbar')
              }
              style={{ top: isMobile ? 12 : 14, right: isMobile ? 14 : 20 }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M10 4v12M4 10h12" />
              </svg>
            </button>
            <CreatePageMenu
              anchorRef={newPageRef}
              open={createMenu === 'topbar'}
              onClose={() => setCreateMenu(null)}
              onCreate={(type) => void create(null, type)}
            />
          </div>
          <section className="notes-canvas">
            {error && (
              <div className="notes-error" role="alert">
                {error}
              </div>
            )}
            {trash ? (
              <TrashView
                pages={trash}
                onBack={() => setTrash(null)}
                onRestore={(id) =>
                  void notesApi.restore(id).then((page) => {
                    setTrash(
                      (current) =>
                        current?.filter((item) => item.id !== id) ?? [],
                    )
                    addPage(page)
                    showToast('Page restored')
                  })
                }
                onDeleteForever={(id) =>
                  void notesApi
                    .deletePermanent(id)
                    .then(() => {
                      setTrash(
                        (current) =>
                          current?.filter((item) => item.id !== id) ?? [],
                      )
                      showToast('Deleted forever')
                    })
                    .catch((reason) =>
                      setError(
                        reason instanceof Error
                          ? reason.message
                          : 'Could not delete page',
                      ),
                    )
                }
              />
            ) : loading && !selected ? (
              <NotesSkeleton type={pageId ? 'page' : 'overview'} />
            ) : selected ? (
              <PageView
                key={selected.id}
                page={selected}
                ancestors={ancestors}
                pages={pages}
                onPatchPage={patchPage}
                onRemotePatch={applyRemotePatch}
                onReload={loadPage}
                onOpenPage={openPage}
                onOpenEvent={openEvent}
                onCreatePage={(parentId) => void createPage(parentId)}
                onError={setError}
                isNew={selected.id === newPageId}
              />
            ) : (
              <main className="notes-overview" aria-label="All notes">
                <h1>Notes</h1>
                {pages.length === 0 ? (
                  <p className="notes-overview-empty">
                    No pages yet — create one with “New page” above.
                  </p>
                ) : (
                  <>
                    <RecentPages pages={pages} onOpen={openPage} />
                    <h2>All pages</h2>
                    <OverviewTree
                      pages={pages}
                      parentId={null}
                      depth={0}
                      onOpen={openPage}
                    />
                  </>
                )}
              </main>
            )}
          </section>
        </div>
      </div>
      {searchOpen && (
        <QuickSearch
          pages={pages}
          onOpenPage={openPage}
          onOpenEvent={openEvent}
          onCreate={(title) => void create(null, 'page', title)}
          onClose={() => setSearchOpen(false)}
        />
      )}
      {toast && (
        <div className="notes-toast" role="status">
          {toast}
        </div>
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        message={`Move “${pendingDelete?.title}” to trash?`}
        detail="Nested pages will also be moved to trash."
        confirmLabel="Move to trash"
        onConfirm={() => void remove()}
        onCancel={() => setPendingDelete(null)}
        danger={false}
      />
    </div>
  )
}

function isChildOf(page: Page, ancestorId: string, pages: Page[]): boolean {
  let parentId = page.parent_page_id
  while (parentId) {
    if (parentId === ancestorId) return true
    parentId =
      pages.find((candidate) => candidate.id === parentId)?.parent_page_id ??
      null
  }
  return false
}

/** Front page: jump back into what was edited last. */
function RecentPages({
  pages,
  onOpen,
}: {
  pages: Page[]
  onOpen: (id: string) => void
}) {
  const recent = recentPages(pages, 6)
  if (!recent.length) return null
  return (
    <>
      <h2>Recent</h2>
      <div className="notes-recent">
        {recent.map((page) => (
          <button key={page.id} type="button" onClick={() => onOpen(page.id)}>
            <span className="notes-recent-icon" aria-hidden="true">
              <PageGlyph page={page} />
            </span>
            <span className="notes-overview-title">
              {page.title || 'Untitled'}
            </span>
            <small>{editedAgo(page)}</small>
          </button>
        ))}
      </div>
    </>
  )
}

/** Front-page overview: the whole page tree as clickable rows. */
function OverviewTree({
  pages,
  parentId,
  depth,
  onOpen,
}: {
  pages: Page[]
  parentId: string | null
  depth: number
  onOpen: (id: string) => void
}) {
  const children = pages
    .filter((page) => page.parent_page_id === parentId)
    .sort((a, b) => a.position.localeCompare(b.position))
  if (!children.length) return null
  return (
    <ul className="notes-overview-list">
      {children.map((page) => (
        <li key={page.id}>
          <button
            type="button"
            className="notes-overview-row"
            style={{ paddingLeft: 10 + depth * 20 }}
            onClick={() => onOpen(page.id)}
          >
            {page.icon || page.type === 'folder' ? (
              <span className="notes-overview-icon" aria-hidden="true">
                {page.icon || (
                  <svg
                    className="notes-folder-icon"
                    width="13"
                    height="13"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M2.5 5.5a1 1 0 011-1h4l2 2h7a1 1 0 011 1v8a1 1 0 01-1 1h-13a1 1 0 01-1-1z" />
                  </svg>
                )}
              </span>
            ) : null}
            <span className="notes-overview-title">
              {page.title || 'Untitled'}
            </span>
          </button>
          <OverviewTree
            pages={pages}
            parentId={page.id}
            depth={depth + 1}
            onOpen={onOpen}
          />
        </li>
      ))}
    </ul>
  )
}
