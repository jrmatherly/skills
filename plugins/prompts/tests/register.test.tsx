import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, PromptFillInput, PromptFillResult } from 'claude-code'
import { fillReply } from '../hooks/register'

const REPO = 'https://example.com/prompts.git'

// The world beneath the mod: a store, a clock, a plugin data folder and a file tree the test can change.
function world(on: On, files: Record<string, string>, fill: PromptFillResult = { isFilled: true }, env: Record<string, string> = { CLAUDE_PLUGIN_DATA: '/data' }) {
  mock.store(on)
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
    const names = Object.keys(files).filter(p => p.startsWith(dir)).map(p => p.slice(dir.length))
    if (!names.length) return { deny: 'ENOENT' } as never
    return { value: names.map(name => ({ name, kind: 'file' as const, size: files[dir + name]!.length, mtimeMs: 0, isLink: false })) }
  })
  on('fs.read', ($, e) => (e.path in files ? { value: files[e.path]! } : ({ deny: 'ENOENT' } as never)))
  on('prompt.fill', ($, e) => { fills.push(e); return fill })
  on('prompt.submit', ($, e) => { submitted.push(e.text); return { text: e.text } })
  on('ui.toast', ($, e) => { toasts.push(e.text ?? ''); return { value: undefined } })
  return { clock, fills, toasts, specs, submitted, submits: () => submitted.length }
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
