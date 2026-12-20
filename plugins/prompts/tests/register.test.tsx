import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, PromptFillInput, PromptFillResult, PromptSubmitInput } from 'claude-code'
import { fillReply, refreshHours, sendArgs } from '../hooks/register'

const REPO = 'https://example.com/prompts.git'

// The world beneath the mod: a store, a clock, a plugin data folder and a file tree the test can change.
function world(on: On, files: Record<string, string>, fill: PromptFillResult = { isFilled: true }, env: Record<string, string> = { CLAUDE_PLUGIN_DATA: '/data' }, stored: Record<string, unknown> = {}) {
  mock.store(on, stored)
  const clock = mock.clock(on, { now: 10 * 3600_000 })
  const fills: PromptFillInput[] = []
  const toasts: string[] = []
  const specs: unknown[] = []
  const submitted: string[] = []
  on('command.register', ($, e) => { specs.push(e); return { value: { command: e.name } } })
  on('session.start', () => ({ cwd: '/work' }))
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
  on('prompt.fill', ($, e) => { fills.push(e); return fill })
  const submits: PromptSubmitInput[] = []
  let isHeld = false // a submit that never answers, as one waiting for idle while a turn runs
  on('prompt.submit', ($, e) => { submitted.push(e.text); submits.push(e); return isHeld ? new Promise<never>(() => {}) : { text: e.text } })
  on('ui.toast', ($, e) => { toasts.push(e.text ?? ''); return { value: undefined } })
  const closed: string[] = []
  on('ui.close', ($, e) => { closed.push(e.id); return { value: undefined } })
  return { clock, fills, toasts, specs, submitted, submitEvents: submits, submits: () => submitted.length, closed, hold: () => { isHeld = true } }
}

const start = ($: Engine) => $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
const p = ($: Engine, args: string) =>
  $.command.run({ command: 'p', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
const LOCAL = { local_dir: '/prompts' }
const send = ($: Engine, text: string, command?: { name: string; args: string }) =>
  $.prompt.submit({ text, wait: false, origin: { kind: 'composer' }, ...(command && { command }) })

test('session.start registers p', async ($, on) => {
  const w = world(on, {})
  await start($)
  expect(w.specs).toContainEqual(expect.objectContaining({ name: 'p', argumentHint: '[name] [text] | list | save | send | rm | sync | status' }))
})

test('/p review auth.ts fills the expansion', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': 'Review $ARGUMENTS' })
  await start($)
  await w.clock.settle()
  const out = await p($, 'review auth.ts')
  expect(w.fills).toEqual([expect.objectContaining({ text: 'Review auth.ts', mode: 'replace' })])
  expect(out.isTextDisplayOnly).toBe(true)
})

test('a refused fill prints the expansion and the hint, sends nothing, display-only', { options: LOCAL }, async ($, on) => {
  // The kit strips a faked refusal, so the mod sees { isFilled: false }: fillReply's tests cover each cause.
  const w = world(on, { '/prompts/review.md': 'Review $ARGUMENTS' }, { isFilled: false, refusal: 'no_composer' })
  await start($)
  await w.clock.settle()
  const out = await p($, 'review auth.ts')
  expect(out.isTextDisplayOnly).toBe(true)
  expect(out.text).toContain('Review auth.ts')
  expect(out.text).toContain('Type ;;review in a plain prompt to send it.')
  await w.clock.settle()
  expect(w.submits()).toBe(0)
})

test('fillReply names each cause, and an unanswered fill does not say Not filled', () => {
  const hint = 'Type ;;review in a plain prompt to send it.'
  expect(fillReply({ isFilled: false, refusal: 'no_composer' }, 'review', 'Review x')).toBe(`Review x\n\nNot filled (no_composer). ${hint}`)
  expect(fillReply({ isFilled: false, refusal: 'dialog' }, 'review', 'Review x')).toBe(`Review x\n\nNot filled (dialog). ${hint}`)
  expect(fillReply({ isFilled: false }, 'review', 'Review x')).toBe(`Review x\n\nNot filled. ${hint}`)
  const unanswered = fillReply({ isFilled: false, refusal: 'unanswered' }, 'review', 'Review x')
  expect(unanswered).toBe('The app did not confirm the fill.')
  expect(unanswered).not.toContain('Not filled')
})

test('an unknown name, blank text and a capitalised name', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/plain.md': 'Plain body' })
  await start($)
  await w.clock.settle()
  const unknown = await p($, 'nope')
  expect(unknown).toEqual({ text: 'No prompt named nope.', isTextDisplayOnly: true })
  await p($, 'plain   \n ')
  await p($, 'Plain x')
  expect(w.fills.map(f => f.text)).toEqual(['Plain body', 'Plain body\n\nx'])
})

test('a first sync completing rebuilds the index', { options: { repo: REPO } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  let release = () => {}
  const fetched = new Promise<void>(resolve => { release = resolve })
  on('process.run', async ($, e) => {
    if (e.argv.includes('fetch')) await fetched
    if (e.argv.includes('reset')) files['/data/library/review.md'] = 'Review $ARGUMENTS'
    return { value: { exitCode: 0, stdout: '', stderr: '' } as never }
  })
  await start($)
  await w.clock.settle()
  expect((await p($, 'review')).text).toBe('No prompt named review.')
  release()
  await w.clock.settle()
  await p($, 'review')
  expect(w.fills).toEqual([expect.objectContaining({ text: 'Review ', mode: 'replace' })]) // $ARGUMENTS with no text becomes ''
})

test('a failed sync toasts once per new error, and other sources still work', { options: { repo: REPO, ...LOCAL } }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': 'Review $ARGUMENTS' })
  let stderr = 'fatal: could not read Username'
  on('process.run', ($, e) => ({ value: { exitCode: e.argv.includes('fetch') ? 128 : 0, stdout: '', stderr } as never }))
  await start($)
  await w.clock.settle()
  await start($)
  await w.clock.settle()
  expect(w.toasts).toEqual(['prompts: git fetch failed (128): fatal: could not read Username'])
  stderr = 'fatal: unable to access'
  await start($)
  await w.clock.settle()
  expect(w.toasts).toHaveLength(2)
  await p($, 'review x')
  expect(w.fills.map(f => f.text)).toEqual(['Review x'])
})

test('a SnippetsLab body error prints, display-only, and fills nothing', { options: { snippetslab_folder: 'Prompts' } }, async ($, on) => {
  const w = world(on, {})
  on('mcp.connect', () => ({ value: { isConnected: true, server: 'snippetslab' } }))
  on('mcp.call', ($, e) => ({
    value: e.tool === 'search_snippets'
      ? { content: [{ type: 'text', text: JSON.stringify({ snippets: [{ uuid: 'U1', title: 'Draft' }] }) }], isError: false }
      : { content: [{ type: 'text', text: 'snippet not found' }], isError: true },
  }) as never)
  await start($)
  await w.clock.settle()
  expect(await p($, 'draft')).toEqual({ text: 'draft: snippet not found', isTextDisplayOnly: true })
  expect(w.fills).toEqual([])
})

test('a missing plugin data folder toasts once', { options: { repo: REPO, ...LOCAL } }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': 'Review $ARGUMENTS' }, { isFilled: true }, {})
  on('process.run', () => { throw new Error('must not run git') })
  await start($)
  await w.clock.settle()
  await start($)
  await w.clock.settle()
  expect(w.toasts).toEqual(['prompts: no plugin data folder'])
  await p($, 'review x')
  expect(w.fills.map(f => f.text)).toEqual(['Review x'])
})

test(';;review in a plain prompt is rewritten on send', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': 'Review' })
  await start($)
  await w.clock.settle()
  await send($, 'please ;;review')
  expect(w.submitted).toEqual(['please Review'])
  expect(w.toasts).toEqual([])
})

test('a SnippetsLab trigger awaits its body', { options: { snippetslab_folder: 'Prompts' } }, async ($, on) => {
  const w = world(on, {})
  on('mcp.connect', () => ({ value: { isConnected: true, server: 'snippetslab' } }))
  on('mcp.call', ($, e) => ({
    value: e.tool === 'search_snippets'
      ? { content: [{ type: 'text', text: JSON.stringify({ snippets: [{ uuid: 'U1', title: 'Snip' }, { uuid: 'U2', title: 'Gone' }] }) }], isError: false }
      : e.args.snippet_uuid === 'U1'
        ? { content: [{ type: 'text', text: JSON.stringify({ snippet: { fragments: [{ content: 'S' }] } }) }], isError: false }
        : { content: [{ type: 'text', text: 'snippet not found' }], isError: true },
  }) as never)
  await start($)
  await w.clock.settle()
  await send($, 'x ;;snip')
  await send($, ';;gone and ;;snip')
  expect(w.submitted).toEqual(['x S', ';;gone and S'])
  expect(w.toasts).toEqual(['prompts: ;;gone: snippet not found'])
})

test('a slash command is passed on untouched', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': 'Review' })
  await start($)
  await w.clock.settle()
  await send($, '/foo ;;review ;;nope', { name: 'foo', args: ';;review ;;nope' })
  expect(w.submitted).toEqual(['/foo ;;review ;;nope'])
  expect(w.toasts).toEqual([])
})

test('an unknown ;;name toasts and passes the text on, and a bare ;; is left alone', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': 'Review' })
  await start($)
  await w.clock.settle()
  await send($, 'try ;;nope and ;;review')
  await send($, 'just ;; here')
  expect(w.submitted).toEqual(['try ;;nope and Review', 'just ;; here'])
  expect(w.toasts).toEqual(['prompts: no prompt named ;;nope'])
})

test('unknown ;;names share one toast, ;;----- is not a trigger, and case is ignored', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': '---\ndescription: d\n---\n\nReview the diff\n' })
  await start($)
  await w.clock.settle()
  await send($, ';;a ;;b ;;----- please ;;Review now')
  expect(w.submitted).toEqual([';;a ;;b ;;----- please Review the diff now'])
  expect(w.toasts).toEqual(['prompts: no prompt named ;;a, ;;b'])
})

test("another session's, a task's or another plugin's text is not expanded", { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': 'Review' })
  await start($)
  await w.clock.settle()
  const others = [{ kind: 'peer' }, { kind: 'task-notification' }, { kind: 'channel', server: 'slack' }, { kind: 'plugin', name: 'other' }, { kind: 'a-later-kind' }]
  for (const origin of others) await $.prompt.submit({ text: 'hi ;;review ;;nope', wait: false, origin: origin as never })
  expect(w.submitted).toEqual(others.map(() => 'hi ;;review ;;nope'))
  expect(w.toasts).toEqual([])
  await $.prompt.submit({ text: 'hi ;;review', wait: false, origin: { kind: 'composer' } })
  expect(w.submitted.at(-1)).toBe('hi Review')
})

test('/p save draft with text, then /p draft fills it', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  expect(await p($, 'save draft Look at $ARGUMENTS')).toEqual({ text: 'Saved draft.', isTextDisplayOnly: true })
  await p($, 'draft auth.ts')
  expect(w.fills.map(f => f.text)).toEqual(['Look at auth.ts'])
})

test('/p save slugs the name', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  expect((await p($, 'save My_Draft abc')).text).toBe('Saved my-draft.')
  await p($, 'my-draft')
  expect(w.fills.map(f => f.text)).toEqual(['abc'])
})

test('/p save with no text, even with a draft in the box, or no name, saves nothing', async ($, on) => {
  const w = world(on, {})
  on('prompt.read', () => ({ value: { text: 'a draft', cursor: 7 } }))
  await start($)
  await w.clock.settle()
  expect((await p($, 'save draft')).text).toBe('Usage: /p save <name> <text>')
  expect((await p($, 'save draft   ')).text).toBe('Usage: /p save <name> <text>')
  expect((await p($, 'save')).text).toBe('Usage: /p save <name> <text>')
  expect((await p($, 'list')).text).toBe('No prompts.')
})

test('/p rm draft removes it', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  await p($, 'save draft x')
  expect(await p($, 'rm draft')).toEqual({ text: 'Removed draft.', isTextDisplayOnly: true })
  expect((await p($, 'draft')).text).toBe('No prompt named draft.')
  expect((await p($, 'rm draft')).text).toBe('No scratch prompt named draft.')
})

test('/p sync forces a fetch and rebuilds', { options: { repo: REPO } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  let fetches = 0
  on('process.run', ($, e) => {
    if (e.argv.includes('fetch')) fetches++
    if (e.argv.includes('reset') && fetches > 1) files['/data/library/review.md'] = 'Review'
    return { value: { exitCode: 0, stdout: '', stderr: '' } as never }
  })
  await start($)
  await w.clock.settle()
  expect(fetches).toBe(1)
  expect((await p($, 'sync')).text).toBe('Synced.')
  expect(fetches).toBe(2) // fresh, so only the force fetched
  await p($, 'review')
  expect(w.fills.map(f => f.text)).toEqual(['Review'])
})

// The kit refuses a non-number refresh_hours before the mod loads, so the fallback is tested here.
test('a blank or missing refresh_hours counts as 6', () => {
  expect([undefined, null, '', '  ', 'x', -1].map(refreshHours)).toEqual([6, 6, 6, 6, 6, 6])
  expect([0, '0', 2.5].map(refreshHours)).toEqual([0, 0, 2.5])
})

test('a new sync error toasts once', { options: { repo: REPO } }, async ($, on) => {
  const w = world(on, {})
  on('process.run', ($, e) => ({ value: { exitCode: e.argv.includes('fetch') ? 128 : 0, stdout: '', stderr: 'fatal: no' } as never }))
  await start($)
  await w.clock.settle()
  expect((await p($, 'sync')).text).toBe('Sync failed: git fetch failed (128): fatal: no')
  expect(w.toasts).toEqual(['prompts: git fetch failed (128): fatal: no'])
})

test('/p status lists sources, counts, last sync and errors', { options: { repo: REPO, ...LOCAL, snippetslab_folder: 'Prompts' } }, async ($, on) => {
  const w = world(on, {
    '/prompts/review.md': 'Review',
    '/prompts/list.md': 'A prompt named like a subcommand',
    '/prompts/1/2/3/4/5/6/7/deep.md': 'Too deep',
  })
  on('mcp.connect', () => ({ value: { isConnected: false, server: 'snippetslab', reason: 'unlisted' } }) as never)
  on('process.run', ($, e) => ({ value: { exitCode: e.argv.includes('fetch') ? 128 : 0, stdout: '', stderr: 'fatal: no' } as never }))
  await start($)
  await w.clock.settle()
  await p($, 'save draft x')
  const out = await p($, 'status')
  expect(out.isTextDisplayOnly).toBe(true)
  expect(out.text).toBe([
    'scratch: 1',
    'library: 2',
    'snippetslab: 0',
    'repo (main): last sync never',
    'sync: git fetch failed (128): fatal: no',
    'library: skipped folders past depth 6, first /prompts/1/2/3/4/5/6/7',
    'snippetslab: not connected (unlisted)',
    'list: a reserved name, so /p list cannot reach it; ;;list still works',
  ].join('\n'))
})

for (const [what, stored] of [['repository', { repo: 'https://example.com/old.git', branch: 'main' }], ['branch', { repo: REPO, branch: 'dev' }]] as const) {
  test(`a local copy of another ${what} is not read, and /p status says so`, { options: { repo: REPO } }, async ($, on) => {
    const w = world(on, { '/data/library/old.md': 'Old' }, undefined, undefined, { sync: { lastSync: 1, ...stored } })
    on('process.run', ($, e) => ({ value: { exitCode: e.argv.includes('fetch') ? 128 : 0, stdout: '', stderr: 'fatal: no' } as never }))
    await start($)
    await w.clock.settle()
    expect((await p($, 'old')).text).toBe('No prompt named old.')
    expect((await p($, 'status')).text).toContain('library: the local copy is of another repository or branch; run /p sync')
  })
}

test('a root that cannot be listed shows in /p status', { options: { local_dir: '/typo' } }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': 'Review' })
  await start($)
  await w.clock.settle()
  expect((await p($, 'status')).text).toBe(['scratch: 0', 'library: 0', 'library: cannot read /typo'].join('\n'))
})

test('subcommands ignore case, and /p status flags a reserved alias', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': '---\naliases: [send]\n---\nReview' })
  await start($)
  await w.clock.settle()
  expect((await p($, 'LIST')).text).toBe('review (library)')
  expect((await p($, 'Status')).text).toContain('send: a reserved name, so /p send cannot reach it; ;;send still works')
  expect(w.fills).toEqual([])
})

test('/p list prints every entry, marking shadowed ones', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': '---\ndescription: Review the diff\n---\nReview', '/prompts/x.md': 'X' })
  await start($)
  await w.clock.settle()
  await p($, 'save x mine')
  const out = await p($, 'list')
  expect(out).toEqual({
    text: ['x (scratch)', 'review (library): Review the diff', 'x (library) (shadowed)'].join('\n'),
    isTextDisplayOnly: true,
  })
})

test('/p send review submits with consent and returns at once', { options: LOCAL }, async ($, on) => {
  expect(sendArgs('review', 'Review auth.ts')).toEqual({ text: 'Review auth.ts', asUser: true, consent: 'Typed /p send review' })
  const w = world(on, { '/prompts/review.md': 'Review $ARGUMENTS' })
  await start($)
  await w.clock.settle()
  expect(await p($, 'send review auth.ts')).toEqual({ text: 'Sent review.', isTextDisplayOnly: true })
  await w.clock.settle()
  // The kit's host check refuses a submit from command.run, so the voided call's catch toasts; live, it is sent.
  expect(w.toasts).toEqual([expect.stringMatching(/^prompts: send review: .*prompt\.submit/)])
  expect(w.fills).toEqual([])
  expect((await p($, 'send nope')).text).toBe('No prompt named nope.')
})

test('/p sync with only local_dir rereads it, and a miss rebuilds once', { options: LOCAL }, async ($, on) => {
  const files: Record<string, string> = { '/prompts/review.md': 'Old' }
  const w = world(on, files)
  await start($)
  await w.clock.settle()
  files['/prompts/review.md'] = 'New'
  expect((await p($, 'sync')).text).toBe('Reread the prompts (no repository is set).')
  await p($, 'review')
  files['/prompts/added.md'] = 'Added'
  await p($, 'added')
  expect(w.fills.map(f => f.text)).toEqual(['New', 'Added'])
})

test('/p save refuses a subcommand name', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  expect((await p($, 'save List hello')).text).toBe('list is a /p subcommand, so /p could not reach it. Pick another name.')
  expect((await p($, 'list')).text).toBe('No prompts.')
})

const PANE = {
  plugin: 'prompts',
  component: 'Pane',
  requestId: 'prompts',
  props: { title: 'Prompts', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const
const THREE = {
  '/prompts/review.md': '---\ndescription: Review the diff\n---\nReview',
  '/prompts/plan.md': '---\ndescription: Plan a change\n---\nPlan',
  '/prompts/notes.md': 'Notes',
}
const REVIEW_KEY = 'library:/prompts/review.md'

test('the pane filters by query on every surface', { options: LOCAL }, async ($, on) => {
  const w = world(on, THREE)
  await start($)
  await w.clock.settle()
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.findAll({ type: 'Button', key: `fill:${REVIEW_KEY}` })).toHaveLength(1)
    await ui.input({ key: 'q', text: '', kind: 'change' })
    expect((await ui.findAll({ type: 'Button' })).filter(b => b.key?.startsWith('fill:'))).toHaveLength(3)
    await ui.input({ key: 'q', text: 'rev', kind: 'change' })
    expect((await ui.findAll({ type: 'Button' })).map(b => b.key)).toEqual([`fill:${REVIEW_KEY}`, `send:${REVIEW_KEY}`])
    expect((await ui.find({ type: 'Text', text: /^review/ }))?.text).toContain('Review the diff')
    await ui.unmount()
  }
})

test('Enter fills the first match', { options: LOCAL }, async ($, on) => {
  const w = world(on, THREE)
  await start($)
  await w.clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'q', text: 'pla' })
  expect(w.fills).toEqual([expect.objectContaining({ text: 'Plan', mode: 'replace' })])
  expect(w.closed).toEqual(['prompts'])
  await ui.unmount()
})

test('Fill fills and closes', { options: LOCAL }, async ($, on) => {
  const w = world(on, THREE)
  await start($)
  await w.clock.settle()
  await p($, 'save review mine') // the shadowed library row fills its own body
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `fill:${REVIEW_KEY}` })
  await ui.press({ key: 'fill:scratch:review' })
  expect(w.fills.map(f => f.text)).toEqual(['Review', 'mine'])
  expect(w.closed).toEqual(['prompts', 'prompts'])
  expect(await ui.find({ type: 'Text', text: /shadowed/ })).toBeDefined()
  await ui.unmount()
})

test('Send submits with consent without awaiting', { options: LOCAL }, async ($, on) => {
  const w = world(on, THREE)
  w.hold()
  await start($)
  await w.clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `send:${REVIEW_KEY}` }) // returns although the submit never answers
  // The kit keeps the consent from the hook beneath, so sendArgs carries that assertion.
  expect(sendArgs('review', 'Review', 'Pressed Send on')).toEqual({ text: 'Review', asUser: true, consent: 'Pressed Send on review' })
  expect(w.submitEvents).toEqual([expect.objectContaining({ text: 'Review', origin: expect.objectContaining({ asUser: true }) })])
  expect(w.closed).toEqual(['prompts'])
  expect(w.fills).toEqual([])
  await ui.unmount()
})

test('/p with the pane not placed prints the list and closes the pane', { options: LOCAL }, async ($, on) => {
  const w = world(on, THREE)
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'no-surface' } }) as never)
  await start($)
  await w.clock.settle()
  expect(await p($, '')).toEqual({
    text: ['notes (library)', 'plan (library): Plan a change', 'review (library): Review the diff'].join('\n'),
    isTextDisplayOnly: true,
  })
  expect(w.closed).toEqual(['prompts'])
})

test('/p with the pane placed resets the filter and opens it focused', { options: LOCAL }, async ($, on) => {
  const w = world(on, THREE)
  const opens: unknown[] = []
  on('ui.open', ($, e) => { opens.push(e); return { value: { isPlaced: true } } as never })
  await start($)
  await w.clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'q', text: 'rev', kind: 'change' })
  expect(await p($, '')).toEqual({})
  expect(opens).toEqual([expect.objectContaining({ id: 'prompts', title: 'Prompts', focus: true, closeOnEscape: true })])
  expect(w.closed).toEqual([])
  await ui.unmount()
  const again = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await again.findAll({ type: 'Button' })).filter(b => b.key?.startsWith('fill:'))).toHaveLength(3)
  await again.unmount()
})

test('the filter needs every word, searches source and aliases, ignores case, and Enter on nothing fills nothing', { options: LOCAL }, async ($, on) => {
  const w = world(on, { ...THREE, '/prompts/cr.md': '---\naliases: [codecheck]\n---\nCR' })
  await start($)
  await w.clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const fills = async () => (await ui.findAll({ type: 'Button' })).filter(b => b.key?.startsWith('fill:')).map(b => b.key)
  await ui.input({ key: 'q', text: 'REVIEW diff', kind: 'change' })
  expect(await fills()).toEqual([`fill:${REVIEW_KEY}`])
  await ui.input({ key: 'q', text: 'CodeCheck', kind: 'change' })
  expect(await fills()).toEqual(['fill:library:/prompts/cr.md'])
  await ui.input({ key: 'q', text: 'library plan', kind: 'change' })
  expect(await fills()).toEqual(['fill:library:/prompts/plan.md'])
  await ui.input({ key: 'q', text: '  ' })
  expect(w.fills).toEqual([])
  await ui.unmount()
})

test('a second press while the first runs sends once', { options: LOCAL }, async ($, on) => {
  const w = world(on, THREE)
  w.hold()
  await start($)
  await w.clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await Promise.all([ui.press({ key: `send:${REVIEW_KEY}` }), ui.press({ key: `send:${REVIEW_KEY}` })])
  expect(w.submitEvents).toHaveLength(1)
  await ui.unmount()
})
