import type { EngineInterface, Register } from 'claude-code'

// Throwaway: it answers "how does this behave in the Desktop window?" and nothing else. Its prompts are samples and nothing reaches git.
type Clip = { id: string; text: string }
const PANE = 'prompts-trial'
const PROMPTS = Array.from({ length: 19 }, (_, i) => ({ name: `sample-${i + 1}`, body: `Sample prompt ${i + 1}.\n\nSecond paragraph.` }))
let clips: Clip[] = []
let tab: 'prompts' | 'clippings' = 'prompts'
let open = ''
let typed = ''

const redraw = ($: EngineInterface) => $.ui.invalidate('ui.render')
const title = (t: string) => (t.trim().split('\n')[0] ?? '').replace(/\p{Cc}/gu, ' ').slice(0, 50) || '(blank)'
async function load($: EngineInterface) {
  const keys = (await $.store.keys()).filter(k => k.startsWith('clip:')).sort().reverse()
  clips = await Promise.all(keys.map(async id => ({ id, text: String(await $.store.get(id)) })))
  redraw($)
}
async function add($: EngineInterface, text: string) {
  if (!text.trim()) return
  await $.store.set(`clip:${await $.clock.now()}`, text)
  await load($)
}
async function show($: EngineInterface, to: typeof tab) {
  tab = to
  open = ''
  await load($)
  await $.ui.open({ id: PANE, title: 'Prompts trial', focus: true, closeOnEscape: true })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'ptrial', description: 'Open the prompts panel trial', immediate: true })
    await load($)
    return next(e)
  })
  on('command.run', { command: 'ptrial' }, async $ => {
    await show($, 'prompts')
    return {}
  })
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Button } = $.ui.resolve(e)
    return (
      <Box flexDirection="row" gap={1}>
        <Button key="prompts" onPress={() => show($, 'prompts')}>Prompts</Button>
        <Button key="clippings" onPress={() => show($, 'clippings')}>{`Clippings ${clips.length}`}</Button>
        <Button key="fill" plain onPress={() => $.prompt.fill({ text: PROMPTS[0]!.body, mode: 'replace' })}>sample-1</Button>
      </Box>
    )
  })
  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    const text = e.props.selection?.text ?? e.props.code?.text
    if (!text) return next(e)
    const { Button } = $.ui.resolve(e)
    return <Button key="clip" onPress={() => add($, text)}>Save to clippings</Button>
  })
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Input, Text } = $.ui.resolve(e)
    const go = (to: typeof tab, id = '') => () => { tab = to; open = id; typed = ''; redraw($) }
    const clip = clips.find(c => c.id === open)
    const body = clip?.text ?? PROMPTS.find(p => p.name === open)?.body
    if (body !== undefined) return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" gap={1}><Button key="back" onPress={go(tab)}>Back</Button><Text bold>{clip ? title(body) : open}</Text></Box>
        <Input key={`edit:${open}`} autoFocus rows={12} value={body} submitLabel="save" onInput={v => { typed = v }}
          onSubmit={async v => { if (clip) await $.store.set(clip.id, v); await load($) }} />
        <Box flexDirection="row" gap={1}>
          <Button key="save" variant="primary" onPress={async () => { if (clip && typed) await $.store.set(clip.id, typed); await load($) }}>Save</Button>
          <Button key="insert" onPress={() => $.prompt.fill({ text: typed || body, mode: 'insert' })}>Insert</Button>
          <Button key="copy" onPress={() => $.ui.copy({ text: typed || body })}>Copy</Button>
        </Box>
      </Box>
    )
    const row = (id: string, label: string) => (
      <Box flexDirection="row" justifyContent="space-between" gap={1}>
        <Text wrap="truncate-end">{label}</Text>
        <Button key={`open:${id}`} label={`Open ${label}`} onPress={go(tab, id)}>Open</Button>
      </Box>
    )
    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" gap={1}>
          <Button key="tab:prompts" variant={tab === 'prompts' ? 'primary' : undefined} onPress={go('prompts')}>Prompts</Button>
          <Button key="tab:clippings" variant={tab === 'clippings' ? 'primary' : undefined} onPress={go('clippings')}>Clippings</Button>
        </Box>
        {tab === 'clippings' && <Input key="new" autoFocus rows={4} value="" placeholder="Paste or type anything" submitLabel="keep" onSubmit={v => add($, v)} />}
        {tab === 'clippings' ? clips.map(c => row(c.id, title(c.text))) : PROMPTS.map(p => row(p.name, p.name))}
      </Box>
    )
  })
}
