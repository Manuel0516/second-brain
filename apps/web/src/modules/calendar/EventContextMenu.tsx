import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Popover } from '../../components/Popover'
import { canEditEvent, copyEvents, deleteEvents } from './eventActions'
import type { CalendarData, CalendarEvent } from './types'

export interface EventMenuTarget {
  event: CalendarEvent
  x: number
  y: number
}

interface Props {
  target: EventMenuTarget | null
  calendars: CalendarData[]
  onClose: () => void
  onOpen: (event: CalendarEvent) => void
  /** Called after Duplicate/Delete succeed so the view reloads. */
  onChanged: () => void
  onError: (message: string) => void
  /** Only the time grid has a paste target, so Copy is optional. */
  onCopy?: (event: CalendarEvent) => void
}

/** Right-click quick actions for a calendar event. */
export function EventContextMenu({
  target,
  calendars,
  onClose,
  onOpen,
  onChanged,
  onError,
  onCopy,
}: Props) {
  const anchorRef = useRef<HTMLSpanElement>(null)
  const [confirming, setConfirming] = useState<CalendarEvent | null>(null)
  const event = target?.event
  const editable = event ? canEditEvent(event, calendars) : false

  const run = async (action: () => Promise<unknown>) => {
    onClose()
    try {
      await action()
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Something went wrong.')
    }
  }

  return (
    <>
      {target && event && (
        <>
          {/* Portalled: a transformed ancestor would break position: fixed. */}
          {createPortal(
            <span
              ref={anchorRef}
              className="event-menu-anchor"
              style={{ left: target.x, top: target.y }}
            />,
            document.body,
          )}
          <Popover
            anchorRef={anchorRef}
            open
            onClose={onClose}
            role="menu"
            ariaLabel={`${event.title || 'Event'} actions`}
            className="dropdown-list event-menu"
          >
            <button
              type="button"
              role="menuitem"
              className="dropdown-option"
              onClick={() => {
                onClose()
                onOpen(event)
              }}
            >
              Open
            </button>
            <button
              type="button"
              role="menuitem"
              className="dropdown-option"
              onClick={() =>
                void run(() =>
                  copyEvents(
                    [event],
                    new Date(event.start_at),
                    calendars,
                    true,
                  ),
                )
              }
            >
              Duplicate
            </button>
            {onCopy && (
              <button
                type="button"
                role="menuitem"
                className="dropdown-option"
                onClick={() => {
                  onClose()
                  onCopy(event)
                }}
              >
                Copy
                <kbd>⌘C</kbd>
              </button>
            )}
            <div className="event-menu-divider" role="separator" />
            <button
              type="button"
              role="menuitem"
              className="dropdown-option danger"
              disabled={!editable}
              onClick={() => {
                onClose()
                setConfirming(event)
              }}
            >
              {event.rrule ? 'Delete this occurrence' : 'Delete'}
              <kbd>⌫</kbd>
            </button>
          </Popover>
        </>
      )}
      <ConfirmDialog
        open={confirming !== null}
        message={`Delete ${confirming?.title || 'this event'}?`}
        detail={
          confirming?.rrule
            ? 'Only this occurrence is removed; the rest of the series stays.'
            : undefined
        }
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          const doomed = confirming
          setConfirming(null)
          if (doomed) void run(() => deleteEvents([doomed]))
        }}
      />
    </>
  )
}
