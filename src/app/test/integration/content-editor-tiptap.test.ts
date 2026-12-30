import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, createRenderer, h, ref, ssrContextKey } from 'vue'
import type { Component, VNode } from 'vue'
import type { JSONContent } from '@tiptap/vue-3'
import ContentEditorTipTap from '../../src/components/content/editor/ContentEditorTipTap.vue'
import { useDraftDocuments } from '../../src/composables/useDraftDocuments'
import { DraftStatus, type DatabaseItem, type DatabasePageItem, type DraftItem } from '../../src/types'
import { documentStorage, nullStorageDriver } from '../../src/utils/storage'
import { createMockGit } from '../mocks/git'
import { createMockHost } from '../mocks/host'
import { generateUniqueDocumentFsPath } from '../utils'

const mockHost = createMockHost()
Object.assign(mockHost.meta, { editor: { components: { hasNuxtUI: ref(true) } } })

vi.mock('../../src/composables/useStudio', () => ({ useStudio: () => ({ host: mockHost }) }))
vi.mock('../../src/composables/useTiptapEditor', () => ({ useTiptapEditor: () => ({}) }))
vi.mock('../../src/composables/useTiptapEditorAI', () => ({ useTiptapEditorAI: () => ({}) }))

// The tests run without a DOM: mount the component with a renderer that draws nothing.
// `ssrContextKey` is provided because Vitest compiles components for SSR in its node environment.
const { createApp, render } = createRenderer<object, object>({
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  insert: () => {},
  remove: () => {},
  patchProp: () => {},
  setText: () => {},
  setElementText: () => {},
  parentNode: () => null,
  nextSibling: () => null,
})

const paragraph = (text: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const doc = (...content: JSONContent[]): JSONContent => ({
  type: 'doc',
  content: [{ type: 'frontmatter', attrs: { frontmatter: {} } }, ...content],
})

describe('ContentEditorTipTap', () => {
  const draft = useDraftDocuments(mockHost, createMockGit())
  let fsPath: string
  let editor: VNode

  // What UEditor receives and emits through its v-model
  const editorJSON = () => editor.component!.setupState.tiptapJSON as JSONContent
  const emit = (json: JSONContent) => {
    editor.component!.setupState.tiptapJSON = json
  }
  const status = () => draft.current.value!.status
  // Let the pending conversion and the draft update finish
  const settle = () => new Promise(resolve => setTimeout(resolve, 20))

  beforeEach(async () => {
    documentStorage.mount('/', nullStorageDriver)
    fsPath = generateUniqueDocumentFsPath('document')
    await draft.selectByFsPath(fsPath)

    const document = computed({
      get: () => draft.current.value!.modified as DatabasePageItem,
      set: value => draft.update(draft.current.value!.fsPath, value as DatabaseItem),
    })
    const Editor = { ...ContentEditorTipTap, render: () => null } as Component
    createApp(() => editor = h(Editor, {
      'draftItem': draft.current.value as DraftItem,
      'modelValue': document.value,
      'onUpdate:modelValue': (value: DatabasePageItem) => document.value = value,
    })).provide(ssrContextKey, {}).mount({})
    await settle()
  })

  // UEditorSuggestionMenu removes the typed query and inserts the block in two transactions.
  // The node view of the picker is rendered twice (mounted, then selected) before the second
  // transaction is emitted, and Vue's `render()` flushes the pending watchers on the second render.
  async function pickImageFromSuggestionMenu() {
    emit(doc(paragraph('Test content'), paragraph('/image')))
    await settle()
    expect(status()).toBe(DraftStatus.Updated)

    const container = {}
    emit(doc(paragraph('Test content'), { type: 'paragraph' }))
    render(h('div'), container)
    render(h('div'), container)
    emit(doc(paragraph('Test content'), { type: 'image-picker' }))
    await settle()
  }

  it('keeps a block picked from the suggestion menu on a page without changes', async () => {
    expect(status()).toBe(DraftStatus.Pristine)

    await pickImageFromSuggestionMenu()

    expect(status()).toBe(DraftStatus.Pristine)
    expect(editorJSON()).toEqual(doc(paragraph('Test content'), { type: 'image-picker' }))
  })

  it('reloads the document on revert', async () => {
    emit(doc(paragraph('Edited')))
    await settle()
    expect(status()).toBe(DraftStatus.Updated)

    await draft.revert(fsPath)
    await settle()

    expect(status()).toBe(DraftStatus.Pristine)
    expect(editorJSON()).toEqual(doc(paragraph('Test content')))
  })

  it('reloads the document when the draft is replaced from outside', async () => {
    emit(doc(paragraph('Edited')))
    await settle()

    const item = draft.current.value!
    item.modified = {
      ...item.original,
      body: { nodes: [['p', {}, 'Changed on disk']], frontmatter: {}, meta: {} },
    } as DatabasePageItem
    item.version = 1
    await settle()

    expect(editorJSON()).toEqual(doc(paragraph('Changed on disk')))
  })

  it('loads the document of another page, and the edited one when coming back', async () => {
    emit(doc(paragraph('Edited')))
    await settle()

    await draft.selectByFsPath(generateUniqueDocumentFsPath('other'))
    await settle()
    expect(editorJSON()).toEqual(doc(paragraph('Test content')))

    await draft.selectByFsPath(fsPath)
    await settle()
    expect(editorJSON()).toEqual(doc(paragraph('Edited')))
  })
})
