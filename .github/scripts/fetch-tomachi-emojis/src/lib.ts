import axios from 'axios'
import crypto from 'node:crypto'
import { Emoji, EmojiWithGuild, Sticker, StickerWithGuild } from './models'

/**
 * Hashes the downloaded bytes themselves, so any change to the file (frames,
 * dimensions, timing, format) changes the hash.
 * @returns SHA-256 hex digest
 */
export function getHash(data: ArrayBuffer): string {
  return crypto.createHash('sha256').update(Buffer.from(data)).digest('hex')
}

export async function getEmojis(
  token: string,
  guildId: string,
  guildName: string
): Promise<EmojiWithGuild[]> {
  const response = await axios.get<Emoji[]>(
    'https://discord.com/api/guilds/' + guildId + '/emojis',
    {
      headers: {
        Authorization: 'Bot ' + token,
      },
    }
  )
  const emojis = response.data
  return emojis.map((emoji: Emoji) => {
    return {
      ...emoji,
      server: {
        id: guildId,
        name: guildName,
      },
    }
  })
}

export async function getStickers(
  token: string,
  guildId: string,
  guildName: string
): Promise<StickerWithGuild[]> {
  const response = await axios.get<Sticker[]>(
    'https://discord.com/api/guilds/' + guildId + '/stickers',
    {
      headers: {
        Authorization: 'Bot ' + token,
      },
    }
  )
  const stickers = response.data
  return stickers.map((sticker: Sticker) => {
    return {
      ...sticker,
      server: {
        id: guildId,
        name: guildName,
      },
    }
  })
}
