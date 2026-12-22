import type { EngineInterface, PromptEditInput, PromptOrigin, Register } from 'claude-code'
import { registerBand } from './band'
import { migrateScratch, namedId, removeClip, saveNamed } from './clips'
import { bodyOf, config, type Config, counted, fillBox, filledCommand, fillReply, fire, FOLDED, index, isCommand, isDraft, keepBox, project, rebuildIndex, refreshClips, RESERVED, resolve, rows, sendArgs, sync } from './core'
import { expand, find, findTriggers, replaceTriggers } from './expand'
import { message, slug, type PromptEntry } from './library'
import { openPanel, registerPanel, resetPanel } from './panel'
import type { SyncStatus } from './sync'

// The draft the person last typed, kept here because typing a command over it empties the box before
// command.run (measured). Only in memory: never stored or logged.
let draft = ''

export function remember(prev: string, e: PromptEditInput, after: string): string {
  if (e.inputText !== '' && isDraft(after)) return after // typing or pasting
  if (isDraft(e.text) && !isDraft(after)) {
    if (e.inputText !== '') return e.text // typed over
    if (e.end - e.start > 1) return prev.includes(e.text) ? prev : e.text // a kill; the last of several keeps the whole draft
  }
  return prev // a deletion or a move, so backspacing a draft away keeps it whole
}

// Only the user's own prompts expand ;;name, so another session's or a task's text can't pull saved prompts in.
// An allow-list, so a kind a later engine adds stays unexpanded. `unclassified` is allowed because Desktop's typed-prompt
// origin is unmeasured, though the engine also uses it for idle notices and unattested sockets.
const OWN = new Set<PromptOrigin['kind'] | undefined>([undefined, 'composer', 'bridge', 'sdk', 'scheduled-trigger', 'unclassified'])
// Only a send from this box ends the draft; a scheduled, SDK or bridge turn didn't come from it.
const FROM_BOX = new Set<PromptOrigin['kind'] | undefined>([undefined, 'composer', 'unclassified'])

// In Desktop a /p sent mid-turn runs when the turn ends, over whatever was typed since.
const HELD = 'Not filled: the prompt box holds text that could not be kept.'
const README = 'https://github.com/jrmatherly/skills/tree/main/plugins/prompts'
const SETUP = 'To add your prompts, run /plugin configure prompts@jrmatherly-skills, set repo or local_dir, then start a new session.'
const setupHint = (cfg: Config) => (cfg.repo || cfg.localDir || cfg.snippetslabFolder ? [] : [SETUP])
const shown = (text: string) => ({ text, isTextDisplayOnly: true as const })
const split = (s: string): [string, string] => {
  const [, head = '', tail = ''] = s.trim().match(/^(\S*)\s*([\s\S]*)$/) ?? []
  return [head, tail]
}

async function statusText($: EngineInterface, cfg: Config): Promise<string> {
  const s = ((await $.store.get('sync')) ?? {}) as SyncStatus
  const count = (source: string) => index.entries.filter(x => x.source === source).length
  return [
    `clippings: ${index.clips.length}`,
    `library: ${count('library')}`,
    ...(cfg.snippetslabFolder ? [`snippetslab: ${count('snippetslab')}`] : []),
    // the URL is left out: it can hold a token
    ...(cfg.repo ? [`repo (${cfg.branch}): last sync ${s.lastSync ? new Date(s.lastSync).toISOString() : 'never'}`] : []),
    ...(s.error ? [`sync: ${s.error}`] : []),
    ...setupHint(cfg),
    ...index.errors,
    ...index.entries.flatMap(x => [x.name, ...x.aliases]).filter(n => RESERVED.includes(n)).map(n => `${n}: a reserved name, so /p ${n} cannot reach it; ;;${n} still works`),
  ].join('\n')
}

async function save($: EngineInterface, name: string, body: string, how = ''): Promise<string> {
  const key = slug(name)
  if (RESERVED.includes(key)) return `${key} is a /p subcommand, so /p could not reach it. Pick another name.`
  const marker = body.match(FOLDED)?.[0]
  // saveNamed refuses a name with no letters or digits
  if (marker && key) return `Not saved: ${marker} hides part of the text, and the plugin can't read it from the box. Type /p save ${key} and a space, paste the whole text there, and press Enter.`
  const saved = await saveNamed($, name, body, { project: await project($), createdAt: await $.clock.now() })
  if ('error' in saved) return saved.error
  await refreshClips($)
  return `${saved.isReplaced ? 'Replaced' : 'Saved'} ${saved.name}${how}.`
}

async function helpText($: EngineInterface): Promise<string> {
  try {
    // the row's `prompts:` label would join a leading `# ` line and break the heading
    return (await $.fs.read(`${$.plugin.root}/CHEATSHEET.md`)).replace(/^# .*\n+/, 'cheat sheet\n\n')
  } catch {} // unreadable: the README has the same help
  return `The cheat sheet could not be read. See ${README}`
}

// The command row draws markdown after a `prompts:` label on the first line, so that line is a plain count; then one bold heading per source and a bullet per prompt.
const SOURCES = ['clipping', 'library', 'snippetslab'] as const
const bullet = (x: PromptEntry, isShadowed: boolean) =>
  `- \`${x.name}\`${x.description ? `: ${x.description}` : ''}${isShadowed ? ' *(shadowed)*' : ''}`

function listText(): string {
  const all = rows()
  if (!all.length) return 'No prompts.'
  const n = index.entries.length
  const lead = `${n} prompt${n === 1 ? '' : 's'}${index.shadowed.length ? `, ${index.shadowed.length} shadowed` : ''}`
  return [lead, ...SOURCES.flatMap(source => {
    const group = all.filter(r => r.x.source === source)
    return group.length ? [[`**${source}** (${group.length})`, ...group.map(r => bullet(r.x, r.isShadowed))].join('\n')] : []
  })].join('\n\n')
}

export const register: Register = (on, options) => {
  const cfg = config(options)
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'p',
      description: 'Fill, send or manage saved prompts',
      argumentHint: '[name] [text] | list | save | send | rm | sync | status | help',
      immediate: true, // queued until the turn ends, a fill would replace what was typed since (measured)
    })
    await resetPanel($)
    // Side by side: rebuildIndex's generation counter keeps a slow first build from overwriting the sync's rebuild.
    void $.clock.now().then(now => migrateScratch($, now)).catch(x => $.ui.toast(`Your scratchpad prompts could not be moved to clippings: ${message(x)}`))
      .then(() => Promise.all([rebuildIndex($, cfg), sync($, cfg)])).catch(x => $.ui.toast(`${message(x)}`))
    return next(e)
  })

  on('command.run', { command: 'p' }, async ($, e) => {
    const [sub, rest] = split(e.args)
    const [name, text] = split(rest)
    switch (sub.toLowerCase()) {
      case '':
        return (await openPanel($, cfg, 'prompts')) ? {} : shown(listText())
      case 'save': {
        if (!name) return shown('Usage: `/p save <name> [text]`')
        if (text.trim()) return shown(await save($, name, text))
        if (!draft) return shown('No draft to save. Usage: `/p save <name> [text]`')
        return shown(await save($, name, draft, ` from your draft (${[...draft].length} characters)`))
      }
      case 'rm': {
        if (!name) return shown('Usage: `/p rm <name>`')
        if (!(await removeClip($, namedId(name)))) return shown(`No clipping named ${name}.`)
        await refreshClips($)
        return shown(`Removed ${slug(name)}.`)
      }
      case 'sync': {
        const status = await sync($, cfg, true)
        if (!cfg.repo) return shown(['Reread the prompts (no repository is set).', ...setupHint(cfg)].join(' '))
        if (status.isBusy) return shown('Another session is syncing now. Run /p sync again in a minute.')
        return shown(status.error ? `Sync failed: ${status.error}` : 'Synced.')
      }
      case 'status':
        return shown(await statusText($, cfg))
      case 'list':
        return shown(listText())
      case 'help':
        return shown(await helpText($))
      case 'send': {
        if (!name) return shown('Usage: `/p send <name> [text]`')
        const found = await resolve($, cfg, name, text)
        if ('error' in found) return shown(found.error)
        if (isCommand(found.expansion)) {
          if (!(await keepBox($, found.expansion))) return shown(HELD)
          const filled = await fillBox($, found.expansion)
          if (filled.isFilled) counted($, found.entry.name)
          return shown(filled.isFilled ? filledCommand(found.entry.name) : fillReply(filled, found.entry.name, found.expansion))
        }
        fire($, found.entry.name, sendArgs(found.entry.name, found.expansion))
        counted($, found.entry.name)
        return shown(`Sent ${found.entry.name}.`)
      }
    }
    const found = await resolve($, cfg, sub, rest)
    if ('error' in found) return shown(found.error)
    if (!(await keepBox($, found.expansion))) return shown(HELD)
    const filled = await fillBox($, found.expansion)
    if (filled.isFilled) counted($, found.entry.name)
    return shown(fillReply(filled, found.entry.name, found.expansion))
  }).catch(($, e, next) => shown(`/p failed: ${next.error.message ?? next.error.kind}`))

  // The engine does not apply a rewrite to a slash command's line, so skip the lookups too.
  on('prompt.submit', async ($, e, next) => {
    if (e.command || !OWN.has(e.origin?.kind)) return next(e)
    if (FROM_BOX.has(e.origin?.kind)) draft = '' // sent, so no longer a draft
    const names = findTriggers(e.text)
    if (!names.length) return next(e)
    const bodies = new Map<string, string>()
    const unknown: string[] = []
    await Promise.all(names.map(async name => {
      // No reread on a miss, unlike /p: it would walk the library and call SnippetsLab on every send with an unknown name.
      const entry = find(index.entries, slug(name))
      if (!entry) return void unknown.push(`;;${name}`)
      const body = await bodyOf($, entry, `;;${name}`)
      if ('error' in body) return $.ui.toast(body.error)
      bodies.set(name, expand(body.body, ''))
      counted($, entry.name)
    }))
    if (unknown.length) $.ui.toast(`no prompt named ${unknown.join(', ')}`)
    return next({ ...e, text: replaceTriggers(e.text, bodies) })
  }).catch(($, e, next) => next(e))

  // Every keystroke passes here, so the hook makes no $ calls.
  on('prompt.edit', async ($, e, next) => {
    const after = await next(e)
    draft = remember(draft, e, after.text)
    return after
  })

  // An undo or the engine's own write is the person's draft; a recall, any plugin's fill (this one's too) or a clear is not.
  on('prompt.change', async ($, e, next) => {
    if (!['history', 'plugin', 'clear'].includes(e.origin.kind) && isDraft(e.text)) draft = e.text
    return next(e)
  })

  registerPanel(on, cfg)
  registerBand(on, cfg)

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
