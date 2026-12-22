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
// The same for text of several lines: tabs and line breaks stay.
export const cleanLines = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\t\n]/gu, ' ')
export const hasControl = (s: string) => cleanLines(s) !== s.replace(/\r\n/g, '\n')

const unquote = (v: string) => v.trim().replace(/^(["'])(.*)\1$/, '$2')

const isFence = (l?: string) => l?.trimEnd() === '---'
// The index of the line that closes the front matter, or -1 without one.
const fenceEnd = (lines: string[]) => (isFence(lines[0]) ? lines.findIndex((l, i) => i > 0 && isFence(l)) : -1)

// Front matter is the block between a leading `---` line and the next one; `aliases` takes a `[a, b]` flow list only.
export function parseLibraryFile(path: string, text: string): PromptEntry | null {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n')
  const end = fenceEnd(lines)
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

export type PromptFields = { name: string; description: string; body: string }

// One line; quoted when parseLibraryFile would otherwise strip a quote that belongs to the text.
const metaLine = (key: string, value: string) => `${key}: ${/^["']|["']$/.test(value) ? `"${value}"` : value}`.trimEnd()

// Changes only the lines whose value, as parseLibraryFile reads it, differs: other keys, line ends and spacing stay.
export function editPromptFile(path: string, raw: string, to: PromptFields): string {
  const was = parseLibraryFile(path, raw)
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : ''
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const lines = raw.slice(bom.length).split(/\r?\n/)
  const ends = raw.slice(bom.length).match(/\r?\n/g) ?? []
  const end = fenceEnd(lines)
  const front = end > 0 ? lines.slice(0, end + 1).map((text, i) => ({ text, end: ends[i] ?? '' })) : []
  let body = lines.slice(front.length).map((l, i) => l + (ends[front.length + i] ?? '')).join('')

  const set = (key: string, value: string) => {
    if (!front.length) front.push({ text: '---', end: eol }, { text: '---', end: eol })
    const at = front.findLastIndex((l, i) => i > 0 && i < front.length - 1 && l.text.slice(0, Math.max(0, l.text.indexOf(':'))).trim() === key) // the last one is the one read
    if (at > 0) front[at]!.text = metaLine(key, value)
    else front.splice(key === 'name' ? 1 : front.length - 1, 0, { text: metaLine(key, value), end: eol })
  }
  if (slug(to.name) !== was?.name) set('name', slug(to.name))
  if (clean(to.description) !== (was?.description ?? '')) set('description', clean(to.description))
  const text = to.body.replace(/\r\n/g, '\n').trim()
  if (text !== (was?.body ?? '')) {
    const lead = body.trim() ? body.match(/^\s*/)![0] : ''
    const trail = body.trim() ? body.match(/\s*$/)![0] : eol
    if (front.length && !front.at(-1)!.end) front.at(-1)!.end = eol
    body = lead + text.replace(/\n/g, eol) + trail
  }
  // Without a block of its own, a body holding two `---` lines from its start would be read as front matter.
  if (!front.length && fenceEnd(body.split('\n')) > 0) front.push({ text: '---', end: eol }, { text: '---', end: eol })
  return bom + front.map(l => l.text + l.end).join('') + body
}

export function newPromptFile(to: PromptFields): { fileName: string; text: string } {
  const fileName = `${slug(to.name)}.md`
  return { fileName, text: editPromptFile(fileName, '', to) }
}

export const LIMITS = { maxDepth: 6, maxFiles: 2000, maxBytes: 256 * 1024 }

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
