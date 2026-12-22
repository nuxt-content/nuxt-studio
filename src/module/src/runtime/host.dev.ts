import { useStudioHost as useStudioHostBase } from './host'
import type { StudioUser, DatabaseItem, Repository } from 'nuxt-studio/app'
import { getCollectionByFilePath, generateIdFromFsPath, generateFsPathFromId, getCollectionById } from './utils/collection'
import { applyCollectionSchema, sanitizeDocumentTree } from './utils/document'
import { useRuntimeConfig } from '#imports'
import { collections } from '#content/preview'
import { consola } from 'consola'
import { getCollectionSourceById } from './utils/source'
import { createWriteQueue } from './utils/write-queue'

const logger = consola.withTag('Nuxt Studio')
const devContentUrl = '/__nuxt_studio/dev/content/'
const devWriteTimeout = 10_000

export function useStudioHost(user: StudioUser, repository: Repository) {
  const host = useStudioHostBase(user, repository)

  if (!useRuntimeConfig().public.studio.dev) {
    return host
  }

  // enable dev mode
  host.meta.dev = true

  host.app.requestRerender = () => {
    // no operation let hmr do the job
  }

  const writes = createWriteQueue({
    delay: 100,
    onError: (fsPath, error) => logger.error(`Could not write ${fsPath} to disk`, error),
  })

  host.document.db.upsert = async (fsPath: string, upsertedDocument: DatabaseItem) => {
    const collectionInfo = getCollectionByFilePath(fsPath, collections)
    if (!collectionInfo) {
      throw new Error(`Collection not found for fsPath: ${fsPath}`)
    }

    writes.enqueue(fsPath, async () => {
      const id = generateIdFromFsPath(fsPath, collectionInfo)
      const document = applyCollectionSchema(id, collectionInfo, upsertedDocument)
      const sanitizedDocument = sanitizeDocumentTree(document, collectionInfo)

      const content = await host.document.generate.contentFromDocument(sanitizedDocument)

      await $fetch(devContentUrl + fsPath, {
        method: 'PUT',
        body: content,
        headers: { 'content-type': 'text/plain' },
        timeout: devWriteTimeout,
      })
    })
  }

  host.document.db.delete = async (fsPath: string) => {
    writes.enqueue(fsPath, () => $fetch(devContentUrl + fsPath, { method: 'DELETE', timeout: devWriteTimeout }))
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
