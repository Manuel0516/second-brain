import { expect, test } from 'vitest'
import { noteLinks } from './noteLinks'

test('converts named and bare links without losing marks or punctuation', () => {
  const result = noteLinks({
    type: 'paragraph',
    content: [
      {
        type: 'text',
        marks: [{ type: 'bold' }],
        text: 'See [NAS](https://example.org/a(b)?id=1&v=2) or https://example.org.',
      },
    ],
  })
  expect(result.content?.map((n) => n.text)).toEqual([
    'See ',
    'NAS',
    ' or ',
    'https://example.org',
    '.',
  ])
  expect(result.content?.[1]?.marks?.[1]?.attrs?.href).toBe(
    'https://example.org/a(b)?id=1&v=2',
  )
  expect(result.content?.[1]?.marks?.[0]?.type).toBe('bold')
  expect(noteLinks(result)).toEqual(result)
})

test('preserves code, images, existing links and unsupported schemes', () => {
  const text = { type: 'text', text: '[NAS](https://example.org)' }
  const doc = {
    type: 'doc',
    content: [
      { type: 'codeBlock', content: [text] },
      {
        type: 'paragraph',
        content: [
          { ...text, marks: [{ type: 'code' }] },
          { ...text, marks: [{ type: 'link' }] },
          {
            type: 'text',
            text: '![img](https://example.org) [x](javascript:alert(1))',
          },
        ],
      },
    ],
  }
  expect(noteLinks(doc)).toEqual(doc)
})
