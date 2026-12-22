import { useStudioHost as useStudioHostBase } from './host'
import type { StudioUser, DatabaseItem, Repository } from 'nuxt-studio/app'
import { getCollectionByFilePath, generateIdFromFsPath, generateFsPathFromId, getCollectionById } from './utils/collection'
import { applyCollectionSchema, sanitizeDocumentTree } from './utils/document'
import { createStorage } from 'unstorage'
import httpDriver from 'unstorage/drivers/http'
import { useRuntimeConfig } from '#imports'
import { collections } from '#content/preview'
import { debounce } from 'perfect-debounce'
import { getCollectionSourceById } from './utils/source'

export function useStudioHost(user: StudioUser, repository: Repository) {
  const host = useStudioHostBase(user, repository)

  if (!useRuntimeConfig().public.studio.dev) {
    return host
  }

  // enable dev mode
  host.meta.dev = true

  const devStorage = createStorage({
    driver: httpDriver({ base: '/__nuxt_studio/dev/content' }),
  })

  host.app.requestRerender = () => {
    // no operation let hmr do the job
  }

  const browserDb = { get: host.document.db.get, upsert: host.document.db.upsert }

  host.document.db.upsert = debounce(async (fsPath: string, upsertedDocument: DatabaseItem) => {
    const collectionInfo = getCollectionByFilePath(fsPath, collections)
    if (!collectionInfo) {
      throw new Error(`Collection not found for fsPath: ${fsPath}`)
    }

    const id = generateIdFromFsPath(fsPath, collectionInfo)
    const contentOf = (item: DatabaseItem) => {
      const document = applyCollectionSchema(id, collectionInfo, item)
      return host.document.generate.contentFromDocument(sanitizeDocumentTree(document, collectionInfo))
    }

    const storedDocument = await browserDb.get(fsPath)
    await browserDb.upsert(fsPath, upsertedDocument)

    const content = await contentOf(upsertedDocument)
    if (storedDocument && content === await contentOf(storedDocument)) {
      return
    }

    await $fetch('/__nuxt_studio/dev/content/' + fsPath, {
      method: 'PUT',
      body: content,
      headers: { 'content-type': 'text/plain' },
      timeout: 100,
    }).catch(() => { /* do nothing, expected error if request timeout, API errors can be detected in server logs */ })
  }, 100)

  host.document.db.delete = async (fsPath: string) => {
    await devStorage.removeItem(fsPath)
  }

  host.on.documentUpdate = (fn: (id: string, type: 'remove' | 'update') => void) => {
    // @ts-expect-error import.meta.hot is not defined in types
    import.meta.hot.on('nuxt-content:update', (data: { key: string, queries: string[] }) => {
      const collection = getCollectionById(data.key, collections)
      const source = getCollectionSourceById(data.key, collection.source)
      const fsPath = generateFsPathFromId(data.key, source!)

      const isRemoved = data.queries.length === 0 // In case of update there is one remove and one insert query
      fn(fsPath, isRemoved ? 'remove' : 'update')
    })
  }

  host.on.mediaUpdate = (fn: (id: string, type: 'remove' | 'update') => void) => {
    // @ts-expect-error import.meta.hot is not defined in types
    import.meta.hot.on('nuxt-studio:media:update', (data: { type: string, id: string }) => {
      fn(data.id, data.type as 'remove' | 'update')
    })
  }

  return host
}
