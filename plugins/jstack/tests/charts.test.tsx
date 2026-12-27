import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, RenderPropsOf } from 'claude-code'

const BAND: RenderPropsOf['AbovePrompt'] = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 160, scroll: { offset: 0, bodyRows: 10 }, view: {} }
const START = 'The charts start with the first reply.'
function world(on: On) {
  const w = { percent: 18 as number | undefined, panes: [] as string[], canPlace: true, isShown: true, panesDown: false, toasts: [] as string[], opened: 0, kept: [] as unknown[] }
  mock.env(on, { HOME: '/home/u' })
  mock.store(on)
  mock.clock(on)
  on('session.id', () => ({ value: 'S1' }))
  on('session.start', () => ({ cwd: '/home/u' }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('session.cwd', () => ({ value: '/home/u' }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1_000_000, ...(w.percent === undefined ? {} : { percent: w.percent, tokens: w.percent * 10_000 }) }, rateLimits: [] } }))
  on('tool.register', ($, e) => ({ value: { tool: 'mcp__jstack__' + e.name } }))
  on('command.list', () => ({ value: [] }))
  on('fs.read', () => ({ deny: 'missing' }) as never)
  on('fs.exists', () => ({ value: false }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.panes', () => w.panesDown ? ({ deny: 'refused' } as never) : ({ value: w.panes.map(id => ({ id, isShown: w.isShown })) }) as never)
  on('ui.open', ($, e) => { w.opened++; w.panes.push(e.id); return { value: { isPlaced: w.canPlace } } as never })
  on('ui.toast', ($, e) => { w.toasts.push(e.text); return { value: undefined } })
  on('ui.close', ($, e) => { w.panes = w.panes.filter(id => id !== e.id); return { value: undefined } })
  on('state.set', { plugin: 'jstack', key: 'charts' }, ($, e, next) => { w.kept.push(e.lasts); return next(e) })
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['below'] }))
  return w
}
const start = ($: Engine) => $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/home/u' })
const turn = ($: Engine, extra: Record<string, unknown> = {}) =>
  $.turn.complete({ answer: '', durationMs: 1000, isAborted: false, reason: 'answer', turnId: 't1', usage: { model: 'claude-opus-5-5', input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 3000, cache_creation_input_tokens: 500 }, ...extra } as never)
const pane = ($: Engine, surface: 'terminal' | 'desktop') => $.ui.mount({ plugin: 'jstack', surface, component: 'Pane', requestId: 'jstack-charts', props: {} as never })
const lines = async (ui: { findAll: (q: { type: string }) => Promise<{ text: string }[]> }) => (await ui.findAll({ type: 'Text' })).map(t => t.text)
const sources = async (ui: { findAll: (q: { type: string }) => Promise<{ props: Record<string, unknown> }[]> }) => (await ui.findAll({ type: 'Svg' })).map(s => String(s.props.source))

test('the Charts button opens the panel, and a second press closes it', async ($, on) => {
  const w = world(on)
  await start($)
  const band = await $.ui.mount({ plugin: 'jstack', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  await band.press({ key: 'charts' })
  expect(w.panes).toEqual(['jstack-charts'])
  await band.press({ key: 'charts' })
  expect(w.panes).toEqual([])
})
test('a press while the panel is behind another one brings it to the front', async ($, on) => {
  const w = world(on)
  await start($)
  const band = await $.ui.mount({ plugin: 'jstack', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  await band.press({ key: 'charts' })
  w.isShown = false
  await band.press({ key: 'charts' })
  expect(w.opened).toBe(2)
  expect(w.panes).toEqual(['jstack-charts'])
})
test('where no panel can be drawn the button says so and leaves none waiting', async ($, on) => {
  const w = world(on)
  w.canPlace = false
  await start($)
  const band = await $.ui.mount({ plugin: 'jstack', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  await band.press({ key: 'charts' })
  expect(w.panes).toEqual([])
  expect(w.toasts).toEqual(['the charts cannot be shown here'])
})
test('a Charts press that fails says why', async ($, on) => {
  const w = world(on)
  w.panesDown = true
  await start($)
  const band = await $.ui.mount({ plugin: 'jstack', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  await band.press({ key: 'charts' })
  expect(w.toasts.length).toBe(1)
  expect(w.toasts[0]).toMatch(/^could not open or close the charts: \S/)
})
test('during the first turn the panel draws the context so far', async ($, on) => {
  world(on)
  await start($)
  const ui = await pane($, 'desktop')
  expect((await lines(ui)).slice(0, 2)).toEqual(['Context so far', '18% full'])
  expect((await sources(ui))[0]).toContain('So far: 18%')
})
test('before any reading the panel says when it starts', async ($, on) => {
  world(on).percent = undefined
  await start($)
  expect(await lines(await pane($, 'desktop'))).toEqual([START])
})
test('the terminal lists each turn and each model, and adds up the turns of one model', async ($, on) => {
  const w = world(on)
  await start($)
  await turn($)
  w.percent = 63
  await turn($)
  const drawn = await lines(await pane($, 'terminal'))
  expect(drawn).toContain('63% full at the last turn: 630.0k of 1.0M tokens')
  expect(drawn).toContain('18% 63%')
  expect(drawn).toContain('opus-5-5: 3.0k new, 400 out, 6.0k cached')
})
test('a subagent adds its tokens under its own model, and no context reading', async ($, on) => {
  world(on)
  await start($)
  await turn($)
  await turn($, { agentId: 'a1', usage: { model: 'us.anthropic.claude-sonnet-5-5-v1', input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } })
  await turn($, { agentId: 'a2', usage: { model: 'claude-fable-5-2', input_tokens: 9000, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } })
  const drawn = await lines(await pane($, 'terminal'))
  expect(drawn).toContain('18%')
  // The model with the most tokens comes first
  expect(drawn.slice(-3)).toEqual(['fable-5-2: 9.0k new, 1 out, 0 cached', 'opus-5-5: 1.5k new, 200 out, 3.0k cached', 'sonnet-5-5-v1: 10 new, 20 out, 0 cached'])
})
test('an interrupted turn with no usage still counts its context, and one with neither changes nothing', async ($, on) => {
  const w = world(on)
  await start($)
  await turn($, { usage: undefined })
  w.percent = undefined
  await turn($, { usage: undefined })
  expect(w.kept.length).toBe(1)
  expect(await lines(await pane($, 'terminal'))).toContain('18%')
})
test('the panel open during a turn draws the new bar when it ends', async ($, on) => {
  const w = world(on)
  await start($)
  await turn($)
  const ui = await pane($, 'desktop')
  expect((await sources(ui))[0]).toContain('Latest turn: 18%')
  w.percent = 40
  await turn($)
  const [context] = await sources(ui)
  expect(context).toContain('Latest turn: 40%')
  expect(context).toContain('1 turn ago: 18%')
})
test('desktop draws both charts, with a model name that is markup escaped', async ($, on) => {
  world(on)
  await start($)
  await turn($, { usage: { model: '<b>&"x', input_tokens: 1, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } })
  const [context, models] = await sources(await pane($, 'desktop'))
  expect(context!.startsWith('<svg')).toBe(true)
  expect(models).toContain('&#60;b&#62;')
  expect(models!.includes('<b>')).toBe(false)
  expect((context! + models!).includes('NaN')).toBe(false)
})
test('forty turns draw forty bars inside the drawing, taller as the context fills, and each figure under its own heading', async ($, on) => {
  const w = world(on)
  await start($)
  for (let i = 1; i <= 40; i++) {
    w.percent = i * 2
    await turn($)
  }
  const [context, models] = await sources(await pane($, 'desktop'))
  const bars = [...context!.matchAll(/class="b" d="M([\d.]+) [\d.]+V([\d.]+)/g)].map(b => ({ x: Number(b[1]), top: Number(b[2]) }))
  expect(bars.length).toBe(40)
  expect(bars.every((b, i) => i === 0 || (b.x > bars[i - 1]!.x && b.top < bars[i - 1]!.top))).toBe(true)
  expect(bars.at(-1)!.x < 560).toBe(true)
  for (const figure of ['60,000 new input', '8,000 output', '120,000 cached input']) expect(models).toContain(`opus-5-5: ${figure} tokens`)
})
test('a model name with a control character still draws, and a date is left off the label', async ($, on) => {
  world(on)
  await start($)
  const spent = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
  await turn($, { usage: { model: 'claude-a\u0007b', ...spent } })
  await turn($, { usage: { model: 'claude-haiku-4-5-20251001', ...spent } })
  expect(await lines(await pane($, 'terminal'))).toContain('a b: 1 new, 1 out, 0 cached')
  const [, models] = await sources(await pane($, 'desktop'))
  expect(models).toContain('>haiku-4-5</text>')
  expect(models).toContain('<title>haiku-4-5-20251001: ')
})
test('with a context reading and no tokens yet, only the context chart draws', async ($, on) => {
  world(on)
  await start($)
  await turn($, { usage: undefined })
  const ui = await pane($, 'desktop')
  expect((await sources(ui)).length).toBe(1)
  expect((await lines(ui)).some(l => l.startsWith('Tokens by model'))).toBe(false)
  expect((await ui.find({ type: 'Svg' }))?.props.isInteractive).toBe(true)
  // Without a height Desktop squeezes an interactive drawing into 150 px
  expect((await ui.find({ type: 'Svg' }))?.props.height).toBe(212)
})
test('the figures are kept with the conversation, for the last 40 turns', async ($, on) => {
  const w = world(on)
  await start($)
  for (let i = 1; i <= 41; i++) {
    w.percent = i
    await turn($)
  }
  expect(w.kept.every(k => k === 'transcript')).toBe(true)
  const shown = (await lines(await pane($, 'terminal'))).find(l => l.startsWith('2% 3%'))
  expect(shown?.split(' ').length).toBe(40)
})
