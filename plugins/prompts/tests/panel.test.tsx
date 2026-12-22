import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { sendArgs } from '../hooks/core'
import { age } from '../hooks/panel'
import { edit, LOCAL, p, PANE, REPO, start, type, world } from './world'

const FILES = () => ({
  '/prompts/review.md': '---\ndescription: Review the diff\nowner: me\n---\nReview',
  '/prompts/plan.md': '---\ndescription: Plan a change\n---\nPlan',
  '/prompts/land.md': 'Land $ARGUMENTS now',
})
const REVIEW = 'library:/prompts/review.md'
const LAND = 'library:/prompts/land.md'
const BODY = `body:edit:${REVIEW}:0`
const SURFACES = ['desktop', 'terminal'] as const
type Surface = (typeof SURFACES)[number]
type Ui = Awaited<ReturnType<typeof show>>

const show = ($: Engine, surface: Surface = 'desktop', isFocused = true) => $.ui.mount({ ...PANE, props: { ...PANE.props, isFocused }, surface })
const keys = async (ui: Ui) => (await ui.findAll({ type: 'Button' })).map(b => b.key)
const value = async (ui: Ui, key: string) => (await ui.find({ type: 'Input', key }))?.props.value
const says = async (ui: Ui, text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
const typeIn = (ui: Ui, key: string, text: string) => ui.input({ key, text, kind: 'change' })
const bodyBox = async (ui: Ui) => (await ui.findAll({ type: 'Input' })).map(i => i.key).find(k => k?.startsWith('body:'))!

async function begin($: Engine, w: ReturnType<typeof world>) {
  await start($)
  await w.clock.settle()
}

for (const surface of SURFACES) {
  test(`Use fills a plain prompt, closes and counts it, on ${surface}`, { options: LOCAL }, async ($, on) => {
    const w = world(on, FILES())
    await begin($, w)
    const ui = await show($, surface)
    await ui.press({ key: `use:${REVIEW}` })
    await w.clock.settle()
    expect(w.fills).toEqual([expect.objectContaining({ text: 'Review', mode: 'replace' })])
    expect(w.closed).toEqual(['prompts'])
    expect(w.toasts).toEqual([])
    await ui.unmount()
    await p($, '') // the counts are read when the panel opens
    await w.clock.settle()
    const again = await show($, surface)
    expect((await keys(again)).filter(k => k?.startsWith('use:'))).toEqual([`use:${REVIEW}`, `use:${LAND}`, 'use:library:/prompts/plan.md'])
    await again.unmount()
  })

  test(`Use on a prompt with $ARGUMENTS asks for the text first, on ${surface}`, { options: LOCAL }, async ($, on) => {
    const w = world(on, FILES())
    await begin($, w)
    const ui = await show($, surface)
    await ui.press({ key: `use:${LAND}` })
    expect(w.fills).toEqual([])
    expect(await says(ui, /^Land \$ARGUMENTS now$/)).toBe(true)
    await typeIn(ui, `text:${LAND}:0`, '27')
    await w.clock.advance(400)
    expect(await says(ui, /^Land 27 now$/)).toBe(true)
    await ui.press({ key: 'copy' })
    expect(w.copied).toEqual(['Land 27 now'])
    await ui.input({ key: `text:${LAND}:0`, text: '27' })
    expect(w.fills.map(f => f.text)).toEqual(['Land 27 now'])
    await ui.unmount()
  })

  test(`an edit survives closing the panel, on ${surface}`, { options: LOCAL }, async ($, on) => {
    const w = world(on, FILES())
    await begin($, w)
    const ui = await show($, surface)
    await ui.press({ key: `open:${REVIEW}` })
    expect(await value(ui, BODY)).toBe('Review')
    expect(await says(ui, /Not saved yet/)).toBe(false)
    await typeIn(ui, BODY, 'Review twice')
    await w.clock.advance(400)
    expect(await says(ui, /Not saved yet/)).toBe(true)
    await ui.unmount()
    await p($, '')
    const again = await show($, surface)
    expect(await says(again, /^review .*\(Not saved yet\)/)).toBe(true)
    await again.press({ key: `open:${REVIEW}` })
    expect(await value(again, await bodyBox(again))).toBe('Review twice')
    expect(w.files['/prompts/review.md']).toContain('\nReview')
    expect(w.files['/prompts/review.md']).not.toContain('twice')
    await again.press({ key: 'discard' })
    expect(await value(again, await bodyBox(again))).toBe('Review')
    expect(await w.store.get(`edit:${REVIEW}`)).toBeUndefined()
    await again.unmount()
  })

  test(`a redraw while typing loses nothing, on ${surface}`, { options: LOCAL }, async ($, on) => {
    const w = world(on, FILES())
    await begin($, w)
    const ui = await show($, surface)
    await ui.press({ key: `open:${REVIEW}` })
    await typeIn(ui, BODY, 'a')
    await ui.redraw()
    expect(await value(ui, BODY)).toBe('a')
    await typeIn(ui, BODY, 'ab')
    await w.clock.advance(400)
    expect(await value(ui, BODY)).toBe('ab')
    expect(await w.store.get(`edit:${REVIEW}`)).toEqual(expect.objectContaining({ fields: { name: 'review', description: 'Review the diff', body: 'ab' } }))
    await ui.unmount()
  })

  test(`Save writes the file and clears the edit, on ${surface}`, { options: LOCAL }, async ($, on) => {
    const w = world(on, FILES())
    await begin($, w)
    const ui = await show($, surface)
    await ui.press({ key: `open:${REVIEW}` })
    await typeIn(ui, BODY, 'Review it all')
    await ui.press({ key: 'save' })
    await w.clock.settle()
    expect(w.files['/prompts/review.md']).toBe('---\ndescription: Review the diff\nowner: me\n---\nReview it all')
    expect(w.toasts).toEqual(['Saved review.'])
    expect(await says(ui, /Not saved yet/)).toBe(false)
    expect(await w.store.get(`edit:${REVIEW}`)).toBeUndefined()
    await ui.unmount()
    await p($, 'review')
    expect(w.fills.map(f => f.text)).toEqual(['Review it all'])
  })

  test(`a kept clipping of 61 lines comes back whole, and the box empties, on ${surface}`, async ($, on) => {
    const w = world(on, {})
    await begin($, w)
    const text = Array.from({ length: 61 }, (_, i) => `line ${i}`).join('\n')
    const ui = await show($, surface)
    await ui.press({ key: 'tab:clippings' })
    await typeIn(ui, 'new:0', text)
    await w.clock.advance(400)
    expect(await w.store.get('edit:clip')).toBe(text)
    await ui.input({ key: 'new:0', text })
    expect(await value(ui, 'new:1')).toBe('') // another key, or the app keeps what was typed
    expect(await w.store.get('edit:clip')).toBeUndefined()
    expect(await says(ui, /^line 0 \(work, just now\)$/)).toBe(true)
    const open = (await keys(ui)).find(k => k?.startsWith('open:'))!
    await ui.press({ key: open })
    expect(await value(ui, `clip:${open.slice('open:'.length)}`)).toBe(text)
    await ui.press({ key: 'insert' })
    expect(w.fills).toEqual([expect.objectContaining({ text, mode: 'insert' })])
    expect(w.closed).toEqual([])
    await ui.unmount()
  })
}

test('nothing that takes the keyboard comes or goes above the boxes', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($, 'terminal')
  const above = async () => {
    const all = [...(await ui.findAll({ type: 'Button' })), ...(await ui.findAll({ type: 'Input' }))].map(x => x.key)
    const drawn = JSON.stringify(await ui.drawn())
    const at = (k?: string) => drawn.indexOf(JSON.stringify(k))
    return all.filter(k => at(k) < at(BODY)).sort()
  }
  await ui.press({ key: `open:${REVIEW}` })
  const before = await above()
  expect(before).toHaveLength(3) // Back, Name, Description
  await typeIn(ui, BODY, 'mine')
  await w.clock.advance(400)
  expect(await says(ui, /^Not saved yet$/)).toBe(true)
  expect(await above()).toEqual(before)
  w.files['/prompts/review.md'] = 'theirs'
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(await keys(ui)).toContain('mine')
  expect(await above()).toEqual(before)
  await ui.unmount()
})

test('Enter in a prompt box keeps the draft and writes no file', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  on('process.run', () => { throw new Error('must not run git') })
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await ui.input({ key: BODY, text: 'half a thought' })
  await ui.input({ key: `name:edit:${REVIEW}:0`, text: 'renamed' })
  await w.clock.settle()
  expect(w.files).toEqual(FILES())
  expect(await w.store.get(`edit:${REVIEW}`)).toEqual(expect.objectContaining({ fields: { name: 'renamed', description: 'Review the diff', body: 'half a thought' } }))
  expect(w.toasts).toEqual(['Draft kept. Press Save to publish it.', 'Draft kept. Press Save to publish it.'])
  await ui.unmount()
})

test('Use keeps what was in the box as a clipping, but not what a fill put there', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  await type($, w, 'half a thought')
  const ui = await show($)
  await ui.press({ key: `use:${REVIEW}` })
  expect(w.toasts).toEqual(['Kept what was in the box in Clippings.'])
  expect(w.fills.map(f => f.text)).toEqual(['Review'])
  w.setBox('Review')
  await ui.press({ key: 'use:library:/prompts/plan.md' })
  expect(w.toasts).toHaveLength(1)
  await ui.press({ key: 'tab:clippings' })
  expect(await says(ui, /^half a thought \(work/)).toBe(true)
  expect((await keys(ui)).filter(k => k?.startsWith('open:'))).toHaveLength(1)
  await ui.unmount()
})

test('a long fill the box has folded is still the plugin\'s own, until it is edited', { options: LOCAL }, async ($, on) => {
  const long = Array.from({ length: 400 }, (_, i) => `line ${i}`).join('\n')
  const w = world(on, { ...FILES(), '/prompts/long.md': long })
  await begin($, w)
  const folded = 'line 0\nline 1\n[...Truncated text #1 +396 lines...]\nline 398\nline 399'
  for (const [box, isFilled] of [[folded, true], [`${folded} and mine`, false], ['[...Truncated text #1 +400 lines...]', false], [folded.replace('...Truncated text #1 +396 lines...', 'Pasted text #1 +396 lines'), false]] as const) {
    await p($, 'long')
    w.fills.length = 0
    w.setBox(box)
    await p($, 'review')
    expect(w.fills).toHaveLength(isFilled ? 1 : 0)
    w.setBox('')
  }
})

test('Use with a folded paste, an image or over 64 KiB in the box fills nothing and says why', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  for (const [box, why] of [['a [Pasted text #1 +60 lines]', /holds \[Pasted text #1 \+60 lines\]/], ['see [Image #2]', /holds \[Image #2\]/], ['x'.repeat(64 * 1024 + 1), /over 64 KiB/]] as const) {
    w.setBox(box)
    await ui.press({ key: `use:${REVIEW}` })
    expect(w.toasts.at(-1)).toMatch(why)
  }
  expect(w.fills).toEqual([])
  expect(w.closed).toEqual([])
  await ui.unmount()
})

test('Send submits with consent without awaiting, and two presses send once', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  w.hold()
  await begin($, w)
  await type($, w, 'my draft')
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await Promise.all([ui.press({ key: 'send' }), ui.press({ key: 'send' })])
  // The kit keeps the consent from the hook beneath, so sendArgs carries that assertion.
  expect(sendArgs('review', 'Review', 'Pressed Send on')).toEqual({ text: 'Review', asUser: true, consent: 'Pressed Send on review' })
  expect(w.submitEvents).toEqual([expect.objectContaining({ text: 'Review', origin: expect.objectContaining({ asUser: true }) })])
  expect(w.fills).toEqual([])
  expect(w.box()).toBe('my draft')
  await ui.unmount()
})

test('text typed during a save is still there after it', { options: { repo: REPO } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  const g = github(on, files, { 'review.md': 'Review' })
  await begin($, w)
  const ui = await show($)
  const id = 'library:/data/library/review.md'
  await ui.press({ key: `open:${id}` })
  await typeIn(ui, `body:edit:${id}:0`, 'one')
  const release = g.holdPush()
  await ui.press({ key: 'save' }) // returns although the push has not
  await w.clock.settle()
  expect(await says(ui, /^Saving… Approve the signature/)).toBe(true)
  expect(await keys(ui)).not.toContain('save') // so no second save can start
  await typeIn(ui, `body:edit:${id}:0`, 'one two')
  release()
  await w.clock.settle()
  await w.clock.advance(400)
  expect(g.remote['review.md']).toBe('one')
  expect(await value(ui, `body:edit:${id}:0`)).toBe('one two')
  expect(await says(ui, /Not saved yet/)).toBe(true)
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(g.remote['review.md']).toBe('one two') // saved over the new version, with no conflict
  expect(w.toasts).toEqual(['Saved review.', 'Saved review.'])
  await ui.unmount()
})

test('an edit in another session is not overwritten, and mine stays in the box', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await typeIn(ui, BODY, 'mine')
  await w.clock.advance(400)
  const other = { ...((await w.store.get(`edit:${REVIEW}`)) as object), fields: { name: 'review', description: '', body: 'other' } }
  await w.store.set(`edit:${REVIEW}`, other)
  await typeIn(ui, BODY, 'mine too')
  await w.clock.advance(400)
  expect(await says(ui, /^Another session changed this/)).toBe(true)
  expect(await value(ui, BODY)).toBe('mine too')
  expect(await w.store.get(`edit:${REVIEW}`)).toEqual(other)
  await ui.input({ key: BODY, text: 'mine too' })
  expect(w.toasts).toEqual([]) // no 'Draft kept.'
  await ui.press({ key: 'back' })
  await ui.press({ key: `open:${REVIEW}` })
  expect(await value(ui, await bodyBox(ui))).toBe('other')
  await ui.unmount()
})

test('a clipping changed in another session is not overwritten', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  await p($, 'save draft one')
  const ui = await show($)
  await ui.press({ key: 'open:clipping:named-draft' })
  await w.store.set('clip:named-draft', { text: 'theirs', name: 'draft', project: '', createdAt: 1 })
  await typeIn(ui, 'clip:named-draft', 'mine')
  await w.clock.advance(400)
  expect(await says(ui, /^Another session changed this/)).toBe(true)
  expect(await value(ui, 'clip:named-draft')).toBe('mine')
  expect(await w.store.get('clip:named-draft')).toEqual(expect.objectContaining({ text: 'theirs' }))
  await ui.unmount()
})

test('a failed save keeps the edit and shows why', { options: { repo: REPO } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  const g = github(on, files, { 'review.md': 'Review' })
  await begin($, w)
  const ui = await show($)
  const id = 'library:/data/library/review.md'
  await ui.press({ key: `open:${id}` })
  await typeIn(ui, `body:edit:${id}:0`, 'one')
  g.fail('commit', 'error: 1Password:\u0007 agent returned an error')
  await ui.press({ key: 'save' })
  await w.clock.advance(400)
  expect(await says(ui, /^Not saved: git commit failed \(128\): error: 1Password: agent returned an error$/)).toBe(true)
  expect(await value(ui, `body:edit:${id}:0`)).toBe('one')
  expect(await w.store.get(`edit:${id}`)).toBeDefined()
  expect(await keys(ui)).toContain('save')
  await ui.unmount()
})

test('a prompt changed elsewhere offers both, and Keep mine saves over the new version', { options: { repo: REPO } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  const g = github(on, files, { 'review.md': '---\ndescription: d\n---\nReview\n' })
  await begin($, w)
  const ui = await show($)
  const id = 'library:/data/library/review.md'
  await ui.press({ key: `open:${id}` })
  await typeIn(ui, `body:edit:${id}:0`, 'mine')
  g.remote['review.md'] = '---\ndescription: theirs\nowner: x\n---\nTheir body\n'
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(await says(ui, /^This prompt changed in the repository since you opened it\. Your version is safe here and has not been sent\.$/)).toBe(true)
  expect(await says(ui, /Their body/)).toBe(true)
  expect(await value(ui, `body:edit:${id}:0`)).toBe('mine')
  await ui.press({ key: 'mine' })
  await w.clock.settle()
  expect(g.remote['review.md']).toBe('---\ndescription: theirs\nowner: x\n---\nmine\n')
  await ui.unmount()
})

test('Use theirs shows their text even before the next sync', { options: { repo: REPO } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  const g = github(on, files, { 'review.md': 'Review' })
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: 'open:library:/data/library/review.md' })
  await typeIn(ui, await bodyBox(ui), 'mine')
  g.remote['review.md'] = 'theirs'
  await ui.press({ key: 'save' })
  await w.clock.settle()
  await ui.press({ key: 'theirs' })
  expect(files['/data/library/review.md']).toBe('Review')
  expect(await value(ui, await bodyBox(ui))).toBe('theirs')
  await ui.unmount()
})

test('Use theirs drops the edit; a prompt deleted elsewhere can be written again', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await typeIn(ui, BODY, 'mine')
  w.files['/prompts/review.md'] = 'theirs'
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(await says(ui, /changed on disk since/)).toBe(true)
  await ui.press({ key: 'theirs' })
  expect(await value(ui, await bodyBox(ui))).toBe('theirs')
  expect(await w.store.get(`edit:${REVIEW}`)).toBeUndefined()
  await typeIn(ui, await bodyBox(ui), 'mine again')
  delete w.files['/prompts/review.md']
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(await says(ui, /was deleted on disk since/)).toBe(true)
  await ui.press({ key: 'mine' })
  await w.clock.settle()
  expect(w.files['/prompts/review.md']).toBe('mine again')
  await ui.unmount()
})

test('Delete asks first', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await ui.press({ key: 'delete' })
  expect(await says(ui, /^Delete review\?$/)).toBe(true)
  await ui.press({ key: 'delete:no' })
  expect(w.files['/prompts/review.md']).toBeDefined()
  await ui.press({ key: 'delete' })
  await ui.press({ key: 'delete:yes' })
  await w.clock.settle()
  expect(w.files['/prompts/review.md']).toBeUndefined()
  expect(await keys(ui)).toContain(`use:${LAND}`) // back on the list
  expect(await keys(ui)).not.toContain(`use:${REVIEW}`)
  await ui.unmount()
})

test('New prompt refuses an empty, taken or reserved name, readme and an empty body, then saves', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: 'new' })
  await typeIn(ui, 'body:edit:new:0', 'Do it')
  for (const [name, why] of [['', /Type a name/], ['Review', /already a prompt named review/], ['List', /subcommand/], ['README', /never reads a README/]] as const) {
    await typeIn(ui, 'name:edit:new:0', name)
    await ui.press({ key: 'save' })
    await w.clock.settle()
    expect(await says(ui, why)).toBe(true)
  }
  await typeIn(ui, 'name:edit:new:0', 'My Prompt')
  await typeIn(ui, 'body:edit:new:0', ' ')
  await ui.press({ key: 'save' })
  expect(await says(ui, /The prompt is empty/)).toBe(true)
  expect(Object.keys(w.files)).toHaveLength(3)
  await typeIn(ui, 'body:edit:new:0', 'Do it')
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(w.files['/prompts/my-prompt.md']).toBe('Do it\n')
  expect(await w.store.get('edit:new')).toBeUndefined()
  expect(await keys(ui)).toContain('use:library:/prompts/my-prompt.md')
  await ui.unmount()
})

test('with nowhere to save, there is no New prompt', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  const ui = await show($)
  expect(await keys(ui)).toEqual(['tab:prompts', 'tab:clippings', 'sync'])
  await ui.unmount()
})

test('an edit whose prompt is gone can still be opened', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await typeIn(ui, BODY, 'mine')
  await w.clock.advance(400)
  delete w.files['/prompts/review.md']
  await p($, 'sync')
  await ui.press({ key: 'back' })
  expect(await says(ui, /^review: Not saved yet$/)).toBe(true)
  await ui.press({ key: `open:edit:${REVIEW}` })
  expect(await value(ui, await bodyBox(ui))).toBe('mine')
  await ui.press({ key: 'copy' })
  expect(w.copied).toEqual(['mine'])
  await ui.unmount()
})

test('Make it a prompt opens New prompt with the text, and the clipping goes once it is saved', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  await p($, 'save idea Think about it')
  const ui = await show($)
  await ui.press({ key: 'open:clipping:named-idea' })
  await ui.press({ key: 'prompt' })
  expect((await ui.findAll({ type: 'Input' })).map(i => i.props.value)).toEqual(['idea', '', 'Think about it'])
  expect(await w.store.get('clip:named-idea')).toBeDefined()
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(w.files['/prompts/idea.md']).toBe('Think about it\n')
  expect(await w.store.get('clip:named-idea')).toBeUndefined()
  await ui.unmount()
})

test('Make it a prompt leaves an unfinished new prompt alone, and a clipping edited since stays', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  await p($, 'save idea Think')
  const ui = await show($)
  await ui.press({ key: 'new' })
  await typeIn(ui, 'body:edit:new:0', 'unfinished')
  await ui.press({ key: 'back' })
  await ui.press({ key: 'open:clipping:named-idea' })
  await ui.press({ key: 'prompt' })
  expect(await value(ui, await bodyBox(ui))).toBe('unfinished')
  expect(w.toasts).toEqual(['Save or discard the new prompt you started first.'])
  await ui.press({ key: 'discard' })
  await ui.press({ key: 'open:clipping:named-idea' })
  await ui.press({ key: 'prompt' })
  await p($, 'save idea Think again')
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(w.files['/prompts/idea.md']).toBe('Think\n')
  expect(await w.store.get('clip:named-idea')).toEqual(expect.objectContaining({ text: 'Think again' }))
  await ui.unmount()
})

test('a prompt opened again while its save runs stays one draft', { options: { repo: REPO } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  const g = github(on, files, { 'review.md': 'Review' })
  await begin($, w)
  const ui = await show($)
  const id = 'library:/data/library/review.md'
  await ui.press({ key: `open:${id}` })
  await typeIn(ui, await bodyBox(ui), 'one')
  const release = g.holdPush()
  await ui.press({ key: 'save' })
  await w.clock.settle()
  await ui.press({ key: 'back' })
  await ui.press({ key: `open:${id}` })
  await typeIn(ui, await bodyBox(ui), 'one two')
  release()
  await w.clock.settle()
  await w.clock.advance(400)
  expect(await says(ui, /^Another session/)).toBe(false)
  expect(await value(ui, await bodyBox(ui))).toBe('one two')
  expect(await w.store.get(`edit:${id}`)).toEqual(expect.objectContaining({ raw: 'one' }))
  await ui.unmount()
})

test('a conflict still offers both after closing the panel and opening the prompt again', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await typeIn(ui, BODY, 'mine')
  w.files['/prompts/review.md'] = 'theirs'
  await ui.press({ key: 'save' })
  await w.clock.settle()
  await p($, '')
  await ui.press({ key: `open:${REVIEW}` })
  expect(await keys(ui)).toContain('theirs')
  expect(await value(ui, await bodyBox(ui))).toBe('mine')
  await ui.unmount()
})

test('text the store refused survives opening it again, and is stored once it can be', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  await p($, 'save a one')
  const { set } = w.store
  const ui = await show($)
  for (const [open, box, stored] of [[`open:${REVIEW}`, BODY, `edit:${REVIEW}`], ['open:clipping:named-a', 'clip:named-a', 'clip:named-a']] as const) {
    await ui.press({ key: open })
    w.store.set = (async () => { throw new Error('store is full') }) as typeof set
    await typeIn(ui, box, 'mine')
    await w.clock.advance(400)
    expect(w.toasts.at(-1)).toMatch(/could not be kept|was not saved/)
    await ui.press({ key: 'back' })
    await ui.press({ key: open })
    expect(await value(ui, box)).toBe('mine')
    w.store.set = set
    await ui.press({ key: 'back' })
    await ui.press({ key: open })
    expect(JSON.stringify(await w.store.get(stored))).toContain('mine')
    await ui.press({ key: 'back' })
  }
  await ui.unmount()
})

test('Delete leaves a clipping another session has changed', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  await p($, 'save a one')
  const ui = await show($)
  await ui.press({ key: 'open:clipping:named-a' })
  await w.store.set('clip:named-a', { text: 'theirs', name: 'a', project: '', createdAt: 1 })
  await ui.press({ key: 'delete' })
  await ui.press({ key: 'delete:yes' })
  expect(await w.store.get('clip:named-a')).toEqual(expect.objectContaining({ text: 'theirs' }))
  expect(w.toasts.at(-1)).toContain('so it was not deleted')
  await ui.unmount()
})

test('Sync says so each time the same pull fails', { options: { repo: REPO } }, async ($, on) => {
  const w = world(on, {})
  on('process.run', ($, e) => ({ value: { exitCode: e.argv.includes('fetch') ? 128 : 0, stdout: '', stderr: 'fatal: offline' } as never }))
  await begin($, w)
  expect(w.toasts).toHaveLength(1)
  const ui = await show($)
  await ui.press({ key: 'sync' })
  await w.clock.settle()
  expect(w.toasts).toEqual(['git fetch failed (128): fatal: offline', 'git fetch failed (128): fatal: offline'])
  await ui.unmount()
})

test('a failed Delete anyway leaves their text, not the old one, to save', { options: { repo: REPO } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  const g = github(on, files, { 'review.md': 'Review' })
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: 'open:library:/data/library/review.md' })
  g.remote['review.md'] = 'theirs'
  await ui.press({ key: 'delete' })
  await ui.press({ key: 'delete:yes' })
  await w.clock.settle()
  g.fail('commit', 'refused')
  await ui.press({ key: 'mine' })
  await w.clock.settle()
  expect(await says(ui, /^Not deleted: git commit failed/)).toBe(true)
  expect(await value(ui, await bodyBox(ui))).toBe('theirs')
  expect(await says(ui, /Not saved yet/)).toBe(false)
  await ui.unmount()
})

test('the conflict notice goes once a save lands', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await typeIn(ui, BODY, 'mine')
  w.files['/prompts/review.md'] = w.files['/prompts/review.md']!.replace('\nReview', '\ntheirs')
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(await keys(ui)).toContain('theirs')
  await typeIn(ui, BODY, 'theirs')
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(await keys(ui)).not.toContain('theirs')
  await ui.unmount()
})

test('a space typed before a pause stays in a one-line box', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await typeIn(ui, `description:edit:${REVIEW}:0`, 'Look ')
  await w.clock.advance(400)
  expect(await value(ui, `description:edit:${REVIEW}:0`)).toBe('Look ')
  await ui.unmount()
})

test('the new-clipping box is stored again after another session used it', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: 'tab:clippings' })
  await typeIn(ui, 'new:0', 'mine')
  await w.clock.advance(400)
  await w.store.set('edit:clip', 'theirs')
  await typeIn(ui, 'new:0', 'mine too')
  await w.clock.advance(400)
  await typeIn(ui, 'new:0', 'mine three')
  await w.clock.advance(400)
  expect(await w.store.get('edit:clip')).toBe('theirs')
  expect(w.toasts).toEqual([expect.stringMatching(/^Another session is using this box/)])
  await ui.input({ key: 'new:0', text: 'mine three' }) // Keep
  await typeIn(ui, 'new:1', 'a second note')
  await w.clock.advance(400)
  expect(w.toasts).toHaveLength(2) // said again for the next text
  await w.store.delete('edit:clip')
  await typeIn(ui, 'new:1', 'mine four')
  await w.clock.advance(400)
  expect(await w.store.get('edit:clip')).toBe('mine four')
  await ui.unmount()
})

test('a new prompt emptied by hand is no longer the clipping it came from', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  await p($, 'save idea Think')
  const ui = await show($)
  await ui.press({ key: 'open:clipping:named-idea' })
  await ui.press({ key: 'prompt' })
  const body = await bodyBox(ui)
  const name = body.replace('body:', 'name:')
  await typeIn(ui, name, '')
  await typeIn(ui, body, '')
  await typeIn(ui, name, 'other')
  await typeIn(ui, body, 'Something else')
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(w.files['/prompts/other.md']).toBe('Something else\n')
  expect(await w.store.get('clip:named-idea')).toBeDefined()
  await ui.unmount()
})

test('/p keeps text typed while it waited, once, and fills nothing over an image', { options: LOCAL }, async ($, on) => {
  const w = world(on, { ...FILES(), '/prompts/cmd.md': '/jstack:land it' })
  await begin($, w)
  for (const args of ['review', 'send cmd', 'review']) {
    w.setBox('half a thought')
    await p($, args)
  }
  expect(w.toasts).toEqual(['Kept what was in the box in Clippings.'])
  expect((await w.store.keys()).filter(k => k.startsWith('clip:'))).toHaveLength(1)
  expect(w.fills).toHaveLength(3)
  w.setBox('see [Image #1]')
  expect((await p($, 'review')).text).toContain('Not filled')
  expect(w.fills).toHaveLength(3)
  w.setBox('another thought')
  await p($, 'send cmd') // alone: above, 'review' had already kept the text
  expect(w.toasts.filter(t => t.startsWith('Kept'))).toHaveLength(2)
})

test('a clipping is edited, pinned and deleted', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  await p($, 'save a one')
  await p($, 'save b two')
  const ui = await show($)
  await ui.press({ key: 'open:clipping:named-a' })
  await ui.input({ key: 'clip:named-a', text: 'one more' })
  expect(w.toasts).toEqual(['Saved'])
  await ui.input({ key: 'clip:named-a', text: ' ' })
  expect(w.toasts.at(-1)).toBe('There is no text to keep.')
  await ui.press({ key: 'pin' })
  expect(await w.store.get('clip:named-a')).toEqual(expect.objectContaining({ text: 'one more', isPinned: true }))
  await ui.press({ key: 'back' })
  await ui.press({ key: 'tab:clippings' })
  expect((await keys(ui)).filter(k => k?.startsWith('open:'))).toEqual(['open:named-a', 'open:named-b'])
  expect(await says(ui, /^Pinned: a: one more \(work, just now\)$/)).toBe(true)
  await ui.press({ key: 'open:named-a' })
  await ui.press({ key: 'delete' })
  await ui.press({ key: 'delete:yes' })
  expect((await keys(ui)).filter(k => k?.startsWith('open:'))).toEqual(['open:named-b'])
  await ui.unmount()
})

test('the panel says how to reach it while it has no keyboard, in the terminal only', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  for (const [surface, isFocused, expected] of [['terminal', false, true], ['terminal', true, false], ['desktop', false, false]] as const) {
    const ui = await show($, surface, isFocused)
    expect(await says(ui, /^To type here, run \/p/)).toBe(expected)
    await ui.unmount()
  }
})

test('control characters in a body or a clipping still draw, read only, and are used as they are', { options: LOCAL }, async ($, on) => {
  const w = world(on, { '/prompts/bell.md': 'ring \u0007 it' })
  await begin($, w)
  await p($, 'save esc red \u001b[31m')
  for (const surface of SURFACES) {
    const ui = await show($, surface)
    await ui.press({ key: 'open:library:/prompts/bell.md' })
    expect(await ui.findAll({ type: 'Input' })).toEqual([])
    expect(await keys(ui)).toEqual(['back', 'use', 'copy'])
    await ui.press({ key: 'copy' })
    expect(w.copied.at(-1)).toBe('ring \u0007 it')
    await ui.press({ key: 'back' })
    await ui.press({ key: 'open:clipping:named-esc' })
    expect(await ui.findAll({ type: 'Input' })).toEqual([])
    await ui.press({ key: 'copy' })
    expect(w.copied.at(-1)).toBe('red \u001b[31m')
    await ui.press({ key: 'back' })
    await ui.unmount()
  }
})

test('text pasted with control characters keeps the panel drawn and is kept whole', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: 'tab:clippings' })
  await typeIn(ui, 'new:0', 'log \u001b[0m end')
  await ui.redraw()
  expect(await value(ui, 'new:0')).toBe('log  [0m end')
  await ui.input({ key: 'new:0', text: 'log  [0m end' })
  const id = (await keys(ui)).find(k => k?.startsWith('open:'))!.slice('open:'.length)
  expect(await w.store.get(`clip:${id}`)).toEqual(expect.objectContaining({ text: 'log \u001b[0m end' }))
  await ui.unmount()
})

test('the filter matches every word, and Enter uses the first row', { options: LOCAL }, async ($, on) => {
  const w = world(on, { ...FILES(), '/prompts/cr.md': '---\naliases: [codecheck]\n---\nCR' })
  await begin($, w)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await show($, surface as Surface)
    const uses = async () => (await keys(ui)).filter(k => k?.startsWith('use:'))
    await typeIn(ui, 'q', 'REVIEW diff')
    expect(await uses()).toEqual([`use:${REVIEW}`])
    await typeIn(ui, 'q', 'CodeCheck')
    expect(await uses()).toEqual(['use:library:/prompts/cr.md'])
    await typeIn(ui, 'q', '')
    expect(await uses()).toHaveLength(4)
    await ui.unmount()
  }
  const ui = await show($)
  await ui.input({ key: 'q', text: '  ' })
  expect(w.fills).toEqual([])
  await ui.input({ key: 'q', text: 'pla' })
  expect(w.fills.map(f => f.text)).toEqual(['Plan'])
  await ui.unmount()
})

test('/p opens the panel on the list, focused, with the filter empty', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await typeIn(ui, 'q', 'rev')
  await ui.press({ key: `open:${REVIEW}` })
  expect(await p($, '')).toEqual({})
  await w.clock.settle()
  expect(w.opens).toEqual([expect.objectContaining({ id: 'prompts', title: 'Prompts', focus: true, closeOnEscape: true })])
  expect((await keys(ui)).filter(k => k?.startsWith('use:'))).toHaveLength(3)
  await ui.unmount()
})

test('a typed draft still saves with /p save after the panel used it', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  await type($, w, 'mine')
  await edit($, w.box(), 0, w.box().length, '/')
  expect(await p($, 'save x')).toEqual({ text: 'Saved x from your draft (4 characters).', isTextDisplayOnly: true })
})

test('age reads in minutes, hours and days', () => {
  expect([0, 59_999, 60_000, 3_600_000, 90_000_000].map(age)).toEqual(['just now', 'just now', '1 min ago', '1 h ago', '1 d ago'])
})

test('text typed on a new prompt while its save runs is kept on the prompt that now exists', { options: { repo: REPO, folder: 'mine' } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  const g = github(on, files, {})
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: 'new' })
  await typeIn(ui, 'name:edit:new:0', 'idea')
  await typeIn(ui, 'body:edit:new:0', 'one')
  const release = g.holdPush()
  await ui.press({ key: 'save' })
  await w.clock.settle()
  await typeIn(ui, 'body:edit:new:0', 'one two')
  release()
  await w.clock.settle()
  expect(g.remote).toEqual({ 'mine/idea.md': 'one\n' })
  expect(await w.store.get('edit:library:/data/library/mine/idea.md')).toEqual(expect.objectContaining({ raw: 'one\n', fields: { name: 'idea', description: '', body: 'one two' } }))
  await ui.unmount()
})

test('with a repository and a local folder, each prompt is saved where it lives', { options: { repo: REPO, ...LOCAL } }, async ($, on) => {
  const files: Record<string, string> = FILES()
  const w = world(on, files)
  const g = github(on, files, { 'shared.md': 'Shared' })
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await typeIn(ui, await bodyBox(ui), 'private')
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(files['/prompts/review.md']).toContain('private')
  expect(g.remote).toEqual({ 'shared.md': 'Shared' })
  await ui.press({ key: 'back' })
  await ui.press({ key: 'new' })
  await typeIn(ui, 'name:edit:new:0', 'idea')
  await typeIn(ui, 'body:edit:new:0', 'one')
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(g.remote['idea.md']).toBe('one\n')
  expect(files['/prompts/idea.md']).toBeUndefined()
  await ui.unmount()
})

test('Use fills nothing when the store refuses to keep what is in the box', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  w.setBox('half a thought')
  w.store.set = (async () => { throw new Error('store is full') }) as typeof w.store.set
  await ui.press({ key: `use:${REVIEW}` })
  expect(w.fills).toEqual([])
  expect(w.toasts.at(-1)).toMatch(/^Not filled, because .* could not be kept/)
  await ui.unmount()
})

test('Keep leaves the text in the box when it cannot be kept', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: 'tab:clippings' })
  const text = 'x'.repeat(64 * 1024 + 1)
  await typeIn(ui, 'new:0', text)
  await ui.input({ key: 'new:0', text })
  expect(w.toasts.at(-1)).toMatch(/over 64 KiB/)
  await ui.redraw()
  expect(await value(ui, 'new:0')).toBe(text)
  await ui.unmount()
})

test('undoing or saving here never deletes what another session stored', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  const fields = { name: 'x', description: '', body: 'theirs' }
  // An edit typed back to the file's own text
  await ui.press({ key: `open:${REVIEW}` })
  await typeIn(ui, BODY, 'mine')
  await w.clock.advance(400)
  await w.store.set(`edit:${REVIEW}`, { ...((await w.store.get(`edit:${REVIEW}`)) as object), fields })
  await typeIn(ui, BODY, 'Review')
  await w.clock.advance(400)
  expect(await w.store.get(`edit:${REVIEW}`)).toEqual(expect.objectContaining({ fields }))
  // A new prompt saved here
  await ui.press({ key: 'back' })
  await ui.press({ key: 'new' })
  await typeIn(ui, 'name:edit:new:0', 'idea')
  await typeIn(ui, 'body:edit:new:0', 'one')
  await w.clock.advance(400)
  await w.store.set('edit:new', { path: '', raw: '', base: null, fields })
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(w.files['/prompts/idea.md']).toBe('one\n')
  expect(await w.store.get('edit:new')).toEqual(expect.objectContaining({ fields }))
  // The new-clipping box emptied here
  await ui.press({ key: 'tab:clippings' })
  await typeIn(ui, 'new:0', 'mine')
  await w.clock.advance(400)
  await w.store.set('edit:clip', 'theirs')
  await ui.input({ key: 'new:0', text: 'mine' })
  expect(await w.store.get('edit:clip')).toBe('theirs')
  await ui.unmount()
})

test('a clipping opened again before the pause ends still shows what was typed', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  await p($, 'save a one')
  const ui = await show($)
  await ui.press({ key: 'open:clipping:named-a' })
  await typeIn(ui, 'clip:named-a', 'mine')
  await ui.press({ key: 'back' })
  await ui.press({ key: 'open:clipping:named-a' })
  expect(await value(ui, 'clip:named-a')).toBe('mine')
  await ui.press({ key: 'pin' })
  await typeIn(ui, 'clip:named-a', 'mine too')
  await w.clock.advance(400)
  expect(await w.store.get('clip:named-a')).toEqual(expect.objectContaining({ text: 'mine too', isPinned: true }))
  await ui.unmount()
})

test('two writes of one draft do not meet, however slow the store', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  const { set } = w.store
  let release = () => {}
  const held = new Promise<void>(r => { release = r })
  w.store.set = (async (...a: Parameters<typeof set>) => { await held; return set(...a) }) as typeof set
  await typeIn(ui, BODY, 'a')
  await w.clock.advance(400)
  await typeIn(ui, BODY, 'ab')
  await w.clock.advance(400)
  release()
  await w.clock.settle()
  expect(await says(ui, /^Another session/)).toBe(false)
  expect(await w.store.get(`edit:${REVIEW}`)).toEqual(expect.objectContaining({ fields: expect.objectContaining({ body: 'ab' }) }))
  await ui.unmount()
})

test('text typed for $ARGUMENTS stays after a refused fill', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES(), { isFilled: false })
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `use:${LAND}` })
  await typeIn(ui, `text:${LAND}:0`, 'a long answer')
  await ui.input({ key: `text:${LAND}:0`, text: 'a long answer' })
  await ui.redraw()
  expect(await value(ui, `text:${LAND}:0`)).toBe('a long answer')
  await ui.unmount()
})

test('Copy takes what is in the box, not what was last drawn', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await typeIn(ui, BODY, 'mine')
  await w.clock.advance(400)
  await typeIn(ui, BODY, 'mine too')
  await ui.press({ key: 'copy' })
  expect(w.copied).toEqual(['mine too'])
  await ui.unmount()
})

test('Keep mine keeps a name they changed', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  await typeIn(ui, BODY, 'mine')
  w.files['/prompts/review.md'] = '---\nname: renamed\n---\nReview'
  await ui.press({ key: 'save' })
  await w.clock.settle()
  await ui.press({ key: 'mine' })
  await w.clock.settle()
  expect(w.files['/prompts/review.md']).toBe('---\nname: renamed\n---\nmine')
  await ui.unmount()
})

test('a second press of Save asks for no second signature, and the copy has the text after it', { options: { repo: REPO } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  let commits = 0
  const g = github(on, files, { 'review.md': 'Review' }, argv => { if (argv.includes('commit')) commits++ })
  await begin($, w)
  const ui = await show($)
  const id = 'library:/data/library/review.md'
  await ui.press({ key: `open:${id}` })
  await typeIn(ui, `body:edit:${id}:0`, 'one')
  await Promise.all([ui.press({ key: 'save' }), ui.press({ key: 'save' })])
  await w.clock.settle()
  expect(commits).toBe(1)
  expect(g.remote['review.md']).toBe('one')
  await ui.press({ key: 'back' })
  await ui.press({ key: `open:${id}` })
  expect(await value(ui, await bodyBox(ui))).toBe('one')
  await ui.unmount()
})

test('a box opened again while its write is under way shows what was typed', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  await p($, 'save a one')
  const ui = await show($)
  const { set } = w.store
  for (const [open, box] of [[`open:${REVIEW}`, BODY], ['open:clipping:named-a', 'clip:named-a']] as const) {
    await ui.press({ key: open })
    let release = () => {}
    const held = new Promise<void>(r => { release = r })
    w.store.set = (async (...a: Parameters<typeof set>) => { await held; return set(...a) }) as typeof set
    await typeIn(ui, box, 'mine')
    await w.clock.advance(400)
    await ui.press({ key: 'back' })
    const opening = ui.press({ key: open })
    await w.clock.settle()
    release()
    await opening
    expect(await value(ui, box)).toBe('mine')
    w.store.set = set
    await ui.press({ key: 'back' })
  }
  await ui.unmount()
})

test('text typed just before going back is not dropped for another session, unsaid', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  await p($, 'save a one')
  const ui = await show($)
  for (const [open, box, key] of [[`open:${REVIEW}`, BODY, `edit:${REVIEW}`], ['open:clipping:named-a', 'clip:named-a', 'clip:named-a']] as const) {
    await ui.press({ key: open })
    await w.store.set(key, key.startsWith('clip:') ? { text: 'theirs', name: 'a', project: '', createdAt: 1 } : { path: '/prompts/review.md', raw: FILES()['/prompts/review.md'], base: 1, fields: { name: 'review', description: '', body: 'theirs' } })
    await typeIn(ui, box, 'mine')
    await ui.press({ key: 'back' })
    await ui.press({ key: open })
    expect(await value(ui, box)).toBe('mine')
    expect(await says(ui, /^Another session changed this/)).toBe(true)
    await ui.press({ key: 'back' })
    await ui.press({ key: open })
    expect(await value(ui, box)).toBe('theirs') // said, so the next opening shows theirs
    await ui.press({ key: 'back' })
  }
  await ui.unmount()
})

test('a clipping deleted elsewhere still gives back what was typed here', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  await p($, 'save a one')
  const ui = await show($)
  await ui.press({ key: 'open:clipping:named-a' })
  await typeIn(ui, 'clip:named-a', 'mine')
  await p($, 'rm a')
  await w.clock.advance(400)
  await ui.redraw()
  await ui.press({ key: 'copy' })
  expect(w.copied).toEqual(['mine'])
  await ui.unmount()
})

test('a refused Send keeps the text in Clippings', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  w.refuse('blocked by a hook')
  const ui = await show($)
  await ui.press({ key: `use:${LAND}` })
  await typeIn(ui, `text:${LAND}:0`, 'a long answer')
  await ui.press({ key: 'send' })
  await w.clock.settle()
  expect(w.toasts.at(-1)).toMatch(/^send land: .*The text is in Clippings\.$/)
  const kept = await Promise.all((await w.store.keys()).filter(k => k.startsWith('clip:')).map(k => w.store.get(k)))
  expect(kept).toEqual([expect.objectContaining({ text: 'Land a long answer now' })])
  await ui.unmount()
})

test('a save that landed is never called failed, whatever the store does after it', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  await p($, 'save idea Think')
  const ui = await show($)
  await ui.press({ key: 'open:clipping:named-idea' })
  await ui.press({ key: 'prompt' })
  const { delete: remove } = w.store
  w.store.delete = (async (k: string, o: { ifVersion: number }) => { if (k.startsWith('clip:')) throw new Error('locked'); return remove(k, o) }) as typeof remove
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(w.files['/prompts/idea.md']).toBe('Think\n')
  expect(w.toasts[0]).toBe('Saved idea.')
  expect(w.toasts.some(t => t.startsWith('Not saved'))).toBe(false)
  expect(await w.store.get('edit:new')).toBeUndefined()
  await ui.unmount()
})

test('a draft the store refused is not called kept', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:${REVIEW}` })
  w.store.set = (async () => { throw new Error('store is full') }) as typeof w.store.set
  await ui.input({ key: BODY, text: 'mine' })
  expect(w.toasts).toEqual([expect.stringMatching(/^Your edit could not be kept/)])
  await ui.unmount()
})

test("a conflict's buttons wait for another prompt's save", { options: { repo: REPO } }, async ($, on) => {
  const files: Record<string, string> = {}
  const w = world(on, files)
  const g = github(on, files, { 'a.md': 'A', 'b.md': 'B' })
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: 'open:library:/data/library/a.md' })
  await typeIn(ui, await bodyBox(ui), 'mine')
  g.remote['a.md'] = 'theirs'
  await ui.press({ key: 'save' })
  await w.clock.settle()
  await ui.press({ key: 'back' })
  await ui.press({ key: 'open:library:/data/library/b.md' })
  await typeIn(ui, await bodyBox(ui), 'B two')
  const release = g.holdPush()
  await ui.press({ key: 'save' })
  await w.clock.settle()
  await ui.press({ key: 'back' })
  await ui.press({ key: 'open:library:/data/library/a.md' })
  expect(await keys(ui)).not.toContain('mine')
  release()
  await w.clock.settle()
  expect(await keys(ui)).toContain('mine')
  await ui.unmount()
})

test('a failed read of the clippings keeps the list and says so once', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  await p($, 'save a one')
  const { get } = w.store
  w.store.get = (async (k: string, o?: { isVersioned: true }) => { if (k.startsWith('clip:')) throw new Error('locked'); return o ? get(k, o) : get(k) }) as typeof get
  await p($, '')
  await w.clock.settle()
  await p($, '')
  await w.clock.settle()
  expect(w.toasts).toEqual([expect.stringMatching(/^clippings: /)])
  await p($, 'a')
  expect(w.fills.map(f => f.text)).toEqual(['one'])
})

test('Use keeps the box again when another session deleted its clipping', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  w.setBox('half a thought')
  await p($, 'review')
  for (const k of (await w.store.keys()).filter(k => k.startsWith('clip:'))) await w.store.delete(k)
  w.setBox('half a thought')
  await p($, 'plan')
  expect((await w.store.keys()).filter(k => k.startsWith('clip:'))).toHaveLength(1)
})

test('a draft of a repository no longer set is not saved into the private copy', { options: LOCAL }, async ($, on) => {
  const path = '/data/library/x.md'
  const w = world(on, { ...FILES(), [path]: 'X' }, undefined, undefined, { [`edit:library:${path}`]: { path, raw: 'X', base: 1, fields: { name: 'x', description: '', body: 'mine' } } })
  await begin($, w)
  const ui = await show($)
  await ui.press({ key: `open:edit:library:${path}` })
  await ui.press({ key: 'save' })
  await w.clock.settle()
  expect(await says(ui, /^Not saved: this prompt belongs to a repository that is no longer set/)).toBe(true)
  expect(w.files[path]).toBe('X')
  await ui.unmount()
})

// A repository behind the fake git: `remote` holds its files, a reset copies them into the plugin's copy, and a blob is `b:<text>`.
function github(on: Parameters<typeof world>[0], files: Record<string, string>, remote: Record<string, string>, onRun: (argv: readonly string[]) => void = () => {}) {
  let held: Promise<void> | undefined
  let failing: { step: string; stderr: string } | undefined
  let staged: Record<string, string> = {}
  on('process.run', async ($, e) => {
    const argv = e.argv as readonly string[]
    const last = argv.at(-1)!
    onRun(argv)
    const answer = (o: object = {}) => ({ value: { exitCode: 0, stdout: '', stderr: '', ...o } as never })
    if (failing && argv.includes(failing.step)) return answer({ exitCode: 128, stderr: failing.stderr })
    if (argv.includes('reset')) for (const [f, text] of Object.entries(remote)) files[`/data/library/${f}`] = text
    if (argv.includes('commit')) staged = Object.fromEntries(Object.entries(files).filter(([f]) => f.startsWith('/data/save-')).map(([f, text]) => [f.split('/').slice(3).join('/'), text]))
    if (argv.includes('push')) { await held; Object.assign(remote, staged) }
    if (argv.includes('worktree') && argv.includes('remove')) for (const f of Object.keys(files)) if (f.startsWith('/data/save-')) delete files[f]
    if (argv.includes('--verify')) {
      const [commit, path] = [last.slice(0, last.indexOf(':')), last.slice(last.indexOf(':') + 1)]
      const text = commit === 'HEAD' ? files[`/data/library/${path}`] : commit === 'mine' ? staged[path] : remote[path]
      return text === undefined ? answer({ exitCode: 1 }) : answer({ stdout: `b:${text}` })
    }
    if (argv.includes('cat-file')) return answer({ stdout: blobs.get(last.trim()) ?? last.slice(2) })
    if (last === 'FETCH_HEAD' && argv.includes('rev-parse')) return answer({ stdout: 'tip' })
    if (argv.includes('rev-parse')) return answer({ stdout: 'mine' })
    return answer()
  })
  const blobs = new Map<string, string>() // a blob name is trimmed by the caller, so a text's last line break is looked up here
  const watch = new Proxy(remote, { set: (t, k: string, v: string) => { t[k] = v; blobs.set(`b:${v}`.trim(), v); return true } })
  for (const [k, v] of Object.entries(remote)) watch[k] = v
  return {
    remote: watch,
    holdPush: () => { let release = () => {}; held = new Promise<void>(r => { release = r }); return () => { held = undefined; release() } },
    fail: (step: string, stderr: string) => { failing = { step, stderr } },
  }
}
