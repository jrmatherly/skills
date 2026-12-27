import type { Board, Meter } from '../types'
import { esc, short } from './charts'

// Drawn as SVG, since a Box's fill has square corners and no icon. One drawing per pill, so the row wraps between them
export type Pill = { key: string; source: string; alt: string; tip: string }
type Tone = 'success' | 'warning' | 'error'
type Part = { icon: string } | { dim: string } | { bold: string; isLow?: boolean } | { bar: number; tone: Tone; mark?: number } | { rule: true }

export const contextTone = (percent: number): Tone => (percent >= 85 ? 'error' : percent >= 60 ? 'warning' : 'success')
export const quotaTone = (percent: number): Tone => (percent >= 95 ? 'error' : percent >= 80 ? 'warning' : 'success')
// The quota windows of a known length. Any other, such as a gateway's spend_limit, gets no mark and no time left
export const WINDOWS: Record<string, { label: string; minutes: number }> = { five_hour: { label: '5h', minutes: 300 }, seven_day: { label: '7d', minutes: 10_080 } }

// light fill, dark fill, light icon, dark icon
const TINT = {
  teal: ['#d3e2dd', '#24403a', '#2f7d6b', '#74c7b2'],
  violet: ['#dcd7ea', '#37304f', '#6a4fc0', '#b3a0f0'],
  rose: ['#e8d6d0', '#4a302a', '#b4503a', '#ee9a85'],
  green: ['#d5e1d2', '#2b4129', '#48853f', '#8fcf85'],
  blue: ['#d3d8ed', '#2a3557', '#4059b8', '#93a9f2'],
  sand: ['#e4ddc9', '#453b22', '#94731c', '#dcb95c'],
  slate: ['#dadde1', '#383c42', '#57606a', '#aeb6bf'],
} as const
const ICON = {
  clock: '<circle cx="8" cy="8" r="5.8"/><path d="M8 4.8V8l2.2 1.4"/>',
  turn: '<path d="M13 8a5 5 0 1 1-1.600-3.700M13.200 2.200v3h-3"/>',
  agent: '<circle cx="8" cy="5.200" r="2.700"/><path d="M2.800 13.500q.6-3.800 5.200-3.800t5.200 3.800"/>',
  gauge: '<path d="M2.5 11.5a6 6 0 1 1 11 0M8 9.5l2.6-3.2"/>',
  bolt: '<path d="M8.8 2 3.8 9h3.7l-.6 5 5.3-7.2H8.3z"/>',
  week: '<rect x="2.5" y="3.5" width="11" height="10" rx="2"/><path d="M2.5 6.8h11M5.5 2v2.6M10.5 2v2.6"/>',
  up: '<path d="M8 10V2.5M5 5.2l3-2.9 3 2.9M2.5 10v2.2q0 1.3 1.3 1.3h8.4q1.3 0 1.3-1.3V10"/>',
  down: '<path d="M8 2.5V10M5 7.3l3 2.9 3-2.9M2.5 10v2.2q0 1.3 1.3 1.3h8.4q1.3 0 1.3-1.3V10"/>',
  layers: '<path d="m8 2.2 5.8 3L8 8.2l-5.8-3zM2.2 8 8 11l5.8-3M2.2 10.8l5.8 3 5.8-3"/>',
  coin: '<circle cx="8" cy="8" r="5.8"/><path d="M10 6.2q-.4-1-2-1-1.900 0-1.900 1.300T8 7.900t2 1.400q0 1.400-2 1.400-1.700 0-2.100-1M8 4.200v7.600"/>',
}
const H = 26, CH = 7.2, BAR = 44
const widthOf = (p: Part) => ('icon' in p ? 14 : 'bar' in p ? BAR : 'rule' in p ? 1 : ('dim' in p ? p.dim : p.bold).length * CH)

function pill(key: string, alt: string, tint: keyof typeof TINT, parts: Part[], tip: string): Pill {
  const [fill, darkFill, ink, darkInk] = TINT[tint]
  let x = 9
  const body = parts.map(p => {
    const at = x
    x += widthOf(p) + 6
    if ('icon' in p) return `<g class="i" transform="translate(${at} 6) scale(.875)">${p.icon}</g>`
    if ('rule' in p) return `<rect class="r" x="${at}" y="7" width="1" height="12"/>`
    if ('bar' in p) {
      const used = (BAR * Math.min(100, Math.max(0, p.bar))) / 100
      const mark = p.mark === undefined ? '' : `<rect class="k" x="${(at + (BAR - 2) * p.mark).toFixed(1)}" y="7" width="2" height="12" rx="1"/>`
      return `<rect class="r" x="${at}" y="10" width="${BAR}" height="6" rx="3"/><rect class="${p.tone}" x="${at}" y="10" width="${used.toFixed(1)}" height="6" rx="${Math.min(3, used / 2).toFixed(1)}"/>${mark}`
    }
    const [text, look] = 'dim' in p ? [p.dim, 'd'] : [p.bold, p.isLow ? 'b w' : 'b']
    // textLength pins the width, so a fallback font cannot run out of the pill
    return `<text class="${look}" x="${at}" y="17" textLength="${(text.length * CH).toFixed(1)}">${esc(text)}</text>`
  })
  const w = Math.ceil(x + 3)
  return {
    key,
    alt,
    tip,
    source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" font-family="ui-monospace, Menlo, monospace" font-size="12"><style>
.f{fill:${fill}}.i{fill:none;stroke:${ink};stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}.d{fill:#4f5754}.b{fill:#171a19;font-weight:700}.w{fill:#8a4b00}.r{fill:#0000002b}.k{fill:#2b302e}.success{fill:#5b9a4c}.warning{fill:#c98a12}.error{fill:#cf4436}
@media (prefers-color-scheme: dark){.f{fill:${darkFill}}.i{stroke:${darkInk}}.d{fill:#b9c0bd}.b{fill:#f4f6f5}.w{fill:#ffc35c}.r{fill:#ffffff30}.k{fill:#f0f2f1}.success{fill:#7cc46a}.warning{fill:#e8b04a}.error{fill:#f0796c}}
</style><rect class="f" width="${w}" height="${H}" rx="13"/>${body.join('')}</svg>`,
  }
}
// A control: outlined, where a figure is filled. `isOn` fills it, for what is open or chosen. No fill otherwise, so that
// Desktop's own highlight under the pointer shows through
export function controlPill(text: string, { isOn = false, value = '', dot, isMenu = false }: { isOn?: boolean; value?: string; dot?: Tone | 'idle'; isMenu?: boolean } = {}): string {
  let x = 11
  const at = (width: number) => { const from = x; x += width + 7; return from }
  const body = [
    dot ? `<circle class="${dot}" cx="${at(6) + 3}" cy="13" r="3.5"/>` : '',
    `<text class="t" x="${at(text.length * CH)}" y="17" textLength="${(text.length * CH).toFixed(1)}">${esc(text)}</text>`,
    value ? `<text class="v" x="${at(value.length * CH)}" y="17" textLength="${(value.length * CH).toFixed(1)}">${esc(value)}</text>` : '',
    isMenu ? `<path class="c" d="M${at(7)} ${isOn ? 14.5 : 11.5}l3.500 ${isOn ? -3.5 : 3.5} 3.500 ${isOn ? 3.5 : -3.5}"/>` : '',
  ]
  const w = Math.ceil(x + 4)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" font-family="ui-monospace, Menlo, monospace" font-size="12"><style>
.o{fill:${isOn ? '#00000017' : 'none'};stroke:#00000040}.t{fill:#262b29}.v{fill:#171a19;font-weight:700}.c{fill:none;stroke:#4f5754;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}.success{fill:#3f8a34}.warning{fill:#c98a12}.error{fill:#cf4436}.idle{fill:#8a918e}
@media (prefers-color-scheme: dark){.o{fill:${isOn ? '#ffffff26' : 'none'};stroke:#ffffff45}.t{fill:#dfe3e1}.v{fill:#f4f6f5}.c{stroke:#b9c0bd}.success{fill:#7cc46a}.warning{fill:#e8b04a}.error{fill:#f0796c}.idle{fill:#8a918e}}
</style><rect class="o" x=".5" y=".5" width="${w - 1}" height="${H - 1}" rx="12.5"/>${body.join('')}</svg>`
}
// The engine's own word goes into markup, so only letters and digits of it do
export const quotaLabel = (kind: string): string => WINDOWS[kind]?.label ?? kind.replace(/_limit$/, '').replace(/[^a-z0-9]+/gi, ' ').trim()
function left(minutes: number): string {
  const h = Math.floor(minutes / 60)
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h ? `${h}h ${minutes % 60}m` : `${minutes}m`
}

// What More adds: the figures the row leaves out
export function morePills(m: Meter, busy: string, resets: { kind: string; label: string; at: string }[]): Pill[] {
  const unit = m.turns === 1 ? 'turn' : 'turns'
  return [
    pill('turns', `${m.turns} ${unit}`, 'slate', [{ icon: ICON.turn }, { bold: `${m.turns}` }, { dim: unit }], 'Turns finished since the session started or was resumed.'),
    pill('time', `Agent time ${busy}`, 'slate', [{ icon: ICON.clock }, { bold: busy }], 'How long Claude worked in the turns finished since the session started or was resumed.'),
    ...resets.map(({ kind, label, at }) => pill(`reset-${kind}`, `${label} resets ${at}`, 'violet', [{ icon: ICON.week }, { dim: `${label} resets` }, { bold: at }], `When your ${label} quota starts again.`)),
  ]
}
export const agentsPill = (running: number, done: number): Pill =>
  pill('agents-count', `Agents: ${running} running, ${done} done`, 'slate', [{ icon: ICON.agent }, { bold: `${running}` }, { dim: 'running' }, { bold: `${done}` }, { dim: 'done' }], 'Subagents: running now, and finished.')
export const agentPill = (id: string, type: string, model: string): Pill => pill(`agent-${id}`, `${type} on ${model}`, 'slate', [{ icon: ICON.agent }, { dim: type }, { bold: model }], 'A running subagent: its type and its model.')
export function stepPill(b: Board): Pill {
  const total = b.steps.length, at = Math.min(b.current + 1, total)
  const closed = b.steps.filter(s => s.state !== 'todo').length
  const name = Array.from(b.playbook)
  return pill('step', `${b.playbook}: step ${at} of ${total}`, 'teal', [{ dim: name.length > 24 ? `${name.slice(0, 23).join('')}…` : b.playbook }, { bar: (100 * closed) / total, tone: 'success' }, { bold: `${at}/${total}` }], `The j-mode playbook Claude is following: ${b.playbook}. ${closed} of ${total} steps are done or skipped.`)
}

// The weekly quota moves slowly, so it shows only with More
export function pills(m: Meter): Pill[] {
  const out: Pill[] = []
  if (m.isStale) out.push(pill('stale', 'Figures not updating', 'sand', [{ bold: 'not updating', isLow: true }], 'The last few readings of the context, cache, cost and quota failed, so these figures may be out of date.'))
  if (m.contextPercent === null) out.push(pill('context', 'Context not known yet', 'blue', [{ dim: 'ctx n/a' }], 'How full the context window is. Known after the next reply.'))
  else {
    const p = Math.round(m.contextPercent)
    out.push(pill('context', `Context ${p}% full`, 'blue', [{ dim: 'ctx' }, { bar: p, tone: contextTone(m.contextPercent) }, { bold: `${p}%` }], `Context window: ${p}% full. Amber from 60%, red from 85%.`))
  }
  if (m.cache) {
    const { minutesLeft, isLow, recacheTokens } = m.cache
    const again = recacheTokens === null ? '' : short(recacheTokens)
    const parts: Part[] = [{ icon: ICON.bolt }, { bold: minutesLeft > 0 ? `${minutesLeft}m` : 'cold', isLow }]
    if (again) parts.push({ dim: again })
    const tip = minutesLeft > 0
      ? `Prompt cache: ${minutesLeft}m until it expires. A message sent before then reuses it and costs less.`
      : `The prompt cache has expired. The next message caches ${again ? `${again} tokens` : 'the conversation'} again.`
    out.push(pill('cache', minutesLeft > 0 ? `Prompt cache warm for ${minutesLeft}m` : `Prompt cache cold${again ? `, ${again} tokens to re-cache` : ''}`, 'sand', parts, tip))
  }
  for (const l of m.limits) {
    if (l.kind === 'seven_day' && !m.details) continue
    const window = WINDOWS[l.kind]
    const label = quotaLabel(l.kind)
    const p = Math.round(l.percentUsed)
    const isWeek = l.kind !== 'five_hour'
    const reset = window && l.minutesLeft !== null ? left(l.minutesLeft) : null
    // The mark is the part of the window that has passed: a fill beyond it spends the quota faster than it lasts
    const mark = window && l.minutesLeft !== null ? 1 - l.minutesLeft / window.minutes : undefined
    const parts: Part[] = [{ icon: isWeek ? ICON.week : ICON.gauge }, { dim: label }, { bar: p, tone: quotaTone(l.percentUsed), mark }, { bold: `${p}%` }]
    if (reset) parts.push({ rule: true }, { dim: reset })
    const alt = `${label} quota ${p}% used${mark === undefined ? '' : `, ${Math.round(mark * 100)}% of its time passed, resets in ${reset}`}`
    const tip = `${label} quota: ${p}% used.${mark === undefined ? '' : ` The mark is the time passed, ${Math.round(mark * 100)}%: a bar beyond it uses the quota faster than it lasts. Resets in ${reset}.`}`
    out.push(pill(`limit-${l.kind}`, alt, isWeek ? 'violet' : 'teal', parts, tip))
  }
  const { input, output, cacheRead, cacheWrite } = m.tokens
  if (input + output + cacheRead + cacheWrite > 0) {
    out.push(pill('input', `${short(input + cacheWrite)} tokens in`, 'rose', [{ icon: ICON.up }, { bold: short(input + cacheWrite) }], 'Tokens sent to Claude that were not in the cache, since the session started or was resumed. Subagents included.'))
    out.push(pill('output', `${short(output)} tokens out`, 'green', [{ icon: ICON.down }, { bold: short(output) }], 'Tokens Claude wrote since the session started or was resumed. Subagents included.'))
    out.push(pill('cached', `${short(cacheRead)} tokens read from the cache`, 'blue', [{ icon: ICON.layers }, { bold: short(cacheRead) }], 'Tokens read from the prompt cache, which cost less, since the session started or was resumed. Subagents included.'))
  }
  if (m.costUsd !== null) out.push(pill('cost', `Session cost $${m.costUsd.toFixed(2)}`, 'sand', [{ icon: ICON.coin }, { bold: `$${m.costUsd.toFixed(2)}` }], 'What the whole session has cost so far. An estimate, not your bill.'))
  return out
}
