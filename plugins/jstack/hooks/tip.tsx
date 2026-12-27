import type { ElementTable } from 'claude-code'

type Child = ReturnType<ElementTable<'desktop'>['Box']>
// Text that shows while the pointer is on `child`. Desktop lifts a floating Box that only a hover shows onto a card of its
// own, and sets that card's place, size and colors itself (read in Desktop 20.5529.0), so this sets none
export function withTip({ Box, Text }: Pick<ElementTable<'desktop'>, 'Box' | 'Text'>, key: string, child: Child, tip: string) {
  return (
    <Box key={`tip-${key}`}>
      {child}
      <Box position="absolute" display="none" hover={{ display: 'flex' }}><Text size="caption">{tip}</Text></Box>
    </Box>
  )
}
