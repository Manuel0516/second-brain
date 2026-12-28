import { apiCall } from '../../lib/api'
import type { Backlink, Page, SearchResult } from './types'

/** Identifies this tab, so it can skip the live echo of its own edits. */
export const CLIENT_ID = Math.random().toString(36).slice(2)

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      detail?: string | { msg?: string }[]
    } | null
    const detail = body?.detail
    const message = Array.isArray(detail)
      ? detail[0]?.msg
      : detail || `Request failed (${response.status})`
    throw Object.assign(new Error(message || 'Request failed'), {
      status: response.status,
    })
  }
  return response.json() as Promise<T>
}

export const notesApi = {
  /** The page tree without documents (`content` is null until loaded). */
  list: () => apiCall('/api/pages?content=false').then(json<Page[]>),
  get: (id: string) => apiCall(`/api/pages/${id}`).then(json<Page>),
  create: (
    input: Partial<Pick<Page, 'title' | 'icon' | 'parent_page_id' | 'type'>>,
  ) =>
    apiCall('/api/pages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }).then(json<Page>),
  patch: (
    id: string,
    input: Partial<
      Pick<
        Page,
        | 'title'
        | 'icon'
        | 'content'
        | 'parent_page_id'
        | 'position'
        | 'type'
        | 'is_template'
        | 'cover'
        | 'properties'
      >
    >,
    keepalive = false,
  ) => {
    const body = JSON.stringify(input)
    return apiCall(`/api/pages/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Id': CLIENT_ID,
      },
      body,
      // Browsers reject keepalive bodies over 64 KB outright.
      keepalive: keepalive && body.length < 20_000,
    }).then(json<Page>)
  },
  remove: (id: string) =>
    apiCall(`/api/pages/${id}`, { method: 'DELETE' }).then((response) => {
      if (!response.ok) return json<never>(response)
    }),
  trash: () => apiCall('/api/pages/trash').then(json<Page[]>),
  deletePermanent: (id: string) =>
    apiCall(`/api/pages/${id}/permanent`, { method: 'DELETE' }).then(
      (response) => {
        if (!response.ok) return json<never>(response)
      },
    ),
  restore: (id: string) =>
    apiCall(`/api/pages/${id}/restore`, { method: 'POST' }).then(json<Page>),
  duplicate: (id: string) =>
    apiCall(`/api/pages/${id}/duplicate`, { method: 'POST' }).then(json<Page>),
  backlinks: (type: string, id: string) =>
    apiCall(`/api/nodes/${type}/${id}/backlinks`).then(json<Backlink[]>),
  search: (query: string) =>
    query.trim()
      ? apiCall(`/api/search?q=${encodeURIComponent(query)}`).then(
          json<SearchResult[]>,
        )
      : notesApi.list().then((pages): SearchResult[] =>
          pages.slice(0, 50).map(({ id, title }) => ({
            id,
            title,
            type: 'page' as const,
          })),
        ),
}
