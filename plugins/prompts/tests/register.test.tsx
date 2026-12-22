import { expect, test } from 'claude-code/testing'
import type { PromptEditInput } from 'claude-code'
import { fillReply, isDraft, pickNotice, refreshHours, sendArgs } from '../hooks/core'
import { remember } from '../hooks/register'
import { change, edit, LOCAL, p, PANE, REPO, send, start, type, world } from './world'

test('session.start registers p', async ($, on) => {
  const w = world(on, {})
  await start($)
  expect(w.specs).toContainEqual(expect.objectContaining({ name: 'p', argumentHint: '[name] [text] | list | save | send | rm | sync | status | help', immediate: true }))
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
  expect(out.text).toContain('Copy the text below into the prompt box and press Enter.')
  await w.clock.settle()
  expect(w.submits()).toBe(0)
})

test('fillReply names each cause, and an unanswered fill does not say Not filled', () => {
  const hint = 'Copy the text below into the prompt box and press Enter.'
  expect(fillReply({ isFilled: false, refusal: 'no_composer' }, 'review', 'Review x')).toBe(`Not filled (no_composer). ${hint}\n\n\`\`\`\nReview x\n\`\`\``)
  expect(fillReply({ isFilled: false, refusal: 'dialog' }, 'review', 'Review x')).toBe(`Not filled (dialog). ${hint}\n\n\`\`\`\nReview x\n\`\`\``)
  expect(fillReply({ isFilled: false }, 'review', 'Review x')).toBe(`Not filled. ${hint}\n\n\`\`\`\nReview x\n\`\`\``)
  expect(fillReply({ isFilled: false }, 'x', 'a ```b``` c')).toMatch(/\n\n````\na ```b``` c\n````$/)
  expect(pickNotice({ isFilled: false, refusal: 'dialog' }, 'review', 'Review x')).toBe('Not filled (dialog). Type ;;review in a plain prompt to send it.')
  expect(pickNotice({ isFilled: false, refusal: 'unanswered' }, 'land', '/jstack:land')).toBe('The app did not confirm the fill.')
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
  expect(w.toasts).toEqual(['git fetch failed (128): fatal: could not read Username'])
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
  expect(w.toasts).toEqual(['no plugin data folder'])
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
  expect(w.toasts).toEqual([';;gone: snippet not found'])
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
  expect(w.toasts).toEqual(['no prompt named ;;nope'])
})

test('unknown ;;names share one toast, ;;----- is not a trigger, and case is ignored', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': '---\ndescription: d\n---\n\nReview the diff\n' })
  await start($)
  await w.clock.settle()
  await send($, ';;a ;;b ;;----- please ;;Review now')
  expect(w.submitted).toEqual([';;a ;;b ;;----- please Review the diff now'])
  expect(w.toasts).toEqual(['no prompt named ;;a, ;;b'])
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

test("each of the user's own origins expands ;;name", { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': 'Review' })
  await start($)
  await w.clock.settle()
  const kinds = [undefined, 'composer', 'unclassified', 'bridge', 'sdk', 'scheduled-trigger']
  // The input type requires an origin; undefined stands for a submit the engine left unstamped.
  for (const kind of kinds) await $.prompt.submit({ text: 'hi ;;review', wait: false, origin: (kind ? { kind } : undefined) as never })
  expect(w.submitted).toEqual(kinds.map(() => 'hi Review'))
})

test('/p replies /p failed when its hook throws', async ($, on) => {
  const w = world(on, {}, undefined, undefined, false)
  let isDown = false
  on('store.keys', () => ({ value: [] }))
  on('store.get', () => (isDown ? { deny: 'store down' } : { value: undefined }))
  await start($)
  await w.clock.settle()
  isDown = true
  expect(await p($, 'status')).toEqual({ text: expect.stringMatching(/^\/p failed: .*store down/), isTextDisplayOnly: true })
})

test('failing clippings still load the library, and /p status says why', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': 'Review' }, undefined, undefined, false)
  on('store.keys', () => ({ deny: 'keys down' }))
  on('store.get', () => ({ value: undefined }))
  await start($)
  await w.clock.settle()
  const lines = (await p($, 'status')).text!.split('\n')
  expect(lines.slice(0, 2)).toEqual(['clippings: 0', 'library: 1'])
  expect(lines[2]).toMatch(/^clippings: .*keys down/)
})

test('an empty body fills, sends and expands nothing', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/blank.md': '---\ndescription: d\n---\n' })
  await start($)
  await w.clock.settle()
  expect(await p($, 'blank')).toEqual({ text: 'blank is empty', isTextDisplayOnly: true })
  expect(await p($, 'send blank')).toEqual({ text: 'blank is empty', isTextDisplayOnly: true })
  await send($, 'hi ;;blank')
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'use:library:/prompts/blank.md' })
  await ui.unmount()
  await w.clock.settle()
  expect(w.submitted).toEqual(['hi ;;blank'])
  expect(w.fills).toEqual([])
  expect(w.toasts).toEqual([';;blank is empty', 'blank is empty'])
})

test('a stored sync whose next fetch fails still serves the earlier copy', { options: { repo: REPO } }, async ($, on) => {
  const w = world(on, { '/data/library/review.md': 'Review' }, undefined, undefined, { sync: { lastSync: 1, repo: REPO, branch: 'main' } })
  on('process.run', ($, e) => ({ value: { exitCode: e.argv.includes('fetch') ? 128 : 0, stdout: '', stderr: 'fatal: no' } as never }))
  await start($)
  await w.clock.settle()
  await p($, 'review')
  await send($, 'hi ;;review')
  expect(w.fills.map(f => f.text)).toEqual(['Review'])
  expect(w.submitted).toEqual(['hi Review'])
  expect(w.toasts).toEqual(['git fetch failed (128): fatal: no'])
})

test('a slow first build does not overwrite the rebuild after a sync', { options: { repo: REPO, snippetslab_folder: 'Prompts' } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  let searches = 0
  on('mcp.connect', () => ({ value: { isConnected: true, server: 'snippetslab' } }))
  on('mcp.call', async () => {
    if (searches++ === 0) await held
    return { value: { content: [{ type: 'text', text: JSON.stringify({ snippets: [] }) }], isError: false } } as never
  })
  on('process.run', ($, e) => {
    if (e.argv.includes('reset')) files['/data/library/review.md'] = 'Review'
    return { value: { exitCode: 0, stdout: '', stderr: '' } as never }
  })
  await start($)
  await w.clock.settle()
  release()
  await w.clock.settle()
  await send($, 'hi ;;review')
  expect(w.submitted).toEqual(['hi Review'])
})

test('/p save draft with text, then /p draft fills it', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  expect(await p($, 'save draft Look at $ARGUMENTS')).toEqual({ text: 'Saved draft.', isTextDisplayOnly: true })
  await p($, 'draft auth.ts')
  expect(w.fills.map(f => f.text)).toEqual(['Look at auth.ts'])
})

test('a scratchpad prompt from an earlier version is there from the start', async ($, on) => {
  const w = world(on, {}, undefined, undefined, { 'scratch:draft': 'Look at $ARGUMENTS' })
  await start($)
  await w.clock.settle()
  expect((await p($, 'list')).text).toBe('1 prompt\n\n**clipping** (1)\n- `draft`')
  await p($, 'draft auth.ts')
  expect(w.fills.map(f => f.text)).toEqual(['Look at auth.ts'])
  expect(w.toasts).toEqual([])
})

test('/p save slugs the name', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  expect((await p($, 'save My_Draft abc')).text).toBe('Saved my-draft.')
  await p($, 'my-draft')
  expect(w.fills.map(f => f.text)).toEqual(['abc'])
})

test('folded text is not saved as its marker', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  for (const marker of ['[Pasted text #1 +60 lines]', '[...Truncated text #2 +530 lines...]', '[✦ Team setup guide #3 +40 lines]'])
    expect((await p($, `save x before ${marker} after`)).text).toContain(`Not saved: ${marker} hides part of the text`)
  // A name that can't be used is refused first, or the advice would name it
  expect((await p($, 'save list [Pasted text #1 +60 lines]')).text).toContain('list is a /p subcommand')
  expect((await p($, 'save !!! [Pasted text #1 +60 lines]')).text).toContain('no letters or digits')
  await p($, 'x')
  expect(w.fills).toEqual([])
})

test('/p save with no text and no remembered draft, or no name, saves nothing', async ($, on) => {
  const w = world(on, {})
  w.setBox('a draft') // in the box, but never typed, so not remembered
  await start($)
  await w.clock.settle()
  expect((await p($, 'save draft')).text).toBe('No draft to save. Usage: `/p save <name> [text]`')
  expect((await p($, 'save draft   ')).text).toBe('No draft to save. Usage: `/p save <name> [text]`')
  expect((await p($, 'save')).text).toBe('Usage: `/p save <name> [text]`')
  expect((await p($, 'list')).text).toBe('No prompts.')
})

// Steps are [start, end, inputText] splices on the box; returns what the mod remembers.
function replay(steps: [number, number, string][]): { box: string; mem: string } {
  let text = ''
  let mem = ''
  for (const [start, end, inputText] of steps) {
    const e: PromptEditInput = { origin: { kind: 'composer' }, text, cursor: start, start, end, inputText }
    const after = text.slice(0, start) + inputText + text.slice(end)
    mem = remember(mem, e, after)
    text = after
  }
  return { box: text, mem }
}
const keys = (s: string, at = 0): [number, number, string][] => [...s].map((c, i) => [at + i, at + i, c])

test('remember keeps the draft through each way of replacing it', () => {
  expect(replay([...keys('hello draft'), [0, 11, '/'], ...keys('p save x', 1)]).mem).toBe('hello draft') // select all, type a command
  expect(replay([...keys('hello'), [4, 5, ''], [3, 4, ''], [2, 3, ''], [1, 2, ''], [0, 1, ''], ...keys('/p save x')]).mem).toBe('hello') // backspaced away
  expect(replay([...keys('hello world'), [5, 11, ''], [0, 5, ''], ...keys('/p save x')]).mem).toBe('hello world') // trimmed, then killed in one stroke
  expect(replay([...keys('one\ntwo'), [4, 7, ''], [3, 4, ''], [0, 3, '']]).mem).toBe('one\ntwo') // Ctrl+U line by line
  expect(replay([...keys('hello world'), [6, 11, ''], [0, 6, '']]).mem).toBe('hello world') // Ctrl+W twice
  expect(replay([...keys('hello world'), [7, 11, ''], [3, 7, ''], [0, 3, '']]).mem).toBe('hello world') // backspace in bursts of 4
  expect(replay([...keys('hello world'), [5, 11, ''], [0, 5, '/']]).mem).toBe('hello') // trimmed, then typed over
  expect(replay(keys('/etc/hosts is broken')).mem).toBe('/etc/hosts is broken')
  expect(replay([...keys('keep me'), [0, 7, ''], ...keys('/p save x')]).mem).toBe('keep me')
  expect(replay(keys('/mcp__srv__x arg')).mem).toBe('')
  expect(replay([...keys('fix it'), ...keys('/p save x ', 0)])).toEqual({ box: '/p save x fix it', mem: 'fix it' }) // a command typed before it
  expect(replay([[0, 0, 'a\nb\n/c']]).mem).toBe('a\nb\n/c') // a multi-line paste
  expect([' ', '/p', '/p save x', '/foo:bar baz'].map(isDraft)).toEqual([false, false, false, false])
  expect(['hi', '/etc/hosts', ' /p'].map(isDraft)).toEqual([true, true, true])
})

test('a typed draft, then /p save x typed over it, saves the draft and keeps it', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  await type($, w, 'hello draft')
  await edit($, w.box(), 0, w.box().length, '/')
  await type($, w, 'p save x')
  expect(w.box()).toBe('/p save x')
  expect((await p($, 'save x')).text).toBe('Saved x from your draft (11 characters).')
  expect((await p($, 'save x')).text).toBe('Replaced x from your draft (11 characters).')
  await p($, 'x')
  expect(w.fills.map(f => f.text)).toEqual(['hello draft'])
})

test('a /path draft is remembered; a command typed over it is not', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  await type($, w, '/etc/hosts is broken')
  await edit($, w.box(), 0, w.box().length, '')
  await type($, w, '/p save x')
  expect((await p($, 'save x')).text).toBe('Saved x from your draft (20 characters).')
})

test('the edit hook passes on what the hook beneath answered', async ($, on) => {
  const w = world(on, {})
  w.rewrite({ text: 'REWRITTEN', cursor: 9, decorations: [] })
  await start($)
  await w.clock.settle()
  expect(await edit($, '', 0, 0, 'a')).toEqual({ text: 'REWRITTEN', cursor: 9, decorations: [] })
  expect((await p($, 'save x')).text).toBe('Saved x from your draft (9 characters).')
})

test('a recall, a plugin fill or a clear leaves the memory; dictation and undo set it', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  await change($, 'recalled', 'history')
  await change($, 'filled', 'plugin')
  await change($, 'cleared', 'clear')
  expect((await p($, 'save x')).text).toBe('No draft to save. Usage: `/p save <name> [text]`')
  await change($, 'dictated', 'engine')
  expect((await p($, 'save x')).text).toBe('Saved x from your draft (8 characters).')
  await change($, 'undone', 'undo')
  await change($, '/p save y', 'undo')
  expect((await p($, 'save y')).text).toBe('Saved y from your draft (6 characters).')
})

test('a recall then edited or cleared becomes the memory', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  await change($, 'recalled', 'history')
  await edit($, w.box(), 0, w.box().length, '') // Ctrl+U
  expect((await p($, 'save x')).text).toBe('Saved x from your draft (8 characters).')
})

test('a scheduled, SDK or bridge submit keeps the draft', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  await type($, w, 'mine')
  for (const kind of ['scheduled-trigger', 'sdk', 'bridge']) await $.prompt.submit({ text: 'other', wait: false, origin: { kind } as never })
  expect((await p($, 'save x')).text).toBe('Saved x from your draft (4 characters).')
})

test('a plain submit forgets the draft; a command or a foreign submit does not', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  await type($, w, 'mine')
  await send($, '/p save x', { name: 'p', args: 'save x' })
  await $.prompt.submit({ text: 'other', wait: false, origin: { kind: 'peer' } as never })
  expect((await p($, 'save x')).text).toBe('Saved x from your draft (4 characters).')
  await send($, 'mine')
  expect((await p($, 'save y')).text).toBe('No draft to save. Usage: `/p save <name> [text]`')
})

test('an unclassified or unstamped submit forgets the draft', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  for (const origin of [{ kind: 'unclassified' }, undefined]) {
    await type($, w, 'mine')
    await $.prompt.submit({ text: 'mine', wait: false, origin: origin as never })
    expect((await p($, 'save y')).text).toBe('No draft to save. Usage: `/p save <name> [text]`')
  }
})

test('/p save over an existing name says Replaced', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  expect((await p($, 'save x one')).text).toBe('Saved x.')
  expect((await p($, 'save x two')).text).toBe('Replaced x.')
})

// The kit's plugin root is the folder under test; the declarations lack import.meta.url.
const CHEATSHEET = new URL('../CHEATSHEET.md', (import.meta as unknown as { url: string }).url).pathname

test('/p help reads the cheat sheet from the plugin root, not the hook env', async ($, on) => {
  const w = world(on, { [CHEATSHEET]: '# prompts\n/p help' }, undefined, {})
  await start($)
  await w.clock.settle()
  expect(await p($, 'help')).toEqual({ text: 'cheat sheet\n\n/p help', isTextDisplayOnly: true })
})

test('/p help with no cheat sheet points to the README', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  expect(await p($, 'help')).toEqual({ text: expect.stringContaining('https://github.com/jrmatherly/skills/tree/main/plugins/prompts'), isTextDisplayOnly: true })
})

test('/p rm draft removes it', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  await p($, 'save draft x')
  expect(await p($, 'rm draft')).toEqual({ text: 'Removed draft.', isTextDisplayOnly: true })
  expect((await p($, 'draft')).text).toBe('No prompt named draft.')
  expect((await p($, 'rm draft')).text).toBe('No clipping named draft.')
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

test('with no repository or local folder, /p sync and /p status say how to set one', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  const hint = 'To add your prompts, run /plugin configure prompts@jrmatherly-skills, set repo or local_dir, then start a new session.'
  expect((await p($, 'sync')).text).toBe(`Reread the prompts (no repository is set). ${hint}`)
  expect((await p($, 'status')).text!.split('\n')).toContain(hint)
})

test('with a local folder and no repository, /p sync gives no setup hint', { options: { ...LOCAL } }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': 'Review' })
  await start($)
  await w.clock.settle()
  expect((await p($, 'sync')).text).toBe('Reread the prompts (no repository is set).')
  expect((await p($, 'status')).text).not.toContain('/plugin configure')
})

for (const [what, options] of [['a repository', { repo: REPO }], ['a SnippetsLab folder', { snippetslab_folder: 'Prompts' }]] as const) {
  test(`with only ${what}, /p status gives no setup hint`, { options }, async ($, on) => {
    const w = world(on, {})
    on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '' } as never }))
    on('mcp.connect', () => ({ value: { isConnected: false, server: 'snippetslab', reason: 'unlisted' } }) as never)
    await start($)
    await w.clock.settle()
    expect((await p($, 'status')).text).not.toContain('/plugin configure')
  })
}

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
  expect(w.toasts).toEqual(['git fetch failed (128): fatal: no'])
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
    'clippings: 1',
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
  expect((await p($, 'status')).text).toBe(['clippings: 0', 'library: 0', 'library: cannot read /typo: prompts: $.fs.list: ENOENT'].join('\n'))
})

test('subcommands ignore case, and /p status flags a reserved alias', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/review.md': '---\naliases: [send]\n---\nReview' })
  await start($)
  await w.clock.settle()
  expect((await p($, 'LIST')).text).toBe('1 prompt\n\n**library** (1)\n- `review`')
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
    text: '2 prompts, 1 shadowed\n\n**clipping** (1)\n- `x`\n\n**library** (2)\n- `review`: Review the diff\n- `x` *(shadowed)*',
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
  expect(w.toasts).toEqual([expect.stringMatching(/^send review: .*prompt\.submit/)])
  expect(w.fills).toEqual([])
  expect((await p($, 'send nope')).text).toBe('No prompt named nope.')
})

test('/p send and Send fill a prompt that starts with a slash command instead of sending it', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/land.md': '/jstack:land $ARGUMENTS handoff' })
  await start($)
  await w.clock.settle()
  expect(await p($, 'send land 38')).toEqual({
    text: 'land starts with a slash command, which only runs from the prompt box, so it is there now. Press Enter to run it.',
    isTextDisplayOnly: true,
  })
  expect(w.fills).toEqual([expect.objectContaining({ text: '/jstack:land 38 handoff', mode: 'replace' })])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'use:library:/prompts/land.md' }) // asks for the text first
  await ui.press({ key: 'send' })
  await w.clock.settle()
  expect(w.fills).toHaveLength(2)
  expect(w.submits()).toBe(0)
  expect(w.toasts).toEqual(['land starts with a slash command, which only runs from the prompt box, so it is there now. Press Enter to run it.'])
  await ui.unmount()
})

test('a refused fill of a slash-command prompt never points at ;;name', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/land.md': '/jstack:land $ARGUMENTS handoff' }, { isFilled: false })
  await start($)
  await w.clock.settle()
  expect((await p($, 'send land 38')).text).toBe('Not filled. Copy the text below into the prompt box and press Enter.\n\n```\n/jstack:land 38 handoff\n```')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'use:library:/prompts/land.md' }) // asks for the text first
  await ui.press({ key: 'send' })
  await w.clock.settle()
  expect(w.submits()).toBe(0)
  expect(w.toasts).toEqual(['Not filled. Run /p land to print it, then copy it into the prompt box and press Enter.'])
  await ui.unmount()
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

const THREE = {
  '/prompts/review.md': '---\ndescription: Review the diff\n---\nReview',
  '/prompts/plan.md': '---\ndescription: Plan a change\n---\nPlan',
  '/prompts/notes.md': 'Notes',
}

test('/p with the pane not placed prints the list and closes the pane', { options: LOCAL }, async ($, on) => {
  const w = world(on, THREE)
  w.unplace()
  await start($)
  await w.clock.settle()
  expect(await p($, '')).toEqual({
    text: '3 prompts\n\n**library** (3)\n- `notes`\n- `plan`: Plan a change\n- `review`: Review the diff',
    isTextDisplayOnly: true,
  })
  expect(w.closed).toEqual(['prompts'])
})

test('a folded draft is not saved from memory', async ($, on) => {
  const w = world(on, {})
  await start($)
  await w.clock.settle()
  const marker = '[Pasted text #1]' // no line count
  await edit($, '', 0, 0, marker)
  await edit($, w.box(), 0, w.box().length, '/')
  expect((await p($, 'save x')).text).toContain(`Not saved: ${marker} hides`)
  expect((await p($, 'list')).text).toBe('No prompts.')
})
