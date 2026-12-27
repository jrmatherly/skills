import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { LOCAL, p, PANE, start, world } from './world'

const FILES = () => ({ '/prompts/land.md': 'Land $ARGUMENTS now', '/prompts/plan.md': 'Plan', '/prompts/review.md': 'Review' })
const props = { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 9 }, view: {} }
const row = ($: Engine, over: Partial<typeof props> = {}, surface: 'desktop' | 'terminal' = 'desktop') =>
  $.ui.mount({ plugin: 'prompts', component: 'AbovePrompt', props: { ...props, ...over }, surface } as const)
const labels = async (ui: Awaited<ReturnType<typeof row>>) => (await ui.findAll({ type: 'Button' })).map(b => b.props.label)

async function begin($: Engine, w: ReturnType<typeof world>) {
  await start($)
  await w.clock.settle()
}

test('Prompts and Clippings open the panel on their tab', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  await p($, 'save idea Think')
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await row($, {}, surface)
    expect(await labels(ui)).toEqual(['Prompts', 'Clippings 1'])
    const pane = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'clippings' })
    expect(await pane.find({ type: 'Button', key: 'open:named-idea' })).toBeDefined()
    await ui.press({ key: 'prompts' })
    expect(await pane.find({ type: 'Input', key: 'q' })).toBeDefined()
    await pane.unmount()
    await ui.unmount()
  }
  expect(w.opens).toHaveLength(4)
})

test('the four most used follow, and one with $ARGUMENTS opens its text box', { options: LOCAL }, async ($, on) => {
  const w = world(on, { ...FILES(), '/prompts/a.md': 'A', '/prompts/b.md': 'B' }, undefined, undefined, { 'use:land': 9, 'use:review': 5, 'use:gone': 99, 'use:b': 2, 'use:a': 2, 'use:plan': 1 })
  await begin($, w)
  const ui = await row($)
  expect(await labels(ui)).toEqual(['Prompts', 'Clippings 0', 'land…', 'review', 'a', 'b'])
  const drawn = await ui.findAll({ type: 'Svg' })
  expect(drawn.map(s => s.props.alt)).toEqual(await labels(ui))
  expect(String(drawn[1]?.props.source)).toMatch(/>Clippings<\/text>.*>0<\/text>/)
  expect(JSON.stringify(await ui.drawn()).split('"hover":{"display":"flex"}').length - 1).toBe(drawn.length)
  expect(await ui.find({ type: 'Text', text: 'Put the saved prompt land in the box. It asks for your text first.' })).toBeDefined()
  await ui.press({ key: 'top:library:/prompts/review.md' })
  expect(w.fills.map(f => f.text)).toEqual(['Review'])
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'top:library:/prompts/land.md' })
  expect(w.fills).toHaveLength(1)
  expect((await pane.findAll({ type: 'Input' })).map(i => i.props.submitLabel)).toEqual(['Use'])
  await pane.unmount()
  await ui.unmount()
})

test('a used prompt joins the row', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await row($)
  await p($, 'plan')
  await w.clock.settle()
  expect(await labels(ui)).toEqual(['Prompts', 'Clippings 0', 'plan'])
  await ui.unmount()
})

test('a narrow band and long names show fewer buttons', { options: LOCAL }, async ($, on) => {
  const long = 'a-name-that-takes-far-too-much-room-in-a-row-of-buttons'
  const w = world(on, { ...FILES(), [`/prompts/${long}.md`]: 'x' }, undefined, undefined, { [`use:${long}`]: 2, 'use:plan': 1 })
  await begin($, w)
  for (const [bodyColumns, expected] of [[41, []], [42, ['plan']], [79, ['plan']], [120, [long, 'plan']]] as const) {
    const ui = await row($, { bodyColumns })
    expect((await labels(ui)).slice(2)).toEqual([...expected])
    await ui.unmount()
  }
})

test('a survey keeps the band', { options: LOCAL }, async ($, on) => {
  const w = world(on, FILES())
  await begin($, w)
  const ui = await row($, { hasSurvey: true })
  expect(await ui.findAll({ type: 'Button' })).toEqual([])
  await ui.unmount()
})

test('right-click keeps the selection, else the code block, whole and with its project', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  const block = { text: 'const a = 1\nconst b = 2\n', isBlock: true }
  for (const over of [{ selection: { text: 'from the chat\nline 2' }, code: block }, { code: block }]) {
    const menu = await $.ui.mount({ plugin: 'prompts', surface: 'desktop', component: 'ContextMenu', props: over })
    await menu.press({ key: 'clip' })
    await menu.unmount()
  }
  const kept = await Promise.all((await w.store.keys()).filter(k => k.startsWith('clip:')).map(k => w.store.get(k)))
  expect(kept).toEqual([expect.objectContaining({ text: 'from the chat\nline 2', project: 'work' }), expect.objectContaining({ text: block.text, project: 'work' })])
  expect(w.toasts).toEqual(['Saved to clippings.', 'Saved to clippings.'])
})

test('right-click on neither adds no row', async ($, on) => {
  const w = world(on, {})
  await begin($, w)
  for (const over of [{}, { code: { text: 'inline', isBlock: false } }]) {
    const menu = await $.ui.mount({ plugin: 'prompts', surface: 'desktop', component: 'ContextMenu', props: over })
    expect(await menu.findAll({ type: 'Button' })).toEqual([])
    await menu.unmount()
  }
})
