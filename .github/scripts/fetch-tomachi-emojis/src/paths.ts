import { EmojiWithGuild, StickerWithGuild } from './models'

export function getFileExtension(emoji: EmojiWithGuild | StickerWithGuild) {
  if ('animated' in emoji && emoji.animated) {
    return 'gif'
  }
  // https://discord.com/developers/docs/resources/sticker#sticker-object-sticker-format-types
  if ('format_type' in emoji && emoji.format_type === 2) {
    return 'apng'
  }
  if ('format_type' in emoji && emoji.format_type === 3) {
    return 'lottie'
  }
  return 'format_type' in emoji && emoji.format_type === 4 ? 'gif' : 'png'
}

/**
 * Returns the Discord URL to download the item's image from.
 *
 * GIF stickers are not served by the CDN host, and Lottie stickers use the
 * `json` extension rather than the saved `lottie` one.
 */
export function getDownloadUrl(emoji: EmojiWithGuild | StickerWithGuild) {
  if (!('format_type' in emoji)) {
    return `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? 'gif' : 'png'}`
  }
  switch (emoji.format_type) {
    case 3: {
      return `https://cdn.discordapp.com/stickers/${emoji.id}.json`
    }
    case 4: {
      return `https://media.discordapp.net/stickers/${emoji.id}.gif`
    }
    default: {
      return `https://cdn.discordapp.com/stickers/${emoji.id}.png`
    }
  }
}

export function sanitizeName(name: string) {
  // Replace characters that are invalid in file names
  const invalidChars = ['\\', '/', ':', '*', '?', '"', '<', '>', '|']
  for (const c of invalidChars) {
    name = name.replaceAll(c, '_')
  }
  return name
}

/**
 * Assigns each item a distinct save path.
 *
 * The oldest item (lowest ID) of a name keeps the plain `<name>.<ext>` path so
 * existing public URLs stay valid; later items get `<name>-<id>.<ext>`.
 * Collisions are detected case-insensitively and after sanitization.
 * @param items - Every current item of one crawl target
 * @param output - Output directory; a single trailing slash is ignored
 * @returns Map from item ID to save path, independent of input order
 * @throws If an ID is not a decimal number, an ID repeats, or a path still collides after the ID suffix
 */
export function assignPaths(
  items: (EmojiWithGuild | StickerWithGuild)[],
  output: string
): Map<string, string> {
  const dir = output.endsWith('/') ? output.slice(0, -1) : output
  for (const item of items) {
    if (!/^\d+$/.test(item.id)) {
      throw new Error(`Item id "${item.id}" is not a decimal number`)
    }
  }
  const sorted = items
    .map((item) => ({ item, numericId: BigInt(item.id) }))
    .toSorted((a, b) => Number(a.numericId - b.numericId))

  const paths = new Map<string, string>()
  const claimed = new Map<string, string>()
  for (const { item } of sorted) {
    const base = `${dir}/${sanitizeName(item.name)}`
    const extension = getFileExtension(item)
    let path = `${base}.${extension}`
    if (claimed.has(path.toLowerCase())) {
      path = `${base}-${item.id}.${extension}`
    }
    if (paths.has(item.id)) {
      throw new Error(`Duplicate item id "${item.id}" while assigning ${path}`)
    }
    const owner = claimed.get(path.toLowerCase())
    if (owner !== undefined) {
      throw new Error(
        `Path collision between item ids "${owner}" and "${item.id}": ${path}`
      )
    }
    claimed.set(path.toLowerCase(), item.id)
    paths.set(item.id, path)
  }
  return paths
}
