import type { Meter } from '../types'
import { short } from './charts'

// Drawn as SVG, since a Box's fill has square corners and no icon. One drawing per pill, so the row wraps between them
export type Pill = { key: string; source: string; alt: string }
type Tone = 'success' | 'warning' | 'error'
type Part = { icon: string } | { dim: string } | { bold: string; isLow?: boolean } | { bar: number; tone: Tone; mark?: number } | { rule: true }

export const contextTone = (percent: number): Tone => (percent >= 85 ? 'error' : percent >= 60 ? 'warning' : 'success')
export const quotaTone = (percent: number): Tone => (percent >= 95 ? 'error' : percent >= 80 ? 'warning' : 'success')
// The quota windows of a known length. Any other, such as a gateway's spend_limit, has only its percentage
export const WINDOWS: Record<string, { label: string; minutes: number }> = { five_hour: { label: '5h', minutes: 300 }, seven_day: { label: '7d', minutes: 10_080 } }

// light fill, dark fill, light icon, dark icon
const TINT = {
  teal: ['#d3e2dd', '#24403a', '#2f7d6b', '#74c7b2'],
  violet: ['#dcd7ea', '#37304f', '#6a4fc0', '#b3a0f0'],
  rose: ['#e8d6d0', '#4a302a', '#b4503a', '#ee9a85'],
  green: ['#d5e1d2', '#2b4129', '#48853f', '#8fcf85'],
  blue: ['#d3d8ed', '#2a3557', '#4059b8', '#93a9f2'],
  sand: ['#e4ddc9', '#453b22', '#94731c', '#dcb95c'],
} as const
const ICON = {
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

function pill(key: string, alt: string, tint: keyof typeof TINT, parts: Part[]): Pill {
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
    return `<text class="${look}" x="${at}" y="17" textLength="${(text.length * CH).toFixed(1)}">${text}</text>`
  })
  const w = Math.ceil(x + 3)
  return {
    key,
    alt,
    source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" font-family="ui-monospace, Menlo, monospace" font-size="12"><style>
.f{fill:${fill}}.i{fill:none;stroke:${ink};stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}.d{fill:#4f5754}.b{fill:#171a19;font-weight:700}.w{fill:#8a4b00}.r{fill:#0000002b}.k{fill:#2b302e}.success{fill:#5b9a4c}.warning{fill:#c98a12}.error{fill:#cf4436}
@media (prefers-color-scheme: dark){.f{fill:${darkFill}}.i{stroke:${darkInk}}.d{fill:#b9c0bd}.b{fill:#f4f6f5}.w{fill:#ffc35c}.r{fill:#ffffff30}.k{fill:#f0f2f1}.success{fill:#7cc46a}.warning{fill:#e8b04a}.error{fill:#f0796c}}
</style><rect class="f" width="${w}" height="${H}" rx="13"/>${body.join('')}</svg>`,
  }
}
function left(minutes: number): string {
  const h = Math.floor(minutes / 60)
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h ? `${h}h ${minutes % 60}m` : `${minutes}m`
}

export function pills(m: Meter): Pill[] {
  const out: Pill[] = []
  if (m.contextPercent === null) out.push(pill('context', 'Context not known yet', 'blue', [{ dim: 'ctx n/a' }]))
  else {
    const p = Math.round(m.contextPercent)
    out.push(pill('context', `Context ${p}% full`, 'blue', [{ dim: 'ctx' }, { bar: p, tone: contextTone(m.contextPercent) }, { bold: `${p}%` }]))
  }
  if (m.cache) {
    const { minutesLeft, isLow, recacheTokens } = m.cache
    const again = recacheTokens === null ? '' : short(recacheTokens)
    const parts: Part[] = [{ icon: ICON.bolt }, { bold: minutesLeft > 0 ? `${minutesLeft}m` : 'cold', isLow }]
    if (again) parts.push({ dim: again })
    out.push(pill('cache', minutesLeft > 0 ? `Prompt cache warm for ${minutesLeft}m` : `Prompt cache cold${again ? `, ${again} tokens to re-cache` : ''}`, 'sand', parts))
  }
  for (const l of m.limits) {
    const window = WINDOWS[l.kind]
    // The engine's own word goes into markup, so only letters and digits of it do
    const label = window?.label ?? l.kind.replace(/_limit$/, '').replace(/[^a-z0-9]+/gi, ' ').trim()
    const p = Math.round(l.percentUsed)
    const isWeek = l.kind !== 'five_hour'
    const reset = window && l.minutesLeft !== null ? left(l.minutesLeft) : null
    // The mark is the part of the window that has passed: a fill beyond it spends the quota faster than it lasts
    const mark = window && l.minutesLeft !== null ? 1 - l.minutesLeft / window.minutes : undefined
    const parts: Part[] = [{ icon: isWeek ? ICON.week : ICON.gauge }, { dim: label }, { bar: p, tone: quotaTone(l.percentUsed), mark }, { bold: `${p}%` }]
    if (reset) parts.push({ rule: true }, { dim: reset })
    const alt = `${label} quota ${p}% used${mark === undefined ? '' : `, ${Math.round(mark * 100)}% of its time passed, resets in ${reset}`}`
    out.push(pill(`limit-${l.kind}`, alt, isWeek ? 'violet' : 'teal', parts))
  }
  const { input, output, cacheRead, cacheWrite } = m.tokens
  if (input + output + cacheRead + cacheWrite > 0) {
    out.push(pill('input', `${short(input + cacheWrite)} tokens in`, 'rose', [{ icon: ICON.up }, { bold: short(input + cacheWrite) }]))
    out.push(pill('output', `${short(output)} tokens out`, 'green', [{ icon: ICON.down }, { bold: short(output) }]))
    out.push(pill('cached', `${short(cacheRead)} tokens read from the cache`, 'blue', [{ icon: ICON.layers }, { bold: short(cacheRead) }]))
  }
  if (m.costUsd !== null) out.push(pill('cost', `Session cost $${m.costUsd.toFixed(2)}`, 'sand', [{ icon: ICON.coin }, { bold: `$${m.costUsd.toFixed(2)}` }]))
  return out
}
