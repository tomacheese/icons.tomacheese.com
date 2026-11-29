interface Guild {
  id: string
  name: string
}

export interface DownloadedItem {
  id: string
  name: string
  path: string
  hash: string
  server: Guild
}
