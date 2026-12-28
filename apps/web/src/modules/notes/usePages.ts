import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { notesApi } from './api'
import { pageSaver, type PagePatch } from './pageSaver'
import type { Page } from './types'

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b)

/** Server copy + whatever is still unsaved locally + the loaded document. */
function reconcile(server: Page, local: Page | undefined): Page {
  return {
    ...server,
    // Keep the open document's reference: replacing it with an equal copy
    // would make the editor compare or reset itself after every autosave.
    content: local?.content ?? server.content,
    ...pageSaver.unsaved(server.id),
  }
}

export function useSaveState(id: string) {
  return useSyncExternalStore(pageSaver.onState, () => pageSaver.state(id))
}

/**
 * Page state shared by the Notes module and the calendar's note pane: a light
 * list for navigation, documents loaded on demand, optimistic edits.
 */
export function usePages(activeId?: string) {
  const [pages, setPages] = useState<Page[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const loadingIds = useRef(new Set<string>())
  // Created here, possibly missing from a list that was requested earlier.
  const createdIds = useRef(new Set<string>())

  const refreshList = useCallback(async () => {
    const startedAt = pageSaver.now()
    const list = await notesApi.list()
    setPages((current) => {
      const byId = new Map(current.map((page) => [page.id, page]))
      const listed = new Set(list.map((page) => page.id))
      return [
        ...list.map((page) => {
          const local = byId.get(page.id)
          return local && pageSaver.changedSince(page.id, startedAt)
            ? local
            : reconcile(page, local)
        }),
        ...current.filter(
          (page) => createdIds.current.has(page.id) && !listed.has(page.id),
        ),
      ]
    })
  }, [])

  useEffect(() => {
    let active = true
    refreshList()
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error ? reason.message : 'Could not load pages',
          )
      })
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [refreshList])

  useEffect(
    () =>
      pageSaver.onSaved((saved) => {
        setError('')
        setPages((current) =>
          current.map((page) =>
            page.id === saved.id ? reconcile(saved, page) : page,
          ),
        )
      }),
    [],
  )
  useEffect(
    () =>
      pageSaver.onError((reason) => {
        const refused = reason.status && reason.status < 500
        setError(
          refused
            ? reason.message
            : 'Could not save. Your changes are kept and will be retried.',
        )
        // Undo the optimistic version of whatever was refused.
        if (refused) void refreshList().catch(() => {})
      }),
    [refreshList],
  )

  /** Fetch a page's document, or refresh it if it changed elsewhere. */
  const loadPage = useCallback(async (id: string) => {
    if (loadingIds.current.has(id)) return
    loadingIds.current.add(id)
    const startedAt = pageSaver.now()
    try {
      const fetched = await notesApi.get(id)
      setPages((current) => {
        const local = current.find((page) => page.id === id)
        if (!local) return [...current, reconcile(fetched, undefined)]
        const stale = pageSaver.changedSince(id, startedAt)
        const keepContent =
          local.content !== null &&
          (stale ||
            pageSaver.isEditing(id) ||
            sameJson(local.content, fetched.content))
        const next = {
          ...(stale ? local : reconcile(fetched, local)),
          content: keepContent ? local.content : fetched.content,
        }
        return current.map((page) => (page.id === id ? next : page))
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load note')
    } finally {
      loadingIds.current.delete(id)
    }
  }, [])

  // Open instantly from what is loaded, then catch up with other devices —
  // also when coming back to a tab or app that was in the background.
  useEffect(() => {
    // State is only set once the request settles, never synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (activeId) void loadPage(activeId)
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      void refreshList().catch(() => {})
      if (activeId) void loadPage(activeId)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [activeId, loadPage, refreshList])

  const addPage = useCallback((page: Page) => {
    createdIds.current.add(page.id)
    setPages((current) => [
      ...current.filter((item) => item.id !== page.id),
      page,
    ])
  }, [])

  const removePages = useCallback((ids: Set<string>) => {
    ids.forEach((id) => createdIds.current.delete(id))
    setPages((current) => current.filter((page) => !ids.has(page.id)))
  }, [])

  const patchPage = useCallback((id: string, input: PagePatch, delay = 0) => {
    setPages((current) =>
      current.map((page) => (page.id === id ? { ...page, ...input } : page)),
    )
    pageSaver.queue(id, input, delay)
  }, [])

  /** An edit pushed from another device, collaborator or the assistant. */
  const applyRemotePatch = useCallback(
    (
      id: string,
      input: Partial<Pick<Page, 'title' | 'icon' | 'cover' | 'content'>>,
    ) => {
      const incoming = { ...input }
      // Unsaved local edits win; they are about to be written over this.
      for (const key of Object.keys(pageSaver.unsaved(id)))
        delete incoming[key as keyof typeof incoming]
      if (pageSaver.isEditing(id)) delete incoming.content
      setPages((current) =>
        current.map((page) => {
          if (page.id !== id) return page
          const next = { ...page, ...incoming }
          if (sameJson(page.content, next.content)) next.content = page.content
          return next
        }),
      )
    },
    [],
  )

  return {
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
  }
}
