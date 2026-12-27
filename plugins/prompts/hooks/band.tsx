import { atom, read } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'
import { type Config, keepText } from './core'
import { redraw } from './edits'
import { clean } from './library'
import { openPanel, usePrompt } from './panel'
import { withTip } from './tip'

const band = atom({ plugin: 'prompts', key: 'band' } as const, { clips: 0, top: [] }) // as in core.ts: the engine wants it declared where it is read
const FIXED = 32 // cells for the two buttons that are always there

async function keep($: EngineInterface, text: string): Promise<void> {
  const error = await keepText($, text)
  if (error) return $.ui.toast(clean(error))
  redraw($) // an open panel lists it at once
  $.ui.toast('Saved to clippings.')
}

export function registerBand(on: On, cfg: Config): void {
  // In Desktop a button here works while Claude does, where /p waits for the turn to end (measured).
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const { clips, top } = await read($, band)
    let room = e.props.bodyColumns - FIXED
    const fits = top.filter(t => {
      const isFit = t.name.length + 6 <= room
      if (isFit) room -= t.name.length + 6
      return isFit
    })
    const isDesktop = e.surface === 'desktop'
    // Without its chip a Desktop button reads as loose text beside the two that have one
    const plain = isDesktop ? undefined : true
    const buttons = [
      { key: 'prompts', tip: 'Open your saved prompts.', button: <Button key="prompts" onPress={async () => { await openPanel($, cfg, 'prompts') }}>Prompts</Button> },
      { key: 'clippings', tip: 'Open the text you have kept. Right-click text in the chat to keep more.', button: <Button key="clippings" onPress={async () => { await openPanel($, cfg, 'clippings') }}>{`Clippings ${clips}`}</Button> },
      ...fits.map(t => ({
        key: `top:${t.id}`,
        tip: t.takesText ? `Use the saved prompt ${t.name}. It asks for your text first.` : `Put the saved prompt ${t.name} in the box, ready to send.`,
        button: <Button key={`top:${t.id}`} plain={plain} label={t.takesText ? `${t.name}…` : t.name} onPress={() => usePrompt($, cfg, t.id, false)} />,
      })),
    ]
    return (
      <Box flexDirection="row" gap={1}>
        {buttons.map(b => (isDesktop ? withTip({ Box, Text }, b.key, b.button, b.tip, 'above') : b.button))}
      </Box>
    )
  })

  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    const text = e.props.selection?.text || (e.props.code?.isBlock && e.props.code.text)
    if (!text) return next(e)
    const { Button } = $.ui.resolve(e)
    return <Button key="clip" onPress={() => keep($, text)}>Save to clippings</Button>
  })
}
