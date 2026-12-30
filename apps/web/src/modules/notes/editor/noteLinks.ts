import type { JSONContent } from '@tiptap/react'

// Convert only plain inline text. Leave code, images and existing links intact.
function splitLinks(node: JSONContent): JSONContent[] {
  const { text, marks = [] } = node
  if (
    !text ||
    node.type !== 'text' ||
    marks.some((m) => m.type === 'code' || m.type === 'link')
  ) {
    return [node]
  }
  const parts: JSONContent[] = []
  let start = 0
  const pattern =
    /(?<!!)\[([^[\]\n]+)\]\((https?:\/\/(?:[^\s()<>]|\([^()\s]*\))+)\)|\bhttps?:\/\/[^\s<>]+/gi
  for (const match of text.matchAll(pattern)) {
    const raw = match[0]
    const href = match[2] ?? raw.replace(/[.,!?;:]+$/, '')
    if (!match[2] && text.slice(0, match.index).endsWith('](')) continue
    if (!URL.canParse(href)) continue
    if (match.index > start)
      parts.push({ ...node, text: text.slice(start, match.index) })
    parts.push({
      ...node,
      text: match[1] ?? href,
      marks: [
        ...marks,
        {
          type: 'link',
          attrs: { href, target: '_blank', rel: 'noopener noreferrer' },
        },
      ],
    })
    start = match.index + (match[2] ? raw.length : href.length)
  }
  if (!start) return [node]
  if (start < text.length) parts.push({ ...node, text: text.slice(start) })
  return parts
}

export function noteLinks(node: JSONContent): JSONContent {
  if (!node.content || node.type === 'codeBlock') return node
  return {
    ...node,
    content: node.content.flatMap((child) =>
      child.type === 'text' ? splitLinks(child) : [noteLinks(child)],
    ),
  }
}
