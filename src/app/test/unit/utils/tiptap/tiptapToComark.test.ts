import { test, describe, expect } from 'vitest'
import { tiptapNodeToComark } from '../../../../src/utils/tiptap/tiptapToComark'

describe('emoji nodes', () => {
  test('converts a known emoji name to its unicode character', () => {
    expect(tiptapNodeToComark({ type: 'emoji', attrs: { name: 'smile' } })).toBe('😄')
  })

  test('keeps an unknown emoji name as a shortcode', () => {
    expect(tiptapNodeToComark({ type: 'emoji', attrs: { name: 'trollface' } })).toBe(':trollface:')
  })

  test('returns an empty text node for an emoji without a name', () => {
    expect(tiptapNodeToComark({ type: 'emoji', attrs: {} })).toBe('')
  })
})
