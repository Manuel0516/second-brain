import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createPageSaver, type PagePatch } from './pageSaver'
import type { Page } from './types'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const settle = () => vi.advanceTimersByTimeAsync(0)
const refused = (status: number) =>
  Object.assign(new Error('refused'), { status })

function deferredSend() {
  const calls: { input: PagePatch; done: () => void }[] = []
  const send = vi.fn(
    (id: string, input: PagePatch) =>
      new Promise<Page>((resolve) =>
        calls.push({ input, done: () => resolve({ id, ...input } as Page) }),
      ),
  )
  return { calls, send }
}

test('an icon picked right after typing a title saves both', async () => {
  const send = vi.fn(async () => ({ id: 'a' }) as Page)
  const saver = createPageSaver(send)
  saver.queue('a', { title: 'Hello' }, 400)
  saver.queue('a', { icon: '☕' })
  await settle()
  expect(send).toHaveBeenCalledExactlyOnceWith(
    'a',
    { title: 'Hello', icon: '☕' },
    false,
  )
  expect(saver.state('a')).toBe('saved')
})

test('requests for a page never overlap, and newer edits follow', async () => {
  const { calls, send } = deferredSend()
  const saver = createPageSaver(send)
  saver.queue('a', { title: 'one' })
  saver.queue('a', { title: 'two' })
  saver.queue('a', { title: 'three' })
  expect(calls.map((call) => call.input.title)).toEqual(['one'])
  expect(saver.unsaved('a')).toEqual({ title: 'three' })
  calls[0].done()
  await settle()
  expect(calls.map((call) => call.input.title)).toEqual(['one', 'three'])
  expect(saver.state('a')).toBe('saving')
  calls[1].done()
  await settle()
  expect(saver.state('a')).toBe('saved')
})

test('a failed save is kept, reported and retried with later edits', async () => {
  const send = vi
    .fn<(id: string, input: PagePatch) => Promise<Page>>()
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValue({ id: 'a' } as Page)
  const saver = createPageSaver(send)
  saver.queue('a', { title: 'kept' })
  await settle()
  expect(saver.state('a')).toBe('error')
  expect(saver.hasFailed()).toBe(true)
  await vi.advanceTimersByTimeAsync(2000)
  expect(send).toHaveBeenLastCalledWith('a', { title: 'kept' }, false)
  expect(saver.state('a')).toBe('saved')
})

test('a refused move is dropped without blocking the text beside it', async () => {
  const send = vi
    .fn<(id: string, input: PagePatch) => Promise<Page>>()
    .mockRejectedValueOnce(refused(422))
    .mockResolvedValue({ id: 'a' } as Page)
  const saver = createPageSaver(send)
  saver.queue('a', { title: 'text' }, 400)
  saver.queue('a', { parent_page_id: 'a' })
  await settle()
  expect(send).toHaveBeenLastCalledWith('a', { title: 'text' }, false)
  expect(saver.state('a')).toBe('saved')
})

test('a deleted page is not retried forever', async () => {
  const send = vi.fn(() => Promise.reject(refused(404)))
  const saver = createPageSaver(send)
  saver.queue('a', { title: 'gone' })
  await vi.advanceTimersByTimeAsync(60_000)
  expect(send).toHaveBeenCalledOnce()
  expect(saver.hasFailed()).toBe(false)
})
