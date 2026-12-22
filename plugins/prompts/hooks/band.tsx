import { atom, read } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'
import { addClip } from './clips'
import { type Config, project, refreshClips } from './core'
import { redraw } from './edits'
import { clean } from './library'
import { openPanel, usePrompt } from './panel'

const band = atom({ plugin: 'prompts', key: 'band' } as const, { clips: 0, top: [] }) // as in core.ts: the engine wants it declared where it is read
const MIN_COLUMNS = 80
const FIXED = 32 // cells for the two buttons that are always there

async function keep($: EngineInterface, text: string): Promise<void> {
  const kept = await addClip($, { text, project: await project($), createdAt: await $.clock.now() })
  if ('error' in kept) return $.ui.toast(clean(kept.error))
  await refreshClips($)
  redraw($) // an open panel lists it at once
  $.ui.toast('Saved to clippings.')
}

export function registerBand(on: On, cfg: Config): void {
  // In Desktop a button here works while Claude does, where /p waits for the turn to end (measured).
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Button } = $.ui.resolve(e)
    const { clips, top } = await read($, band)
    let room = e.props.bodyColumns < MIN_COLUMNS ? 0 : e.props.bodyColumns - FIXED
    const fits = top.filter(t => (room -= t.name.length + 6) >= 0)
    return (
      <Box flexDirection="row" gap={1}>
        <Button key="prompts" onPress={async () => { await openPanel($, cfg, { tab: 'prompts' }) }}>Prompts</Button>
        <Button key="clippings" onPress={async () => { await openPanel($, cfg, { tab: 'clippings' }) }}>{`Clippings ${clips}`}</Button>
        {fits.map(t => <Button key={`top:${t.id}`} plain label={t.takesText ? `${t.name}…` : t.name} onPress={() => usePrompt($, cfg, t.id, false)} />)}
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
