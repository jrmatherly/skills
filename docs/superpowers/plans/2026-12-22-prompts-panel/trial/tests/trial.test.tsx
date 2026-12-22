import { expect, test } from 'claude-code/testing'
const PANE = { plugin: 'prompts-trial', component: 'Pane', requestId: 'prompts-trial', props: { title: 'Prompts trial', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } } as const
const engine = (on: any) => {
  const kv = new Map<string, any>(); let t = 0
  on('clock.now', () => ({ value: ++t }))
  on('store.set', (_: any, e: any) => { kv.set(e.key, e.value); return { value: { isSet: true, version: 1 } } })
  on('store.get', (_: any, e: any) => ({ value: { value: kv.get(e.key), version: 1 } }))
  on('store.keys', () => ({ value: [...kv.keys()] }))
  on('ui.invalidate', () => ({ value: undefined }))
  return kv
}
for (const surface of ['desktop', 'terminal'] as const) test(`keep, reopen and edit several lines on ${surface}`, async ($, on) => {
  const kv = engine(on)
  let ui = await $.ui.mount({ ...PANE, surface })
  await ui.press({ key: 'tab:clippings' })
  await ui.unmount(); ui = await $.ui.mount({ ...PANE, surface })
  await ui.input({ key: 'new', text: 'first\nsecond' })
  await ui.unmount(); ui = await $.ui.mount({ ...PANE, surface })
  await ui.press({ key: 'open:clip:1' })
  await ui.unmount(); ui = await $.ui.mount({ ...PANE, surface })
  await ui.input({ key: 'edit:clip:1', text: 'first\nsecond\nthird' })
  expect(kv.get('clip:1')).toBe('first\nsecond\nthird')
  await ui.unmount()
})
test('right-click keeps the selection', async ($, on) => {
  const kv = engine(on)
  const m = await $.ui.mount({ plugin: 'prompts-trial', surface: 'desktop', component: 'ContextMenu', props: { selection: { text: 'from the chat\nline 2' } } })
  await m.press({ key: 'clip' })
  expect([...kv.values()]).toEqual(['from the chat\nline 2'])
  await m.unmount()
})
