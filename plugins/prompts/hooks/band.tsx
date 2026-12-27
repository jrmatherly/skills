import { atom, read } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'
import { chip } from './chip'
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
    const Svg = e.surface === 'desktop' ? $.ui.resolve(e).Svg : null
    const { clips, top } = await read($, band)
    let room = e.props.bodyColumns - FIXED
    const fits = top.filter(t => {
      const isFit = t.name.length + 6 <= room
      if (isFit) room -= t.name.length + 6
      return isFit
    })
    const open = (tab: 'prompts' | 'clippings') => async () => { await openPanel($, cfg, tab) }
    const nameOf = (t: (typeof fits)[number]) => (t.takesText ? `${t.name}…` : t.name)
    if (Svg) {
      const ui = { Box, Text }
      const button = (key: string, label: string, source: string, tip: string, onPress: () => Promise<void>) =>
        withTip(ui, key, <Button key={key} plain label={label} onPress={onPress}><Svg source={source} alt={label} /></Button>, tip)
      return (
        <Box flexDirection="row" flexWrap="wrap" gap="xs">
          {button('prompts', 'Prompts', chip('Prompts'), 'Open your saved prompts.', open('prompts'))}
          {button('clippings', `Clippings ${clips}`, chip('Clippings', `${clips}`), 'Open the text you have kept. To keep more, select text in the chat, right-click it and choose Save to clippings.', open('clippings'))}
          {fits.map(t => button(`top:${t.id}`, nameOf(t), chip(nameOf(t)), `Put the saved prompt ${t.name} in the box.${t.takesText ? ' It asks for your text first.' : ''}`, () => usePrompt($, cfg, t.id, false)))}
        </Box>
      )
    }
    return (
      <Box flexDirection="row" gap={1}>
        <Button key="prompts" onPress={open('prompts')}>Prompts</Button>
        <Button key="clippings" onPress={open('clippings')}>{`Clippings ${clips}`}</Button>
        {fits.map(t => <Button key={`top:${t.id}`} plain label={nameOf(t)} onPress={() => usePrompt($, cfg, t.id, false)} />)}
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
