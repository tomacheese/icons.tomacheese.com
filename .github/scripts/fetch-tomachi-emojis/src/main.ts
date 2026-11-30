import axios from 'axios'
import fs from 'node:fs'
import yargs from 'yargs'
import { hideBin } from 'yargs/helpers'
import { getEmojis, getStickers } from './lib'
import { DownloadedItem, EmojiWithGuild, StickerWithGuild } from './models'
import { applyFetched, FetchedItem } from './apply'
import { assignPaths } from './paths'
import crypto from 'node:crypto'
import sharp from 'sharp'

const config = {
  EMOJI: {
    URL: 'https://cdn.discordapp.com/emojis/{id}.{format}',
    METHOD: getEmojis,
  },
  STICKER: {
    URL: 'https://cdn.discordapp.com/stickers/{id}.{format}',
    METHOD: getStickers,
  },
}

function getUrlExtension(emoji: EmojiWithGuild | StickerWithGuild) {
  if ('animated' in emoji && emoji.animated) {
    return 'gif'
  }
  // https://discord.com/developers/docs/resources/sticker#sticker-object-sticker-format-types
  if ('format_type' in emoji && emoji.format_type === 2) {
    return 'png'
  }
  return 'format_type' in emoji && emoji.format_type === 3 ? 'lottie' : 'png'
}

function getHash(data: ArrayBuffer): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    sharp(data)
      .raw()
      .toBuffer((error, data) => {
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
        if (error) {
          reject(error)
          return
        }
        hash.update(data)
        resolve(hash.digest('hex'))
      })
  })
}

async function crawl(
  target: 'EMOJI' | 'STICKER',
  guildIds: Record<string, string>,
  token: string,
  output: string,
  filePath: string
) {
  console.log(`crawl(${target})`)
  console.time(`crawl(${target})`)
  const { URL, METHOD } = config[target]
  const items = await Promise.all(
    Object.entries(guildIds).map((v) => {
      const guildName = v[1]
      const guildId = v[0]
      return METHOD(token, guildId, guildName)
    })
  )
  const downloadedItems: DownloadedItem[] = []
  if (fs.existsSync(filePath)) {
    downloadedItems.push(
      ...(JSON.parse(fs.readFileSync(filePath, 'utf8')) as DownloadedItem[])
    )
  }

  if (!fs.existsSync(output)) {
    fs.mkdirSync(output, { recursive: true })
  }

  const fetched: FetchedItem[] = []
  let failureCount = 0
  for (const item of items.flat()) {
    const emojiUrl = URL.replace('{id}', () => item.id).replace(
      '{format}',
      () => getUrlExtension(item)
    )
    try {
      const data = await axios.get<ArrayBuffer>(emojiUrl, {
        responseType: 'arraybuffer',
        validateStatus: () => true,
      })
      if (data.status !== 200) {
        throw new Error(`unexpected status ${data.status}`)
      }
      fetched.push({
        item,
        data: data.data,
        hash: await getHash(data.data),
      })
    } catch (error) {
      console.warn(`failed to download ${emojiUrl}`)
      console.warn(item)
      console.warn(error instanceof Error ? error.message : error)
      failureCount++
    }
  }

  if (failureCount > 0) {
    console.warn(
      `${failureCount} item(s) failed to download; no changes were applied to ${target}`
    )
    process.exitCode = 1
    console.timeEnd(`crawl(${target})`)
    return
  }

  try {
    assignPaths(
      fetched.map((f) => f.item),
      output
    )
  } catch (error) {
    console.warn(error instanceof Error ? error.message : error)
    console.warn(`path assignment failed; no changes were applied to ${target}`)
    process.exitCode = 1
    console.timeEnd(`crawl(${target})`)
    return
  }

  // Reached only when every fetch succeeded, so a missing id means removed on Discord
  const newDownloadedItems = applyFetched(fetched, downloadedItems, output)

  fs.writeFileSync(filePath, JSON.stringify(newDownloadedItems, null, 2))

  const missingPaths = newDownloadedItems
    .filter((e) => !fs.existsSync(e.path))
    .map((e) => e.path)
  if (missingPaths.length > 0) {
    console.warn(
      `${missingPaths.length} record(s) in ${filePath} have no asset file: ${missingPaths.join(', ')}`
    )
    process.exitCode = 1
  }
  console.timeEnd(`crawl(${target})`)
}

interface MainOptions {
  output: {
    emojis: string
    stickers: string
  }
  targetGuildsPath: string
  emojisPath: string
  stickersPath: string
}

async function main(options: MainOptions) {
  const { output, targetGuildsPath, emojisPath, stickersPath } = options

  if (process.env.DISCORD_TOKEN === undefined) {
    console.warn('DISCORD_TOKEN is not set')
    return
  }

  if (!fs.existsSync(targetGuildsPath)) {
    console.warn('targetGuilds.json does not exist')
    return
  }
  const token: string = process.env.DISCORD_TOKEN
  const guildIds: Record<string, string> = JSON.parse(
    fs.readFileSync(targetGuildsPath, 'utf8')
  )

  await Promise.all([
    crawl('EMOJI', guildIds, token, output.emojis, emojisPath),
    crawl('STICKER', guildIds, token, output.stickers, stickersPath),
  ])
}

;(async () => {
  const args = yargs(hideBin(process.argv))
    .option('output-emojis', {
      description: 'Output emojis path',
      demandOption: true,
      type: 'string',
    })
    .option('output-stickers', {
      description: 'Output stickers path',
      demandOption: true,
      type: 'string',
    })
    .option('target-guilds', {
      description: 'Target guilds file path',
      demandOption: true,
      type: 'string',
    })
    .option('emojis', {
      description: 'Emojis file path',
      demandOption: true,
      type: 'string',
    })
    .option('stickers', {
      description: 'Stickers file path',
      demandOption: true,
      type: 'string',
    })
    .help()
    .parseSync()
  await main({
    output: {
      emojis: args['output-emojis'],
      stickers: args['output-stickers'],
    },
    targetGuildsPath: args['target-guilds'],
    emojisPath: args.emojis,
    stickersPath: args.stickers,
  })
})()
