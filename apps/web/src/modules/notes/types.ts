import type { JSONContent } from '@tiptap/react'

export type NodeType = 'page' | 'event'

export interface Page {
  id: string
  title: string
  icon: string | null
  /** null: not loaded yet — never treat it as an empty note. */
  content: JSONContent | null
  parent_page_id: string | null
  position: string
  /** diary: the text of a diary entry, listed in the Diary instead of here. */
  type: 'page' | 'folder' | 'diary'
  is_template: boolean
  cover: string | null
  properties: Record<string, unknown>
  created_at: string
  updated_at: string
  deleted_at?: string | null
  effective_role?: 'owner' | 'editor' | 'viewer'
  owner_email?: string | null
  owner_name?: string | null
  collaborators?: Array<{
    user_id: string
    email: string
    role: 'viewer' | 'editor'
  }>
}

export interface Backlink {
  id: string
  source_type: NodeType
  source_id: string
  title: string
  relation: string
  parent_title?: string | null
}

export interface SearchResult {
  id: string
  type: NodeType
  title: string
  icon?: string | null
  snippet?: string | null
  parent_title?: string | null
}

export const EMPTY_DOCUMENT: JSONContent = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
}
