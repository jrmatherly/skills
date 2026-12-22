import { mock } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, PromptChangeInput, PromptEditInput, PromptEditResult, PromptFillInput, PromptFillResult, PromptSubmitInput } from 'claude-code'
import { fakeStore } from './fakes'

export const REPO = 'https://example.com/prompts.git'

// The world beneath the mod: a store, a clock, a plugin data folder and a file tree the test can change.
export function world(on: On, files: Record<string, string>, fill: PromptFillResult = { isFilled: true }, env: Record<string, string> = { CLAUDE_PLUGIN_DATA: '/data' }, stored: Record<string, unknown> | false = {}) {
  const store = fakeStore(stored || {})
  if (stored) { // false: the test answers the store itself
    on('store.get', async ($, e) => (e.isVersioned ? await store.get(e.key, { isVersioned: true }) : { value: await store.get(e.key) }) as never)
    on('store.set', async ($, e) => ({ value: e.ifVersion === undefined ? await store.set(e.key, e.value as never) : await store.set(e.key, e.value as never, { ifVersion: e.ifVersion }) }) as never)
    on('store.delete', async ($, e) => ({ value: e.ifVersion === undefined ? await store.delete(e.key) : await store.delete(e.key, { ifVersion: e.ifVersion }) }) as never)
    on('store.keys', async () => ({ value: await store.keys() }))
  }
  const clock = mock.clock(on, { now: 10 * 3600_000 })
  const fills: PromptFillInput[] = []
  const toasts: string[] = []
  const specs: unknown[] = []
  const submitted: string[] = []
  on('command.register', ($, e) => { specs.push(e); return { value: { command: e.name } } })
  on('session.start', () => ({ cwd: '/work' }))
  on('session.root', () => ({ value: '/home/me/work' }))
  on('process.hookEnv', () => ({ value: env }))
  on('fs.list', ($, e) => {
    const dir = `${e.path}/`
    const kids = new Map<string, 'file' | 'dir'>() // the immediate children, so nested paths walk as folders
    for (const rest of Object.keys(files).filter(p => p.startsWith(dir)).map(p => p.slice(dir.length))) {
      const at = rest.indexOf('/')
      kids.set(at < 0 ? rest : rest.slice(0, at), at < 0 ? 'file' : 'dir')
    }
    if (!kids.size) return { deny: 'ENOENT' } as never
    return { value: [...kids].map(([name, kind]) => ({ name, kind, size: files[dir + name]?.length ?? 0, mtimeMs: 0, isLink: false })) }
  })
  on('fs.read', ($, e) => (e.path in files ? { value: files[e.path]! } : ({ deny: 'ENOENT' } as never)))
  // Each new text at a path is a new version, whoever wrote it.
  const seen = new Map<string, { text: string; version: number }>()
  let last = 0
  const version = (path: string) => {
    const text = files[path]
    if (text === undefined) return 0
    if (seen.get(path)?.text !== text) seen.set(path, { text, version: ++last })
    return seen.get(path)!.version
  }
  on('fs.exists', ($, e) => ({ value: e.path in files }))
  on('fs.stat', ($, e) => (e.path in files ? { value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false, version: version(e.path) } } : ({ deny: 'ENOENT' } as never)))
  on('fs.write', ($, e) => {
    if (e.ifVersion !== undefined && e.ifVersion !== version(e.path)) return { value: { isSet: false, version: version(e.path) } }
    files[e.path] = e.text ?? ''
    return { value: { isSet: true, version: version(e.path) } }
  })
  on('fs.remove', ($, e) => {
    if (e.ifVersion !== undefined && e.ifVersion !== version(e.path)) return { value: { isDeleted: false, version: version(e.path) } }
    delete files[e.path]
    return { value: { isDeleted: true, version: 0 } }
  })
  const copied: string[] = []
  on('ui.copy', ($, e) => { copied.push(e.text); return { value: { isCopied: true } } })
  let isPlaced = true
  const opens: unknown[] = []
  on('ui.open', ($, e) => { opens.push(e); return { value: isPlaced ? { isPlaced } : { isPlaced, reason: 'no-surface' } } as never })
  on('prompt.fill', ($, e) => {
    fills.push(e)
    if (fill.isFilled && e.mode === 'replace') box = e.text
    return fill
  })
  const submits: PromptSubmitInput[] = []
  let drop: string | undefined // why another hook refuses a submit
  let isHeld = false // a submit that never answers, as one waiting for idle while a turn runs
  on('prompt.submit', ($, e) => { submitted.push(e.text); submits.push(e); return isHeld ? new Promise<never>(() => {}) : drop ? { drop } : { text: e.text } })
  on('ui.toast', ($, e) => { toasts.push(e.text ?? ''); return { value: undefined } })
  const closed: string[] = []
  on('ui.close', ($, e) => { closed.push(e.id); return { value: undefined } })
  // The prompt box: edits splice into it, and the mod's $.prompt.read sees it.
  let box = ''
  let rewrite: PromptEditResult | undefined // a hook beneath that answers with its own box
  on('prompt.edit', ($, e) => {
    box = e.text.slice(0, e.start) + e.inputText + e.text.slice(e.end)
    return rewrite ?? { text: box, cursor: e.start + e.inputText.length }
  })
  on('prompt.change', ($, e) => { box = e.text; return { text: e.text } })
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  return { store, opens, unplace: () => { isPlaced = false }, files, copied, clock, fills, toasts, specs, submitted, submitEvents: submits, submits: () => submitted.length, closed, hold: () => { isHeld = true }, refuse: (why: string) => { drop = why }, box: () => box, setBox: (t: string) => { box = t }, rewrite: (r: PromptEditResult) => { rewrite = r } }
}

// The kit raises prompt.edit and prompt.change, but Engine's types lack them.
type Box = { edit(e: PromptEditInput): Promise<PromptEditResult>; change(e: PromptChangeInput): Promise<unknown> }
const box = ($: Engine) => $.prompt as unknown as Box
export const edit = ($: Engine, text: string, start: number, end: number, inputText: string) =>
  box($).edit({ origin: { kind: 'composer' }, text, cursor: start, start, end, inputText })
// Types each character at the end of the box, as a person would.
export async function type($: Engine, w: { box: () => string }, s: string) {
  for (const c of s) await edit($, w.box(), w.box().length, w.box().length, c)
}
export const change = ($: Engine, text: string, kind: string) => box($).change({ text, cursor: text.length, origin: { kind } as never })

export const start = ($: Engine) => $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
export const p = ($: Engine, args: string) =>
  $.command.run({ command: 'p', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
export const LOCAL = { local_dir: '/prompts' }
export const send = ($: Engine, text: string, command?: { name: string; args: string }) =>
  $.prompt.submit({ text, wait: false, origin: { kind: 'composer' }, ...(command && { command }) })

export const PANE = {
  plugin: 'prompts',
  component: 'Pane',
  requestId: 'prompts',
  props: { title: 'Prompts', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const
