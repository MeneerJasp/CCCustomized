type El = Record<string, any>

/**
 * A blank Button over a whole card, so a click anywhere on it presses. A Button holds only text, so a card with a
 * picture cannot be one: this lies over it (absolute), stretched to its height by the row and padded past its
 * width (cut to it). Blank because the desktop draws a Button's label and text in full colour, transparent
 * included; the card's name stays its named control. Drawn first in the card (which is position relative), so
 * buttons positioned after it (a star, Remove) stay on top and keep their own clicks. The button sits in a box
 * four cards wide that never shrinks: squeezed to the card, the desktop cuts its blank label with a visible "…".
 * Keys: over:<card>, over-apply:<card>.
 */
export function cover(el: El, card: string, onPress: () => unknown) {
  const { Box, Button, Text } = el
  return (
    <Box key={`over:${card}`} position="absolute" top={0} left={0} right={0} bottom={0} flexDirection="row" alignItems="stretch" overflow="hidden">
      <Box flexDirection="row" alignItems="stretch" flexShrink={0} width="400%">
        <Button key={`over-apply:${card}`} plain onPress={onPress}>
          <Text wrap="clip">{String.fromCharCode(0xa0).repeat(160)}</Text>
        </Button>
      </Box>
    </Box>
  )
}
