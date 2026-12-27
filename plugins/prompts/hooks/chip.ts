const H = 26, CH = 7.2
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
// An outlined pill, as jstack's hooks/pills.ts draws its controls. No fill, so Desktop's own highlight under the pointer shows through
export function chip(text: string, value = ''): string {
  const at = 11 + Array.from(text).length * CH + 7
  const w = Math.ceil(value ? at + value.length * CH + 11 : at + 4)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" font-family="ui-monospace, Menlo, monospace" font-size="12"><style>
.o{fill:none;stroke:#00000040}.t{fill:#262b29}.v{fill:#171a19;font-weight:700}
@media (prefers-color-scheme: dark){.o{stroke:#ffffff45}.t{fill:#dfe3e1}.v{fill:#f4f6f5}}
</style><rect class="o" x=".5" y=".5" width="${w - 1}" height="${H - 1}" rx="12.5"/><text class="t" x="11" y="17" textLength="${(Array.from(text).length * CH).toFixed(1)}">${esc(text)}</text>${value ? `<text class="v" x="${at}" y="17">${esc(value)}</text>` : ''}</svg>`
}
