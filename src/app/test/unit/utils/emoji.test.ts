import { test, describe, expect } from 'vitest'
import type { Root } from 'mdast'
import { toString } from 'mdast-util-to-string'
import { getEmojiUnicode, remarkEmojiPlugin } from '../../../src/utils/emoji'

function paragraph(text: string): Root {
  return { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', value: text }] }] }
}

describe('getEmojiUnicode', () => {
  test('returns undefined for an unknown shortcode', () => {
    expect(getEmojiUnicode('26')).toBeUndefined()
  })

  test('returns the unicode character for a known shortcode', () => {
    expect(getEmojiUnicode('smile')).toBe('😄')
  })

  test('returns the unicode character for a known emoji name', () => {
    expect(getEmojiUnicode('grinning')).toBe('😀')
  })
})

describe('remarkEmojiPlugin', () => {
  test('leaves time-like text untouched', () => {
    const tree = paragraph('08:26:52')
    remarkEmojiPlugin()(tree)
    expect(toString(tree)).toBe('08:26:52')
  })

  test('replaces a known emoji shortcode', () => {
    const tree = paragraph('hi :smile:')
    remarkEmojiPlugin()(tree)
    expect(toString(tree)).toBe('hi 😄')
  })
})
