import { DatabaseSync } from 'node:sqlite'
import { describe, it, expect, vi } from 'vitest'
import type { CollectionInfo } from '@nuxt/content'
import { useStudioHost } from '../../src/runtime/host'
import type { DatabaseItem, Repository, StudioUser } from 'nuxt-studio/app'

const { collection } = vi.hoisted(() => ({
  collection: {
    name: 'docs',
    tableName: '_content_docs',
    type: 'data',
    source: [{ _resolved: true, include: '**', prefix: '/', cwd: '' }],
    fields: { id: 'string', title: 'string', extension: 'string', meta: 'json', stem: 'string' },
    schema: {
      definitions: {
        docs: {
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            extension: { type: 'string' },
            meta: { type: 'object' },
            stem: { type: 'string' },
          },
        },
      },
    },
  },
}))

vi.mock('#imports', () => ({
  useRuntimeConfig: () => ({ public: { studio: { ai: { context: {} } } } }),
  queryCollection: () => {},
  queryCollectionItemSurroundings: () => {},
  queryCollectionNavigation: () => {},
  queryCollectionSearchSections: () => {},
}))
vi.mock('#content/preview', () => ({ collections: { docs: collection as unknown as CollectionInfo } }))
vi.mock('../../src/runtime/utils/sidebar', () => ({ getHostStyles: () => ({}), getSidebarWidth: () => 0, adjustFixedElements: () => {} }))
vi.mock('#build/studio-assets', () => ({ publicAssetsStorage: {}, externalAssetsStorage: {} }))
vi.mock('../../src/runtime/composables/useMeta', () => ({ useHostMeta: () => ({ components: {}, fetch: async () => {} }) }))

/**
 * Studio host backed by a real SQLite database, shaped like the preview database of @nuxt/content
 */
async function setup() {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE _content_docs (id TEXT PRIMARY KEY, "title" VARCHAR, "extension" VARCHAR, "meta" TEXT, "stem" VARCHAR, "__hash__" TEXT UNIQUE)')

  vi.stubGlobal('document', { documentElement: { classList: { contains: () => false } }, body: { setAttribute: () => {}, hasAttribute: () => false, addEventListener: () => {} }, querySelector: () => ({}) })
  vi.stubGlobal('window', {
    useNuxtApp: () => ({ $content: { loadLocalDatabase: () => () => ({ exec: async (sql: string) => db.exec(sql) }) } }),
  })

  const host = useStudioHost({} as StudioUser, {} as Repository)
  await new Promise<void>(resolve => host.on.mounted(resolve))

  const upsert = (title: string) => host.document.db.upsert('page.json', { title, extension: 'json', meta: {} } as unknown as DatabaseItem)
  const titles = () => db.prepare('SELECT title FROM _content_docs').all().map(row => row.title)

  return { db, upsert, titles }
}

describe('preview database upsert', () => {
  it('replaces the previous row', async () => {
    const { upsert, titles } = await setup()

    await upsert('First')
    await upsert('Second')

    expect(titles()).toEqual(['Second'])
  })

  it('keeps the previous row when the write is rejected', async () => {
    const { db, upsert, titles } = await setup()

    await upsert('First')
    db.exec('CREATE TRIGGER fail_preview BEFORE INSERT ON _content_docs BEGIN SELECT RAISE(ABORT, \'simulated preview write failure\'); END')

    await expect(upsert('Second')).rejects.toThrow('simulated preview write failure')
    expect(titles()).toEqual(['First'])
  })
})
