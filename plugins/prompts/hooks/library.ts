export type Source = 'scratch' | 'library' | 'snippetslab'
export type PromptEntry = {
  name: string // lower-case slug, the key typed after /p or ;;
  aliases: string[]
  description: string
  source: Source
  body?: string // library and scratch carry it; snippetslab loads it on use
  ref?: string // library: file path; snippetslab: snippet UUID
}
