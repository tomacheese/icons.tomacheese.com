import fs from 'node:fs'
import { DownloadedItem, EmojiWithGuild, StickerWithGuild } from './models'
import { assignPaths } from './paths'

export interface FetchedItem {
  item: EmojiWithGuild | StickerWithGuild
  data: ArrayBuffer
  hash: string
}

/**
 * Writes the fetched images to their assigned paths and removes files that no
 * record references any more.
 *
 * Images are written before anything is deleted, so an interruption never
 * leaves a record without its image. The caller persists the returned records.
 * @param fetched - Every current item with its downloaded image
 * @param existingRecords - Records saved by the previous crawl
 * @param output - Output directory passed to `assignPaths`
 * @returns The new records, in `fetched` order
 */
export function applyFetched(
  fetched: FetchedItem[],
  existingRecords: DownloadedItem[],
  output: string
): DownloadedItem[] {
  const paths = assignPaths(
    fetched.map((f) => f.item),
    output
  )
  const storedPathUses = new Map<string, number>()
  for (const record of existingRecords) {
    storedPathUses.set(record.path, (storedPathUses.get(record.path) ?? 0) + 1)
  }

  const records: DownloadedItem[] = []
  for (const { item, data, hash } of fetched) {
    const path = paths.get(item.id)
    if (path === undefined) {
      throw new Error(`No path assigned to item id "${item.id}"`)
    }
    const existing = existingRecords.find((e) => e.id === item.id)

    if (existing === undefined) {
      console.log(`download ${item.name}`)
      fs.writeFileSync(path, Buffer.from(data))
    } else {
      const pathChanged = existing.path !== path
      if (pathChanged) {
        console.log(`move ${item.name}: ${existing.path} -> ${path}`)
      }
      // A path shared by several records may hold another item's image
      const needsWrite =
        pathChanged ||
        existing.hash !== hash ||
        !fs.existsSync(path) ||
        (storedPathUses.get(existing.path) ?? 0) > 1
      if (needsWrite) {
        if (!pathChanged) {
          console.log(`update ${item.name}`)
        }
        fs.writeFileSync(path, Buffer.from(data))
      }
    }
    records.push({
      id: item.id,
      name: item.name,
      path,
      hash,
      server: existing?.server ?? item.server,
    })
  }

  const keptPaths = new Set(paths.values())
  for (const record of existingRecords) {
    if (keptPaths.has(record.path) || !fs.existsSync(record.path)) {
      continue
    }
    console.log(`delete ${record.name}: ${record.path}`)
    fs.unlinkSync(record.path)
  }
  return records
}
