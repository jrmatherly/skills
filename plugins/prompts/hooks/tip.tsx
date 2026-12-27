import type { ElementTable } from 'claude-code'

const TIP_COLUMNS = 46
type Child = ReturnType<ElementTable<'desktop'>['Box']>
// As in jstack's hooks/tip.tsx: a plugin cannot import another's files. A card that shows while the pointer is on `child`. Desktop cuts what leaves the band, so the caller picks the side with
// room. It has a width because a floating Box is otherwise no wider than what it hangs from
export function withTip({ Box, Text }: Pick<ElementTable<'desktop'>, 'Box' | 'Text'>, key: string, child: Child, tip: string, side: 'above' | 'below', isAtRight = false) {
  return (
    <Box key={`tip-${key}`}>
      {child}
      <Box position="absolute" {...(side === 'above' ? { bottom: 1.6 } : { top: 1.6 })} {...(isAtRight ? { right: 0 } : { left: 0 })} width={Math.min(TIP_COLUMNS, tip.length + 4)} display="none" hover={{ display: 'flex' }} backgroundColor="#101214" borderStyle="round" borderColor="promptBorder" paddingX={1}>
        <Text size="caption" color="#f2f2f2">{tip}</Text>
      </Box>
    </Box>
  )
}
