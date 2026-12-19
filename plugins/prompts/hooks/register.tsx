import type { EngineInterface, PluginOptions, PromptFilled, PromptSubmitArgs, Register } from 'claude-code'
import { expand, find, findTriggers, merge, replaceTriggers } from './expand'
import { readLibrary, slug, type PromptEntry } from './library'
import { listScratch, removeScratch, saveScratch } from './scratch'
import { listSnippets, snippetBody } from './snippetslab'
import { syncRepo, type SyncStatus } from './sync'

type Config = { repo: string; branch: string; folder: string; localDir: string; snippetslabFolder: string; refreshHours: number }
type Index = { entries: PromptEntry[]; shadowed: PromptEntry[]; errors: string[] }

const config = (o: PluginOptions): Config => ({
  repo: String(o.repo ?? ''),
  branch: String(o.branch || 'main'),
  folder: String(o.folder ?? ''),
  localDir: String(o.local_dir ?? ''),
  snippetslabFolder: String(o.snippetslab_folder ?? ''),
  refreshHours: Number(o.refresh_hours ?? 6),
})

const message = (x: unknown) => (x instanceof Error ? x.message : String(x))

let index: Index = { entries: [], shadowed: [], errors: [] }

async function dataDir($: EngineInterface): Promise<string> {
  const dir = (await $.process.hookEnv()).CLAUDE_PLUGIN_DATA
  if (!dir) throw new Error('no plugin data folder')
  return dir
}

export async function loadIndex($: EngineInterface, cfg: Config): Promise<Index> {
  const errors: string[] = []
  const roots = cfg.localDir ? [cfg.localDir] : []
  if (cfg.repo) {
    try { roots.push(`${await dataDir($)}/library/${cfg.folder}`) } catch (x) { errors.push(`library: ${message(x)}`) }
  }
  const none: { entries: PromptEntry[]; error?: string } = { entries: [] }
  const [scratch, library, snippets] = await Promise.all([
    listScratch($),
    readLibrary($, roots),
    cfg.snippetslabFolder ? listSnippets($, cfg.snippetslabFolder).catch(x => ({ entries: [], error: message(x) })) : none,
  ])
  if (library.capped) errors.push(`library: ${library.capped}`)
  if (snippets.error) errors.push(`snippetslab: ${snippets.error}`)
  return { ...merge([scratch, library.entries, snippets.entries]), errors }
}

let generation = 0

// The latest rebuild to start wins, so a slow older one can't put back an index from before a save.
export async function rebuildIndex($: EngineInterface, cfg: Config): Promise<void> {
  const mine = ++generation
  const next = await loadIndex($, cfg)
  if (mine === generation) index = next
}

// Toasts a sync error once per new text, and rebuilds only when a sync landed or was forced.
async function sync($: EngineInterface, cfg: Config, force = false): Promise<SyncStatus> {
  if (!cfg.repo) return {}
  let before: SyncStatus = {}
  let status: SyncStatus
  try {
    before = ((await $.store.get('sync')) ?? {}) as SyncStatus
    status = await syncRepo($, { repo: cfg.repo, branch: cfg.branch, dataDir: await dataDir($), refreshHours: cfg.refreshHours, force })
  } catch (x) {
    status = { ...before, error: message(x) }
    await $.store.set('sync', status) // kept, so the next session compares against it and stays quiet
  }
  if (status.error && status.error !== before.error) $.ui.toast(`prompts: ${status.error}`)
  if (force || status.lastSync !== before.lastSync) await rebuildIndex($, cfg)
  return status
}

const RESERVED = ['send', 'save', 'rm', 'sync', 'status', 'list']
const shown = (text: string) => ({ text, isTextDisplayOnly: true as const })
const split = (s: string): [string, string] => {
  const [, head = '', tail = ''] = s.trim().match(/^(\S*)\s*([\s\S]*)$/) ?? []
  return [head, tail]
}

async function resolve($: EngineInterface, name: string, text: string): Promise<{ entry: PromptEntry; expansion: string } | { error: string }> {
  const entry = find(index.entries, slug(name))
  if (!entry) return { error: `No prompt named ${name}.` }
  const body = entry.body !== undefined ? { body: entry.body } : await snippetBody($, entry.ref ?? '')
  if ('error' in body) return { error: `${name}: ${body.error}` }
  return { entry, expansion: expand(body.body, text) }
}

// The test kit refuses a submit from command.run (live it is sent, measured), so the input is tested here.
export const sendArgs = (name: string, expansion: string): PromptSubmitArgs => ({ text: expansion, asUser: true, consent: `Typed /p send ${name}` })

async function statusText($: EngineInterface, cfg: Config): Promise<string> {
  const s = ((await $.store.get('sync')) ?? {}) as SyncStatus
  const count = (source: string) => index.entries.filter(x => x.source === source).length
  return [
    `scratch: ${count('scratch')}`,
    `library: ${count('library')}`,
    ...(cfg.snippetslabFolder ? [`snippetslab: ${count('snippetslab')}`] : []),
    // the URL is left out: it can hold a token
    ...(cfg.repo ? [`repo (${cfg.branch}): last sync ${s.lastSync ? new Date(s.lastSync).toISOString() : 'never'}`] : []),
    ...(s.error ? [`sync: ${s.error}`] : []),
    ...index.errors,
    ...index.entries.filter(x => RESERVED.includes(x.name)).map(x => `${x.name}: a reserved name, so /p ${x.name} cannot reach it; ;;${x.name} still works`),
  ].join('\n')
}

function listText(): string {
  const line = (x: PromptEntry, isShadowed: boolean) =>
    `${x.name} (${x.source})${x.description ? `: ${x.description}` : ''}${isShadowed ? ' (shadowed)' : ''}`
  const lines = [...index.entries.map(x => line(x, false)), ...index.shadowed.map(x => line(x, true))]
  return lines.length ? lines.join('\n') : 'No prompts.'
}

// The live engine sends a refusal cause; the test kit strips a faked one, so the reply is tested here.
export function fillReply(filled: Pick<PromptFilled, 'isFilled' | 'refusal'>, name: string, expansion: string): string {
  if (filled.isFilled) return `Filled ${name}.`
  if (filled.refusal === 'unanswered') return 'The app did not confirm the fill.' // the text may have landed
  const cause = filled.refusal ? ` (${filled.refusal})` : ''
  return `${expansion}\n\nNot filled${cause}. Type ;;${name} in a plain prompt to send it.`
}

export const register: Register = (on, options) => {
  const cfg = config(options)
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'p',
      description: 'Fill, send or manage saved prompts',
      argumentHint: '[name] [text] | list | save | send | rm | sync | status',
    })
    // The first build runs before the sync, so a slow first build cannot overwrite the index a sync rebuilt.
    void rebuildIndex($, cfg).then(() => sync($, cfg)).catch(x => $.ui.toast(`prompts: ${message(x)}`))
    return next(e)
  })

  on('command.run', { command: 'p' }, async ($, e) => {
    const [sub, rest] = split(e.args)
    const [name, text] = split(rest)
    switch (sub) {
      case '':
        return shown('Usage: /p <name> [text]')
      case 'save': {
        if (!name) return shown('Usage: /p save <name> [text]')
        const body = text || (await $.prompt.read()).text.trim()
        if (!body) return shown('Nothing to save: the prompt box is empty.')
        const saved = await saveScratch($, name, body)
        if ('error' in saved) return shown(saved.error)
        await rebuildIndex($, cfg)
        return shown(`Saved ${saved.name}.`)
      }
      case 'rm': {
        if (!name) return shown('Usage: /p rm <name>')
        if (!(await removeScratch($, name))) return shown(`No scratch prompt named ${name}.`)
        await rebuildIndex($, cfg)
        return shown(`Removed ${slug(name)}.`)
      }
      case 'sync': {
        if (!cfg.repo) return shown('No repository is set (the repo option).')
        const status = await sync($, cfg, true)
        return shown(status.error ? `Sync failed: ${status.error}` : 'Synced.')
      }
      case 'status':
        return shown(await statusText($, cfg))
      case 'list':
        return shown(listText())
      case 'send': {
        if (!name) return shown('Usage: /p send <name> [text]')
        const found = await resolve($, name, text)
        if ('error' in found) return shown(found.error)
        // Not awaited: submit waits for idle, past the hook's 10 s budget while a turn runs.
        void $.prompt.submit(sendArgs(found.entry.name, found.expansion)).catch(x => $.ui.toast(`prompts: send ${found.entry.name}: ${message(x)}`))
        return shown(`Sent ${found.entry.name}.`)
      }
    }
    const found = await resolve($, sub, rest)
    if ('error' in found) return shown(found.error)
    const filled = await $.prompt.fill({ text: found.expansion, mode: 'replace' })
    return shown(fillReply(filled, found.entry.name, found.expansion))
  })

  // The engine does not apply a rewrite to a slash command's line, so skip the lookups too.
  on('prompt.submit', async ($, e, next) => {
    if (e.command) return next(e)
    const names = findTriggers(e.text)
    if (!names.length) return next(e)
    const bodies = new Map<string, string>()
    await Promise.all(names.map(async name => {
      const entry = find(index.entries, slug(name))
      if (!entry) return $.ui.toast(`prompts: no prompt named ;;${name}`)
      const body = entry.body !== undefined ? { body: entry.body } : await snippetBody($, entry.ref ?? '')
      if ('error' in body) return $.ui.toast(`prompts: ;;${name}: ${body.error}`)
      bodies.set(name, expand(body.body, ''))
    }))
    return next({ ...e, text: replaceTriggers(e.text, bodies) })
  })

  // Terminal only: Desktop does not draw these rows (measured). The expansion happens on send.
  on('prompt.autocomplete', { token: /^;;/ }, async ($, e, next) => {
    const typed = slug(e.token.slice(2))
    const rows = index.entries.filter(x => x.name.startsWith(typed)).map(x => ({
      text: `;;${x.name} `,
      label: `;;${x.name}`,
      description: x.description ? `${x.source}: ${x.description}` : x.source,
    }))
    return { suggestions: [...(await next(e)).suggestions, ...rows] }
  })
}
