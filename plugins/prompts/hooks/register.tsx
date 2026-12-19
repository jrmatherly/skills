import type { EngineInterface, PluginOptions, PromptFilled, Register } from 'claude-code'
import { expand, find, findTriggers, merge, replaceTriggers } from './expand'
import { readLibrary, slug, type PromptEntry } from './library'
import { listScratch } from './scratch'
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

export async function rebuildIndex($: EngineInterface, cfg: Config): Promise<void> {
  index = await loadIndex($, cfg)
}

// Toasts a sync error once per new text, and rebuilds only when a sync landed.
async function sync($: EngineInterface, cfg: Config): Promise<void> {
  if (!cfg.repo) return
  let before: SyncStatus = {}
  let status: SyncStatus
  try {
    before = ((await $.store.get('sync')) ?? {}) as SyncStatus
    status = await syncRepo($, { repo: cfg.repo, branch: cfg.branch, dataDir: await dataDir($), refreshHours: cfg.refreshHours })
  } catch (x) {
    status = { ...before, error: message(x) }
    await $.store.set('sync', status) // kept, so the next session compares against it and stays quiet
  }
  if (status.error && status.error !== before.error) $.ui.toast(`prompts: ${status.error}`)
  if (status.lastSync !== before.lastSync) await rebuildIndex($, cfg)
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
    const [, name = '', text = ''] = e.args.trim().match(/^(\S*)\s*([\s\S]*)$/) ?? []
    if (!name) return { text: 'Usage: /p <name> [text]', isTextDisplayOnly: true }
    const entry = find(index.entries, slug(name))
    if (!entry) return { text: `No prompt named ${name}.`, isTextDisplayOnly: true }
    const body = entry.body !== undefined ? { body: entry.body } : await snippetBody($, entry.ref ?? '')
    if ('error' in body) return { text: `${name}: ${body.error}`, isTextDisplayOnly: true }
    const expansion = expand(body.body, text)
    const filled = await $.prompt.fill({ text: expansion, mode: 'replace' })
    return { text: fillReply(filled, entry.name, expansion), isTextDisplayOnly: true }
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
