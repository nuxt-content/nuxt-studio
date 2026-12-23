import type { CollectionInfo, Draft07, ResolvedCollectionSource, Draft07DefinitionProperty } from '@nuxt/content'
import { hash } from 'ohash'
import { minimatch } from 'minimatch'
import { join } from 'pathe'
import { withoutLeadingSlash, withoutTrailingSlash } from 'ufo'
import { parseSourceBase } from './source'

/**
 * Generation methods
 */
export function generateIdFromFsPath(path: string, collectionInfo: CollectionInfo) {
  const { fixed } = parseSourceBase(collectionInfo.source[0]!)

  const pathWithoutFixed = path.substring(fixed.length)

  return join(collectionInfo.name, collectionInfo.source[0]?.prefix || '', pathWithoutFixed)
}

export function generateFsPathFromId(id: string, source: ResolvedCollectionSource) {
  const [_, ...rest] = id.split(/[/:]/)
  let path = rest.join('/')

  const { fixed } = parseSourceBase(source)
  const normalizedFixed = withoutTrailingSlash(fixed)

  // If source has a prefix and the path starts with the prefix, remove the prefix
  const prefix = withoutTrailingSlash(withoutLeadingSlash(source.prefix || ''))
  if (prefix && prefix !== '/' && path.startsWith(prefix + '/')) {
    path = path.substring(prefix.length + 1)
  }

  // If path already starts with the fixed part, return as is
  if (normalizedFixed && path.startsWith(normalizedFixed)) {
    return path
  }

  // Otherwise, join fixed part with path
  return join(fixed, path)
}

/**
 * Utils methods
 */

export function getOrderedSchemaKeys(schema: Draft07) {
  const shape = Object.values(schema.definitions)[0]?.properties || {}
  const keys = new Set([
    shape.id ? 'id' : undefined,
    shape.title ? 'title' : undefined,
    ...Object.keys(shape).sort(),
  ].filter(Boolean))

  return Array.from(keys) as string[]
}

export function getCollectionByFilePath(path: string, collections: Record<string, CollectionInfo>): CollectionInfo | undefined {
  let matchedSource: ResolvedCollectionSource | undefined
  const sortedCollections = Object.values(collections).sort((a, b) => {
    return (b.source[0]?.prefix?.length || 0) - (a.source[0]?.prefix?.length || 0)
  })
  const collection = sortedCollections.find((collection) => {
    if (!collection.source || collection.source.length === 0) {
      return
    }

    const paths = path === '/' ? ['index.yml', 'index.yaml', 'index.md', 'index.json'] : [path]
    return paths.some((p) => {
      matchedSource = collection.source.find((source) => {
        const include = minimatch(p, source.include, { dot: true })
        const exclude = source.exclude?.some(exclude => minimatch(p, exclude))

        return include && !exclude
      })

      return matchedSource
    })
  })

  return collection
}

export function getCollectionById(id: string, collections: Record<string, CollectionInfo>): CollectionInfo {
  const collectionName = id.split(/[/:]/)[0]!

  const collection = collections[collectionName as keyof typeof collections]
  if (!collection) {
    throw new Error(`Collection ${collectionName} not found`)
  }

  return collection
}

/**
 * SQL query generation methods
 */
function computeValuesBasedOnCollectionSchema(collection: CollectionInfo, data: Record<string, unknown>) {
  const fields: string[] = []
  const values: Array<string | number | boolean> = []
  const properties = (collection.schema.definitions![collection.name] as Draft07DefinitionProperty).properties
  const sortedKeys = getOrderedSchemaKeys(collection.schema)

  sortedKeys.forEach((key) => {
    const value = properties![key]
    const type = collection.fields[key]
    const defaultValue = value?.default !== undefined ? value.default : 'NULL'
    const valueToInsert = typeof data[key] !== 'undefined' ? data[key] : defaultValue

    fields.push(key)

    if (valueToInsert === null || valueToInsert === 'NULL' || valueToInsert === '') {
      values.push('NULL')
    }
    else if (type === 'json') {
      values.push(`'${JSON.stringify(valueToInsert).replace(/'/g, '\'\'')}'`)
    }
    else if (type === 'string' || ['string', 'enum'].includes(value!.type!)) {
      values.push(`'${String(valueToInsert).replace(/'/g, '\'\'')}'`)
    }
    else if (type === 'boolean') {
      values.push(!!valueToInsert)
    }
    else {
      values.push(valueToInsert as string | number | boolean)
    }
  })

  // add the hash in local dev database
  values.push(`'${hash(values)}'`)

  return values
}

export function generateRecordInsert(collection: CollectionInfo, data: Record<string, unknown>) {
  const values = computeValuesBasedOnCollectionSchema(collection, data)

  let index = 0

  return `INSERT INTO ${collection.tableName} VALUES (${'?, '.repeat(values.length).slice(0, -2)})`
    .replace(/\?/g, () => values[index++] as string)
}

/**
 * Insert or update in a single statement, so that a rejected write keeps the previous row
 */
export function generateRecordUpsert(collection: CollectionInfo, data: Record<string, unknown>) {
  const columns = [...getOrderedSchemaKeys(collection.schema), '__hash__']
  const updates = columns.filter(column => column !== 'id').map(column => `"${column}" = excluded."${column}"`)

  return `${generateRecordInsert(collection, data)} ON CONFLICT(id) DO UPDATE SET ${updates.join(', ')}`
}

export function generateRecordDeletion(collection: CollectionInfo, id: string) {
  return `DELETE FROM ${collection.tableName} WHERE id = '${id}';`
}
