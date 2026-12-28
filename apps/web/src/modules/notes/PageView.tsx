import { useCallback, useRef, useState } from 'react'
import type { JSONContent } from '@tiptap/react'
import { BlockEditor, type BlockEditorHandle } from './editor/BlockEditor'
import { Backlinks } from './Backlinks'
import { notesApi } from './api'
import { useSettings } from '../../context/SettingsContext'
import { EmojiPicker } from '../../components/EmojiPicker'
import { CoverPicker, coverClass } from './CoverPicker'
import { PageTitle, type PageTitleHandle } from './PageTitle'
import { pageSaver, type PagePatch } from './pageSaver'
import { useSaveState } from './usePages'
import type { Backlink, Page, SearchResult } from './types'
import { ShareManager } from '../../components/ShareManager'
import { useNoteCollaboration } from './NoteCollaboration'

interface PageViewProps {
  page: Page
  ancestors: Page[]
  /** All loaded pages — needed to render folders. */
  pages: Page[]
  /** This and the onOpen* handlers must be referentially stable: the editor
   *  is memoized on them so typing a title never re-renders it. */
  onPatchPage: (id: string, input: PagePatch, delay?: number) => void
  onRemotePatch: (
    id: string,
    input: Partial<Pick<Page, 'title' | 'icon' | 'cover' | 'content'>>,
  ) => void
  /** Refetch this page (sharing changed, or live updates were missed). */
  onReload: (id: string) => void
  onOpenPage: (id: string) => void
  onOpenEvent?: (id: string) => void
  onCreatePage?: (parentId: string) => void
  onError?: (message: string) => void
  /** The page was just created: start in the title. */
  isNew?: boolean
}

const TITLE_SAVE_DELAY = 400

export function SaveStatus({
  pageId,
  presence,
}: {
  pageId: string
  presence: number
}) {
  const state = useSaveState(pageId)
  return (
    <span className={`notes-save-state ${state}`} role="status">
      {presence > 1 && `${presence} here · `}
      {state === 'saving'
        ? 'Saving…'
        : state === 'error'
          ? 'Not saved yet'
          : 'Saved'}
    </span>
  )
}

/** Mount with `key={page.id}`: local state belongs to one page. */
export function PageView({
  page,
  ancestors,
  pages,
  onPatchPage,
  onRemotePatch,
  onReload,
  onOpenPage,
  onOpenEvent,
  onCreatePage,
  onError,
  isNew = false,
}: PageViewProps) {
  const pageId = page.id
  const role = page.effective_role ?? 'owner'
  const canEdit = role !== 'viewer'
  const { settings } = useSettings()
  const collaboration = useNoteCollaboration(
    pageId,
    (patch) => onRemotePatch(pageId, patch),
    () => onReload(pageId),
  )
  const coverAnchorRef = useRef<HTMLButtonElement>(null)
  const [coverPickerOpen, setCoverPickerOpen] = useState(false)
  const titleRef = useRef<PageTitleHandle>(null)
  const editorRef = useRef<BlockEditorHandle>(null)

  const saveContent = useCallback(
    (content: JSONContent) => onPatchPage(pageId, { content }),
    [onPatchPage, pageId],
  )
  const markDirty = useCallback(() => pageSaver.markEditing(pageId), [pageId])
  const focusTitle = useCallback(() => titleRef.current?.focusEnd(), [])

  const openNode = useCallback(
    (node: SearchResult | Backlink) => {
      const type = 'type' in node ? node.type : node.source_type
      const id = 'type' in node ? node.id : node.source_id
      if (type === 'page') onOpenPage(id)
      else onOpenEvent?.(id)
    },
    [onOpenEvent, onOpenPage],
  )

  const iconPicker = (trigger?: {
    triggerClassName: string
    triggerContent: string
  }) => (
    <EmojiPicker
      icon={page.icon ?? ''}
      onChange={(icon) => onPatchPage(pageId, { icon: icon || null })}
      presets={settings.favorite_emojis}
      label="page icon"
      {...trigger}
    />
  )
  const coverPicker = coverPickerOpen && (
    <CoverPicker
      anchorRef={coverAnchorRef}
      value={page.cover}
      onChange={(cover) => onPatchPage(pageId, { cover })}
      onClose={() => setCoverPickerOpen(false)}
      favorites={settings.favorite_covers}
    />
  )

  const exportPdf = () => {
    const printable = document
      .querySelector('.notes-page')
      ?.cloneNode(true) as HTMLElement | null
    if (!printable) return
    printable
      .querySelectorAll('[contenteditable]')
      .forEach((element) => element.removeAttribute('contenteditable'))
    printable
      .querySelectorAll(
        '.notes-page-bar, .notes-head-tools, .notes-cover-change, .notes-block-gutter, .notes-selection-toolbar, .notes-slash-menu, .notes-table-toolbar, .notes-column-drop-indicator',
      )
      .forEach((element) => element.remove())
    const iconSlot = printable.querySelector('.editor-icon-picker')
    if (iconSlot) {
      const icon = document.createElement('span')
      icon.className = 'notes-print-icon'
      icon.textContent = page.icon || ''
      iconSlot.replaceWith(icon)
    }
    const title = page.title || 'Untitled'
    const titleField = printable.querySelector('.notes-title')
    if (titleField) {
      const heading = document.createElement('h1')
      heading.className = 'notes-title-input'
      heading.textContent = title
      titleField.replaceWith(heading)
    }
    const styles = Array.from(
      document.head.querySelectorAll('link[rel="stylesheet"], style'),
    )
      .map((style) => style.outerHTML)
      .join('')
    const popup = window.open('', '_blank')
    if (!popup) {
      onError?.('Allow pop-ups for this site to export a PDF')
      return
    }
    popup.addEventListener(
      'load',
      () => {
        popup.focus()
        popup.print()
      },
      { once: true },
    )
    popup.document.write(
      `<!doctype html><html><head><title>Note export</title>${styles}<style>@page{margin:12mm}html,body{print-color-adjust:exact;-webkit-print-color-adjust:exact}.notes-page{width:100%;margin:0;padding:0}.notes-page-head{margin:0 0 20px}.notes-print-icon{font-size:34px;line-height:1}.notes-title-input{margin:0!important}</style></head><body>${printable.outerHTML}</body></html>`,
    )
    popup.document.close()
    popup.document.title = title
    popup.opener = null
  }

  return (
    <main className="notes-page">
      {page.cover && (
        <div
          className={`notes-cover ${coverClass(page.cover)}`}
          style={
            page.cover.startsWith('gradient:')
              ? undefined
              : { backgroundImage: `url("${page.cover}")` }
          }
        >
          {canEdit && (
            <button
              ref={coverAnchorRef}
              type="button"
              className="notes-cover-change"
              aria-expanded={coverPickerOpen}
              onClick={() => setCoverPickerOpen(!coverPickerOpen)}
            >
              Change cover
            </button>
          )}
          {coverPicker}
        </div>
      )}
      <div className="notes-page-bar">
        <nav className="notes-breadcrumbs" aria-label="Breadcrumb">
          {ancestors.map((ancestor) => (
            <button
              key={ancestor.id}
              type="button"
              onClick={() => onOpenPage(ancestor.id)}
            >
              {ancestor.title || 'Untitled'}
            </button>
          ))}
        </nav>
        {canEdit && (
          <SaveStatus pageId={pageId} presence={collaboration.presence} />
        )}
        <div className="notes-page-actions">
          <ShareManager
            resource="pages"
            resourceId={pageId}
            collaborators={page.collaborators ?? []}
            owner={role === 'owner'}
            effectiveRole={role === 'owner' ? undefined : role}
            ownerEmail={page.owner_email}
            ownerName={page.owner_name}
            onChanged={() => onReload(pageId)}
          />
          <button type="button" className="notes-print" onClick={exportPdf}>
            Export PDF
          </button>
        </div>
      </div>
      <div className="notes-page-head">
        {canEdit && (!page.icon || !page.cover) && (
          <div className="notes-head-tools">
            {!page.icon &&
              iconPicker({
                triggerClassName: 'notes-head-tool',
                triggerContent: 'Add icon',
              })}
            {!page.cover && (
              <button
                ref={coverAnchorRef}
                type="button"
                className="notes-head-tool"
                aria-expanded={coverPickerOpen}
                onClick={() => setCoverPickerOpen(!coverPickerOpen)}
              >
                Add cover
              </button>
            )}
            {!page.cover && coverPicker}
          </div>
        )}
        <div className="notes-title-row">
          {page.icon &&
            (canEdit ? (
              iconPicker()
            ) : (
              <span className="event-icon-glyph" aria-hidden="true">
                {page.icon}
              </span>
            ))}
          <PageTitle
            ref={titleRef}
            title={page.title}
            readOnly={!canEdit}
            startFocused={isNew}
            onChange={(title) =>
              onPatchPage(pageId, { title }, TITLE_SAVE_DELAY)
            }
            onEnter={(text) => editorRef.current?.focusStart({ text })}
            onArrowDown={() => editorRef.current?.focusStart()}
          />
        </div>
      </div>
      {page.type === 'folder' ? (
        <div className="notes-list-view">
          {pages
            .filter((item) => item.parent_page_id === page.id)
            .map((child) => (
              <button
                key={child.id}
                type="button"
                className="notes-record-title notes-list-row"
                onClick={() => onOpenPage(child.id)}
              >
                {child.icon && <span aria-hidden="true">{child.icon}</span>}
                {child.title || 'Untitled'}
              </button>
            ))}
          {!pages.some((item) => item.parent_page_id === page.id) && (
            <p className="notes-empty">This folder is empty.</p>
          )}
          {onCreatePage && (
            <button
              type="button"
              className="notes-new-record"
              onClick={() => onCreatePage(page.id)}
            >
              + New page
            </button>
          )}
        </div>
      ) : page.content ? (
        <BlockEditor
          ref={editorRef}
          content={page.content}
          onChange={saveContent}
          onDirty={markDirty}
          onExitTop={focusTitle}
          onSearch={notesApi.search}
          onMentionClick={openNode}
          bulletStyle={settings.notes_bullet_style}
          numberedStyle={settings.notes_numbered_style}
          readOnly={!canEdit}
        />
      ) : (
        <div className="notes-body-skeleton" aria-label="Loading note">
          <div className="skeleton" />
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      )}
      <Backlinks nodeType="page" nodeId={pageId} onOpen={openNode} />
    </main>
  )
}
