import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, RenderPropsOf } from 'claude-code'

const TOOL = 'mcp__jstack__step'
const BAND: RenderPropsOf['AbovePrompt'] = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {} }
function world(on: On, saved = new Map<string, unknown>()) {
  on('store.get', ($, e) => ({ value: saved.get(e.key) }))
  on('store.set', ($, e) => { saved.set(e.key, e.value); return { value: undefined } })
  on('store.keys', () => ({ value: [...saved.keys()] }))
  on('store.delete', ($, e) => { saved.delete(e.key); return { value: undefined } })
  on('session.id', () => ({ value: 'S1' }))
  on('session.start', () => ({ cwd: '/work' }))
  on('command.list', () => ({ value: [] }))
  on('env.get', () => ({ value: undefined }))
  on('session.cwd', () => ({ value: '/work' }))
  on('fs.read', () => { throw new Error('ENOENT') })
  on('classic.SessionStart', () => ({ additionalContext: ['from a hook'] }))
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['below'] }))
  return saved
}

const call = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: TOOL, ...input })
const mount = ($: Engine, surface: 'terminal' | 'desktop', props = BAND) =>
  $.ui.mount({ plugin: 'jstack', surface, component: 'AbovePrompt', props })
const set = ($: Engine) => call($, { op: 'set', playbook: 'Feature', steps: ['Name the shape', 'Write the test', 'Implement'] })
test('session.start registers step upfront', async ($, on) => {
  world(on)
  const specs: unknown[] = []
  on('tool.register', ($, e) => { specs.push(e); return { value: { tool: 'mcp__jstack__' + e.name } } })
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  expect(specs[0]).toMatchObject({ name: 'step', isDeferred: false })
})
test('set, done and skip draw the row on both surfaces, and the list stays out of the store', async ($, on) => {
  const saved = world(on)
  const first = await set($)
  expect(first.result).toBe('Feature\n1. [ ] Name the shape\n2. [ ] Write the test\n3. [ ] Implement')
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await mount($, surface)
    if (surface === 'terminal') expect(await ui.find({ type: 'Text', text: 'Feature · step 1/3 · 0 done: Name the shape' })).toBeDefined()
    else {
      expect((await ui.find({ type: 'Svg' }))?.props.alt).toBe('Feature: step 1 of 3')
      expect(await ui.find({ type: 'Text', text: 'Name the shape' })).toBeDefined()
    }
    expect(await ui.find({ type: 'Text', text: 'below' })).toBeDefined()
    await ui.unmount()
  }
  await call($, { op: 'done', index: 1 })
  const skipped = await call($, { op: 'skip', index: 2, reason: 'covered by the existing suite' })
  expect(skipped.result).toContain('2. [-] Write the test (skip: covered by the existing suite)')
  const ui = await mount($, 'terminal')
  expect(await ui.find({ type: 'Text', text: 'Feature · step 3/3 · 1 done: Implement' })).toBeDefined()
  // Two of three closed: 29.3 of the gauge's 44
  expect(String((await (await mount($, 'desktop')).find({ type: 'Svg' }))?.props.source)).toMatch(/width="29.3".*>3\/3<\/text>/)
  await ui.unmount()
  expect([...saved.keys()]).toEqual([])
})
test('parallel done calls both land', async ($, on) => {
  world(on)
  await set($)
  await Promise.all([call($, { op: 'done', index: 1 }), call($, { op: 'done', index: 2 })])
  expect((await call($, { op: 'show' })).result).toBe('Feature\n1. [x] Name the shape\n2. [x] Write the test\n3. [ ] Implement')
})
test('an empty list draws nothing and the band below stays', async ($, on) => {
  world(on)
  const ui = await mount($, 'terminal')
  expect(await ui.find({ type: 'Text', text: /Feature/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'below' })).toBeDefined()
})
test('a long row is cut to bodyColumns', async ($, on) => {
  world(on)
  await call($, { op: 'set', playbook: 'Feature', steps: ['x'.repeat(200)] })
  const ui = await mount($, 'terminal', { ...BAND, bodyColumns: 40 })
  const row = await ui.find({ type: 'Text', text: /^Feature/ })
  expect(row?.text.length).toBe(40)
})
test('a bad op returns the help string', async ($, on) => {
  world(on)
  const out = await call($, { op: 'finish' })
  expect(out.result).toBe('step: unknown op "finish"; valid ops: set (playbook, steps), done (index), skip (index, reason), add (text), show')
})
test('set with no usable steps is refused', async ($, on) => {
  world(on)
  await set($)
  const refused = 'step: set needs playbook (string) and steps (non-empty string array)'
  expect((await call($, { op: 'set', playbook: 'Bug fix', steps: [1, ''] })).result).toBe(refused)
  expect((await call($, { op: 'set', playbook: 'Bug fix', steps: ['Reproduce', 1] })).result).toBe(refused)
  expect((await call($, { op: 'show' })).result).toContain('Feature')
})
test('an index outside the list is refused and nothing changes', async ($, on) => {
  world(on)
  expect((await call($, { op: 'done', index: 1 })).result).toBe('step: no list yet; call set first')
  await set($)
  expect((await call($, { op: 'done', index: 7 })).result).toBe('step: done needs index between 1 and 3')
  expect((await call($, { op: 'skip', index: 2 })).result).toBe('step: skip needs reason (string)')
  expect((await call($, { op: 'show' })).result).toContain('1. [ ] Name the shape')
})
test('a subagent call never touches the main list', async ($, on) => {
  world(on)
  await set($)
  const out = await call($, { op: 'done', index: 1, agentId: 'agent-7' })
  expect(out.result).toBe('step: ignored; the band shows the main session only, keep your own todolist')
  expect((await call($, { op: 'show' })).result).toContain('1. [ ] Name the shape')
})
test('the band yields to a survey', async ($, on) => {
  world(on)
  await set($)
  const ui = await mount($, 'terminal', { ...BAND, hasSurvey: true })
  expect(await ui.find({ type: 'Text', text: /Feature/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'below' })).toBeDefined()
})
test('add appends a step and moves current onto it', async ($, on) => {
  world(on)
  await call($, { op: 'set', playbook: 'Feature', steps: ['Only'] })
  await call($, { op: 'done', index: 1 })
  expect((await call($, { op: 'add', text: 'One more' })).result).toBe('Feature\n1. [x] Only\n2. [ ] One more')
  const ui = await mount($, 'terminal')
  expect(await ui.find({ type: 'Text', text: 'Feature · step 2/2 · 1 done: One more' })).toBeDefined()
})
test('a set and a done in one turn answer what they did', async ($, on) => {
  world(on)
  const [, done] = await Promise.all([set($), call($, { op: 'done', index: 1 })])
  const shown = (await call($, { op: 'show' })).result as string
  expect(shown.includes('1. [x] Name the shape')).toBe((done.result as string).includes('1. [x] Name the shape'))
})
test('a long row with wide characters is cut at a code point', async ($, on) => {
  world(on)
  await call($, { op: 'set', playbook: 'Feature', steps: ['🐛'.repeat(60)] })
  const ui = await mount($, 'terminal', { ...BAND, bodyColumns: 31 })
  const row = await ui.find({ type: 'Text', text: /^Feature/ })
  expect(row?.text.endsWith('🐛…')).toBe(true)
})
test('a row that fits in bodyColumns code points is not cut', async ($, on) => {
  world(on)
  await call($, { op: 'set', playbook: 'F', steps: ['🐛'.repeat(7)] })
  const ui = await mount($, 'terminal', { ...BAND, bodyColumns: 30 })
  const row = await ui.find({ type: 'Text', text: /^F/ })
  expect(row?.text).toBe('F · step 1/1 · 0 done: ' + '🐛'.repeat(7))
})
test('the list is kept with the conversation', async ($, on) => {
  world(on)
  const writes: unknown[] = []
  on('state.set', ($, e, next) => { writes.push(e); return next(e) })
  await set($)
  expect(writes[0]).toMatchObject({ plugin: 'jstack', key: 'board', lasts: 'transcript' })
})
test('a kept value of another shape draws nothing, and a new list replaces it', async ($, on) => {
  world(on)
  let isBad = true
  on('state.get', ($, e, next) => (isBad && e.key === 'board' ? { value: { value: { playbook: 'Bug fix', steps: [{ text: 'Fix', state: 'later' as never }], current: 0 }, version: 0 } } : next(e)))
  const ui = await mount($, 'terminal')
  expect(await ui.find({ type: 'Text', text: /Bug fix/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'below' })).toBeDefined()
  await ui.unmount()
  expect((await call($, { op: 'done', index: 1 })).result).toBe('step: no list yet; call set first')
  isBad = false
  expect((await set($)).result).toContain('Feature')
})
test('a compaction tells the model the list as it stands, after what other hooks add', async ($, on) => {
  world(on)
  expect((await $.classic.SessionStart({ source: 'compact' })).additionalContext).toEqual(['from a hook'])
  await set($)
  await call($, { op: 'done', index: 1 })
  const { additionalContext } = await $.classic.SessionStart({ source: 'compact' })
  expect(additionalContext?.[0]).toBe('from a hook')
  expect(additionalContext?.[1]).toContain('1. [x] Name the shape\n2. [ ] Write the test')
  expect((await $.classic.SessionStart({ source: 'compact', agent_id: 'a1' })).additionalContext).toEqual(['from a hook'])
})
test('control characters and line breaks in a step become one space, so the band still draws', async ($, on) => {
  world(on)
  await call($, { op: 'set', playbook: 'Fea\u0007ture', steps: ['a\u001b[31mred\r\n\tb', 'Next'] })
  await call($, { op: 'skip', index: 2, reason: 'not\u009bneeded' })
  expect((await call($, { op: 'show' })).result).toBe('Fea ture\n1. [ ] a [31mred b\n2. [-] Next (skip: not needed)')
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await mount($, surface)
    expect(await ui.find({ type: 'Text', text: surface === 'terminal' ? 'Fea ture · step 1/2 · 0 done: a [31mred b' : 'a [31mred b' })).toBeDefined()
    await ui.unmount()
  }
})
test('an added step is cleaned too', async ($, on) => {
  world(on)
  await call($, { op: 'set', playbook: 'F', steps: ['One'] })
  await call($, { op: 'add', text: 'a\u0007b' })
  expect((await call($, { op: 'show' })).result).toBe('F\n1. [ ] One\n2. [ ] a b')
})
test('session.start clears the lists an older build stored, and nothing else', async ($, on) => {
  const saved = world(on, new Map<string, unknown>([['steps:S1', {}], ['steps:S2', {}], ['details', true]]))
  on('tool.register', ($, e) => ({ value: { tool: 'mcp__jstack__' + e.name } }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  expect([...saved.keys()]).toEqual(['details'])
})
test('in Desktop the step row stands apart from the band below it', async ($, on) => {
  world(on)
  await set($)
  type Drawn = { props?: Record<string, unknown>; children?: Drawn[] }
  const holder = (n: Drawn): Drawn | undefined => (n.children?.some(c => c.props?.key === 'step-row') ? n : n.children?.map(holder).find(Boolean))
  const root = JSON.parse(JSON.stringify(await (await mount($, 'desktop')).drawn())) as Drawn
  expect(holder(root)?.props?.gap).toBe('sm')
})
