import type { EngineInterface } from 'claude-code'

export type Source = 'clipping' | 'library' | 'snippetslab'
export type PromptEntry = {
  name: string // lower-case slug, the key typed after /p or ;;
  aliases: string[]
  description: string
  source: Source
  body?: string // library and clippings carry it; snippetslab loads it on use
  ref?: string // library: file path; clipping: its id; snippetslab: snippet UUID
}

export const message = (x: unknown): string => (x instanceof Error ? x.message : String(x))

export const slug = (s: string): string =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

// A control character makes the engine refuse the whole pane
export const clean = (s: string) => s.replace(/[\s\p{Cc}]+/gu, ' ').trim()

const unquote = (v: string) => v.trim().replace(/^(["'])(.*)\1$/, '$2')

// Front matter is the block between a leading `---` line and the next one; `aliases` takes a `[a, b]` flow list only.
export function parseLibraryFile(path: string, text: string): PromptEntry | null {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n')
  const isFence = (l?: string) => l?.trimEnd() === '---'
  const end = isFence(lines[0]) ? lines.findIndex((l, i) => i > 0 && isFence(l)) : -1
  const meta: Record<string, string> = {}
  for (const line of end > 0 ? lines.slice(1, end) : []) {
    const at = line.indexOf(':')
    if (at > 0) meta[line.slice(0, at).trim()] = unquote(line.slice(at + 1))
  }
  const name = slug(meta.name || path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, ''))
  if (!name) return null
  const aliases = (meta.aliases?.match(/^\[(.*)\]$/)?.[1] ?? '').split(',').map(a => slug(unquote(a))).filter(Boolean)
  const body = (end > 0 ? lines.slice(end + 1) : lines).join('\n').trim()
  return { name, aliases, description: clean(meta.description ?? ''), source: 'library', body, ref: path }
}

const LIMITS = { maxDepth: 6, maxFiles: 2000, maxBytes: 256 * 1024 }

// `limits` is for tests; callers take the defaults.
export async function readLibrary($: Pick<EngineInterface, 'fs'>, roots: string[], limits: Partial<typeof LIMITS> = {}): Promise<{ entries: PromptEntry[]; errors: string[]; capped?: string }> {
  const { maxDepth, maxFiles, maxBytes } = { ...LIMITS, ...limits }
  const entries: PromptEntry[] = []
  const errors: string[] = []
  let files = 0
  let capped: string | undefined
  const walk = async (dir: string, depth: number): Promise<void> => {
    // A root that can't be listed is reported (a mistyped local_dir or folder); a subfolder gone mid-walk is not.
    const list = await $.fs.list(dir).catch(x => {
      if (depth === 0) errors.push(`cannot read ${dir}: ${message(x)}`)
      return []
    })
    for (const e of list.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (files > maxFiles) return // the file cap ends the walk; the depth cap only skips that folder
      const path = `${dir}/${e.name}`
      const lower = e.name.toLowerCase()
      if (e.kind === 'dir' && !e.name.startsWith('.')) {
        if (depth < maxDepth) await walk(path, depth + 1)
        else capped ??= `skipped folders past depth ${maxDepth}, first ${path}`
      } else if (e.kind === 'file' && lower.endsWith('.md') && lower !== 'readme.md' && e.size <= maxBytes) {
        if (files++ >= maxFiles) capped = `stopped after ${maxFiles} files`
        else {
          // A file gone since the listing is skipped. fs.read documents no wording for a missing file, so ENOENT is matched anywhere.
          const text = await $.fs.read(path).catch(x => {
            if (!/ENOENT/.test(message(x))) errors.push(`cannot read ${path}: ${message(x)}`)
            return undefined
          })
          const entry = text === undefined ? null : parseLibraryFile(path, text)
          if (entry) entries.push(entry)
        }
      }
    }
  }
  for (const root of roots) await walk(root.replace(/\/+$/, ''), 0)
  entries.sort((a, b) => (a.ref! < b.ref! ? -1 : a.ref! > b.ref! ? 1 : 0))
  return { entries, errors, capped }
}
