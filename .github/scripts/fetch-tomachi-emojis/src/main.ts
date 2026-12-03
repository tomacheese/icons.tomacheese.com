import axios from 'axios'
import fs from 'node:fs'
import yargs from 'yargs'
import { hideBin } from 'yargs/helpers'
import { getEmojis, getHash, getStickers } from './lib'
import { DownloadedItem } from './models'
import { applyFetched, FetchedItem } from './apply'
import { assignPaths, getDownloadUrl } from './paths'

const config = {
  EMOJI: {
    METHOD: getEmojis,
  },
  STICKER: {
    METHOD: getStickers,
  },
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
  const { METHOD } = config[target]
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
    const emojiUrl = getDownloadUrl(item)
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
        hash: getHash(data.data),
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

  const token = process.env.DISCORD_TOKEN
  if (token === undefined || token === '') {
    console.error('DISCORD_TOKEN is not set')
    process.exitCode = 1
    return
  }

  if (!fs.existsSync(targetGuildsPath)) {
    console.error(`targetGuilds file does not exist: ${targetGuildsPath}`)
    process.exitCode = 1
    return
  }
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
