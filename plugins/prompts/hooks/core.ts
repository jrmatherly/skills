import { atom, update } from 'claude-code'
import type { EngineInterface, PluginOptions, PromptFilled, PromptSubmitArgs } from 'claude-code'
import { addClip, asEntry, type Clip, listClips } from './clips'
import { expand, find, merge } from './expand'
import { clean, message, readLibrary, slug, type PromptEntry } from './library'
import { listSnippets, snippetBody } from './snippetslab'
import { syncRepo, type SyncResult, type SyncStatus } from './sync'
import { countUse, mostUsed } from './uses'

export type Config = { repo: string; branch: string; folder: string; localDir: string; snippetslabFolder: string; refreshHours: number }
export type Index = { entries: PromptEntry[]; shadowed: PromptEntry[]; errors: string[]; clips: Clip[] }

export const config = (o: PluginOptions): Config => ({
  repo: String(o.repo ?? ''),
  branch: String(o.branch || 'main'),
  folder: String(o.folder ?? ''),
  localDir: String(o.local_dir ?? ''),
  snippetslabFolder: String(o.snippetslab_folder ?? ''),
  refreshHours: refreshHours(o.refresh_hours),
})

// Number('') is 0, which would turn the timed pulls off; a missing, blank, junk or negative value is the default.
const REFRESH_HOURS = 6 // as plugin.json's default
export const refreshHours = (v: unknown): number => {
  const n = Number(String(v ?? '').trim() || REFRESH_HOURS)
  return Number.isFinite(n) && n >= 0 ? n : REFRESH_HOURS
}

export let index: Index = { entries: [], shadowed: [], errors: [], clips: [] }

let knownDataDir: string | undefined // fixed for the session; hookEnv also creates the folder each call
export async function dataDir($: EngineInterface): Promise<string> {
  if (knownDataDir) return knownDataDir
  const dir = (await $.process.hookEnv()).CLAUDE_PLUGIN_DATA
  if (!dir) throw new Error('no plugin data folder')
  return (knownDataDir = dir)
}

// What the clippings are merged with, kept so that a changed clipping needs no walk of the library.
type Lists = { library: PromptEntry[]; snippets: PromptEntry[]; errors: string[] }
let lists: Lists = { library: [], snippets: [], errors: [] }

async function loadLists($: EngineInterface, cfg: Config): Promise<Lists> {
  const errors: string[] = []
  const roots = cfg.localDir ? [cfg.localDir] : []
  if (cfg.repo) {
    try {
      // After a repo or branch change whose fetch failed, the local copy is still the old one's.
      const s = ((await $.store.get('sync')) ?? {}) as SyncStatus
      if (s.repo === cfg.repo && s.branch === cfg.branch) roots.push(`${await dataDir($)}/library/${cfg.folder}`)
      else if (s.repo) errors.push('library: the local copy is of another repository or branch; run /p sync')
    } catch (x) { errors.push(`library: ${message(x)}`) }
  }
  const none: { entries: PromptEntry[]; error?: string } = { entries: [] }
  const [library, snippets] = await Promise.all([
    readLibrary($, roots),
    cfg.snippetslabFolder ? listSnippets($, cfg.snippetslabFolder).catch(x => ({ entries: [], error: message(x) })) : none,
  ])
  errors.push(...library.errors.map(e => `library: ${e}`))
  if (library.capped) errors.push(`library: ${library.capped}`)
  if (snippets.error) errors.push(`snippetslab: ${snippets.error}`)
  return { library: library.entries, snippets: snippets.entries, errors }
}

let generation = 0

// Text, and not a slash command line; a path such as /etc/hosts is text.
export const isDraft = (t: string) => t.trim() !== '' && !/^\/[\w:-]*(\s|$)/.test(t)
// A plugin's submit or $.command.run of `/name …` from a /p hook enters nothing, silently (measured in Desktop), so such a prompt is filled for Enter instead.
export const isCommand = (t: string) => /^\/[\w:-]+(\s|$)/.test(t.trimStart())
export const filledCommand = (name: string) => `${name} starts with a slash command, which only runs from the prompt box, so it is there now. Press Enter to run it.`

// The latest rebuild to start wins, so a slow older one can't put back an index from before a save.
export async function rebuildIndex($: EngineInterface, cfg: Config): Promise<void> {
  const mine = ++generation
  const next = await loadLists($, cfg)
  if (mine !== generation) return
  lists = next
  await refreshClips($)
}

let clipGeneration = 0

export async function refreshClips($: EngineInterface): Promise<void> {
  const mine = ++clipGeneration
  const errors: string[] = []
  const clips = await listClips($).catch((x): Clip[] => { errors.push(`clippings: ${message(x)}`); return index.clips })
  if (mine !== clipGeneration) return
  const [error] = errors
  if (error && !index.errors.includes(error)) $.ui.toast(clean(error))
  const named = clips.flatMap(c => asEntry(c) ?? []).sort((a, b) => (a.name < b.name ? -1 : 1))
  index = { ...merge([named, lists.library, lists.snippets]), errors: [...errors, ...lists.errors], clips }
  await refreshBand($)
}

export const ARGS = '$ARGUMENTS'
export const idOf = (x: PromptEntry) => `${x.source}:${x.ref ?? x.name}` // unique: paths, clipping ids and UUIDs are
const band = atom({ plugin: 'prompts', key: 'band' } as const, { clips: 0, top: [] })

// What the band draws, kept in state so that a draw reads no store.
async function refreshBand($: EngineInterface): Promise<void> {
  try {
    const top = (await mostUsed($, index.entries, 4)).map(x => ({ id: idOf(x), name: x.name, takesText: x.body?.includes(ARGS) ?? false }))
    await update($, band, () => ({ clips: index.clips.length, top }))
  } catch {} // the row keeps what it showed
}

// The last part of the session's folder, the label a clipping carries.
export async function project($: EngineInterface): Promise<string> {
  return (await $.session.root().catch(() => '')).split(/[\\/]/).filter(Boolean).at(-1) ?? ''
}

// Keeps text as a new clipping of this project; answers why when it can't.
export async function keepText($: EngineInterface, text: string): Promise<string | undefined> {
  const kept = await addClip($, { text, project: await project($), createdAt: await $.clock.now() })
  if ('error' in kept) return kept.error
  await refreshClips($)
  return undefined
}

export function counted($: EngineInterface, name: string): void {
  void countUse($, name).then(() => refreshBand($)).catch(() => {}) // only the order of a list depends on it
}

// Toasts a sync error once per new text, or each time when a person pressed for it, and rebuilds only when a sync landed or was forced.
export async function sync($: EngineInterface, cfg: Config, force = false, isPressed = false): Promise<SyncResult> {
  if (!cfg.repo) {
    if (force) await rebuildIndex($, cfg) // /p sync still rereads local_dir, the clippings and SnippetsLab
    return {}
  }
  let before: SyncStatus = {}
  let status: SyncResult
  try {
    before = ((await $.store.get('sync')) ?? {}) as SyncStatus
    status = await syncRepo($, { repo: cfg.repo, branch: cfg.branch, dataDir: await dataDir($), refreshHours: cfg.refreshHours, force })
  } catch (x) {
    status = { ...before, error: message(x) }
    await $.store.set('sync', status) // kept, so the next session compares against it and stays quiet
  }
  if (status.error && (isPressed || status.error !== before.error)) $.ui.toast(`${status.error}`)
  if (force || status.lastSync !== before.lastSync) await rebuildIndex($, cfg)
  return status
}

export const RESERVED = ['send', 'save', 'rm', 'sync', 'status', 'list', 'help']
export const PANE = 'prompts'
export async function bodyOf($: EngineInterface, entry: PromptEntry, label = entry.name): Promise<{ body: string } | { error: string }> {
  const r = entry.body !== undefined ? { body: entry.body } : await snippetBody($, entry.ref ?? '')
  if ('error' in r) return { error: `${label}: ${r.error}` }
  return r.body ? r : { error: `${label} is empty` }
}

export async function resolve($: EngineInterface, cfg: Config, name: string, text: string): Promise<{ entry: PromptEntry; expansion: string } | { error: string }> {
  let entry = find(index.entries, slug(name))
  if (!entry) {
    await rebuildIndex($, cfg) // added since the last build: a local file, another session's save, a sync another session ran
    entry = find(index.entries, slug(name))
  }
  if (!entry) return { error: `No prompt named ${name}.` }
  const body = await bodyOf($, entry, name)
  if ('error' in body) return body
  return { entry, expansion: expand(body.body, text) }
}

// The test kit refuses a submit from command.run (live it is sent, measured) and hides a press's consent from the hook beneath, so tests call this.
export const sendArgs = (name: string, expansion: string, how = 'Typed /p send'): PromptSubmitArgs => ({ text: expansion, asUser: true, consent: `${how} ${name}` })

// The box folds a long paste, or the middle of a long text, into a marker. No hook sees a folded paste before it is sent
// (anthropics/claude-code#115423), and the draft kept here is the box as folded.
export const FOLDED = /\[(?:Pasted text|✦ Team setup guide|\.\.\.Truncated text) #\d+[^\]\n]*\]/

export const rows = () => [...index.entries.map(x => ({ x, isShadowed: false })), ...index.shadowed.map(x => ({ x, isShadowed: true }))]

export const matching = (q: string) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  return rows().filter(r => {
    const hay = [r.x.name, ...r.x.aliases, r.x.description, r.x.source].join(' ').toLowerCase()
    return words.every(w => hay.includes(w))
  })
}

// Not awaited: submit waits for idle, past a hook's 10 s budget while a turn runs (measured).
export function fire($: EngineInterface, name: string, args: PromptSubmitArgs): void {
  // The panel has closed by now, so the text, with what was typed for $ARGUMENTS, would be gone.
  const fail = async (why: string) => {
    const error = args.text ? await keepText($, args.text).catch(message) : undefined
    $.ui.toast(`send ${name}: ${why}${error ? '' : '. The text is in Clippings.'}`)
  }
  void $.prompt.submit(args).then(r => { if (r.drop) fail(r.drop) }, x => fail(message(x)))
}

// What this plugin put in the box last: left as it was, it is no draft to keep.
let lastFill = ''

export async function fillBox($: EngineInterface, text: string): Promise<PromptFilled> {
  const filled = await $.prompt.fill({ text, mode: 'replace' })
  if (filled.isFilled) lastFill = text
  return filled
}

// The box folds the middle of a long fill a moment after it (measured), so what is still visible is compared.
function isLastFill(held: string): boolean {
  if (held === lastFill) return true
  const [marker, at] = [held.match(FOLDED)?.[0] ?? '', held.search(FOLDED)]
  if (!marker.startsWith('[...Truncated text')) return false
  const [head, tail] = [held.slice(0, at).trimEnd(), held.slice(at + marker.length).trimStart()]
  return head !== '' && tail !== '' && lastFill.startsWith(head) && lastFill.endsWith(tail)
}

const IMAGE = /\[Image #\d+\]/

// Keeps what a fill would replace. False when it can't be kept, and then nothing may be filled.
export async function keepBox($: EngineInterface, text: string): Promise<boolean> {
  const held = (await $.prompt.read()).text
  if (!held.trim() || isLastFill(held) || held === text) return true
  if ((await listClips($).catch(() => [])).some(c => c.text === held)) return true // kept already; the store, since another session may have deleted it
  const marker = (held.match(FOLDED) ?? held.match(IMAGE))?.[0]
  if (marker) {
    $.ui.toast(`Not filled: the prompt box holds ${marker}, which can't be kept as a clipping. Send it or clear it first.`)
    return false
  }
  const error = await keepText($, held)
  if (error) {
    $.ui.toast(`Not filled, because what is in the prompt box could not be kept. ${error}`)
    return false
  }
  $.ui.toast('Kept what was in the box in Clippings.')
  return true
}

let isPicking = false // a second press while the first runs would send twice

// Fills or sends text that is already expanded. True when it was filled or handed over to be sent.
export async function pick($: EngineInterface, name: string, text: string, isSend: boolean): Promise<boolean> {
  if (isPicking) return false
  isPicking = true
  try {
    const isSubmit = isSend && !isCommand(text)
    if (!isSubmit && !(await keepBox($, text))) return false
    // Closed first: a focused pane holds the keys, which may refuse the fill as a dialog's.
    await $.ui.close({ id: PANE })
    if (isSubmit) fire($, name, sendArgs(name, text, 'Pressed Send on'))
    else {
      const filled = await fillBox($, text)
      if (!filled.isFilled) {
        $.ui.toast(pickNotice(filled, name, text))
        return false
      }
      if (isSend) $.ui.toast(filledCommand(name))
    }
    counted($, name)
    return true
  } finally {
    isPicking = false
  }
}

// The live engine sends a refusal cause; the test kit strips a faked one, so the reply is tested here.
type Filled = Pick<PromptFilled, 'isFilled' | 'refusal'>
export const notFilled = (filled: Filled, hint: string) =>
  filled.refusal === 'unanswered'
    ? 'The app did not confirm the fill.' // the text may have landed
    : `Not filled${filled.refusal ? ` (${filled.refusal})` : ''}. ${hint}`

// `;;name` expands with no arguments, inside a prompt sent as text, where a slash command never runs.
export const pickNotice = (filled: Filled, name: string, text: string) =>
  notFilled(filled, isCommand(text) ? `Run /p ${name} to print it, then copy it into the prompt box and press Enter.` : `Type ;;${name} in a plain prompt to send it.`)

// Shown as typed, for copying: the fence is longer than any backtick run in the text.
const fenced = (text: string) => {
  const longest = (text.match(/`+/g) ?? []).reduce((n, r) => Math.max(n, r.length), 0) // no spread: huge run counts overflow the stack
  const fence = '`'.repeat(Math.max(3, longest + 1))
  return `${fence}\n${text}\n${fence}`
}

export function fillReply(filled: Filled, name: string, expansion: string): string {
  if (filled.isFilled) return `Filled ${name}.`
  // The notice leads: the row's `prompts:` label joins the first line, and a fence there breaks.
  const notice = notFilled(filled, 'Copy the text below into the prompt box and press Enter.')
  return filled.refusal === 'unanswered' ? notice : `${notice}\n\n${fenced(expansion)}`
}
