import type { CollectionInfo, CollectionItemBase } from '@nuxt/content'
import type { DatabaseItem, DatabasePageItem } from 'nuxt-studio/app'
import { getOrderedSchemaKeys } from '../collection'
import { omit, pick } from '../object'
import { addPageTypeFields } from './utils'

export const reservedKeys = ['id', 'fsPath', 'stem', 'extension', '__hash__', 'path', 'body', 'meta', 'rawbody']

export function applyCollectionSchema(id: string, collectionInfo: CollectionInfo, document: CollectionItemBase) {
  let parsedContent = { ...document, id }
  if (collectionInfo.type === 'page') {
    parsedContent = addPageTypeFields(parsedContent)
  }

  const result = { id } as DatabaseItem
  const meta = parsedContent.meta

  const collectionKeys = getOrderedSchemaKeys(collectionInfo.schema)
  for (const key of Object.keys(parsedContent)) {
    if (collectionKeys.includes(key)) {
      result[key] = parsedContent[key as keyof typeof parsedContent]
    }
    else {
      meta[key] = parsedContent[key as keyof typeof parsedContent]
    }
  }

  // Clean fsPath from meta to avoid storing it in the database
  if (meta.fsPath) {
    Reflect.deleteProperty(meta, 'fsPath')
  }

  result.meta = meta

  // Storing `content` into `rawbody` field
  // TODO: handle rawbody
  // if (collectionKeys.includes('rawbody')) {
  //   result.rawbody = result.rawbody ?? file.body
  // }

  if (collectionKeys.includes('seo')) {
    // DO NOT mutate the input's seo object
    const seo = { ...((result.seo as DatabasePageItem['seo']) || {}) }
    seo.title = seo.title || result.title as string
    seo.description = seo.description || result.description as string
    result.seo = seo
  }

  return result
}

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T/

/**
 * Frontmatter as @nuxt/content hands it back once deployed, so a file Studio writes
 * is identical to the one it generates from the deployed page: `title` first, the
 * other schema fields alphabetically with their defaults filled in and `date` fields
 * cut to the day, then the fields outside the schema.
 */
export function frontmatterLikeStored(frontmatter: Record<string, unknown>, collectionInfo: CollectionInfo): Record<string, unknown> {
  const definition = Object.values(collectionInfo.schema?.definitions || {})[0] as { properties?: Record<string, { default?: unknown, format?: string }> } | undefined
  const shape = definition?.properties || {}

  const stored: Record<string, unknown> = {}
  for (const key of getOrderedSchemaKeys(collectionInfo.schema)) {
    if (reservedKeys.includes(key)) continue
    let value = frontmatter[key] !== undefined ? frontmatter[key] : shape[key]?.default
    if (value === undefined) continue
    if (shape[key]?.format === 'date' && typeof value === 'string' && TIMESTAMP.test(value) && !Number.isNaN(Date.parse(value))) {
      value = new Date(value).toISOString().split('T')[0]
    }
    stored[key] = value
  }

  const meta = Object.fromEntries(Object.entries(frontmatter).filter(([key]) => !(key in shape)))

  return cleanDataKeys({ ...stored, meta } as unknown as DatabaseItem) as Record<string, unknown>
}

export function pickReservedKeysFromDocument(document: DatabaseItem): DatabaseItem {
  return pick(document, reservedKeys) as DatabaseItem
}

export function cleanDataKeys(document: DatabaseItem): DatabaseItem {
  const result = omit(document, reservedKeys)
  // Default value of navigation is true, so we can safely remove it.
  // D1 may store booleans as strings, so handle both 'true' and true.
  if (result.navigation === true || result.navigation === 'true') {
    Reflect.deleteProperty(result, 'navigation')
  }

  if (document.seo) {
    const seo = { ...(document.seo as Record<string, unknown>) }
    if (!seo.title || seo.title === document.title) {
      Reflect.deleteProperty(seo, 'title')
    }
    if (!seo.description || seo.description === document.description) {
      Reflect.deleteProperty(seo, 'description')
    }
    if (Object.keys(seo).length === 0) {
      Reflect.deleteProperty(result, 'seo')
    }
    else {
      result.seo = seo
    }
  }

  if (!document.title) {
    Reflect.deleteProperty(result, 'title')
  }

  if (!document.description) {
    Reflect.deleteProperty(result, 'description')
  }

  // expand meta to the root
  for (const key in (document.meta || {})) {
    if (!reservedKeys.includes(key)) {
      result[key] = (document.meta as Record<string, unknown>)[key]
    }
  }

  for (const key in (result || {})) {
    if (result[key] === null) {
      Reflect.deleteProperty(result, key)
    }

    if (Array.isArray(result[key]) && (result[key] as unknown[]).length === 0) {
      Reflect.deleteProperty(result, key)
    }
  }

  return result as DatabaseItem
}
