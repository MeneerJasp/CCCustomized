# Block style guide

How CCCustomized blocks look, so every new block feels like it belongs next to the others. The context card (`hooks/context-card.ts`) is the reference: when in doubt, do what it does.

## Anatomy

Every block is a card:

- A rounded box (`borderStyle="round"`, `paddingX={1}`), as wide as the layout gives it.
- The title at the top left, dimmed (`<Text dimColor>`), cut short rather than wrapped.
- At most one small control at the top right, plain and dimmed. A block with several styles uses `Style n/N` here (key `style:<block id>`).
- The body below: a picture where the surface draws pictures, text where it does not.

Keep a block to one idea. If it needs a second idea, it's a second block.

## Pictures and words

- Desktop, the phone app and VS Code draw pictures (`Svg`); the terminal does not. Decide by the surface (`e.surface !== 'terminal'`), not by whether the element table has an `Svg`: the terminal's table has one too.
- The terminal keeps a plain version made of `Text`, `Progress`, a list or Markdown. It must say the same numbers.
- A picture's `alt` says everything in it, numbers included, in one or two sentences: "Context 62% used, 124k of 200k tokens. Getting full, about 9 replies until full."
- Pictures are pure vector: no images, scripts, links, `url()` other than `url(#id)`, fonts or `data:`. The same rules as backgrounds (`checkSceneSvg`), and a test holds every style to them.

## Size and type

- Draw at a `viewBox` 240 wide; the height follows the content (about 150 to 180). The slot scales it.
- `font-family="system-ui, sans-serif"`.

| Use | Size | Weight |
| --- | --- | --- |
| The hero number (one per card) | 30 to 34 | 600 |
| A main value | 15 to 17 | 600 |
| Body and status words | 12 to 13 | regular |
| Captions | 11 | regular |

Nothing smaller than 11. Leave 12 units of margin at the sides.

## Colour

Every colour has a dark and a light value. The dark one is the default, and the light one comes in through `@media (prefers-color-scheme: light)` inside the picture's own `<style>`. Never hard-code a colour that only works in one mode.

| Role | Dark | Light | Use |
| --- | --- | --- | --- |
| Text | `#ecebe8` | `#1f1e1d` | Numbers and main words |
| Soft text | `#a19f99` | `#6b6a66` | Captions, units, "used" |
| Track | `#3b3a37` | `#e2e0da` | Empty rings, empty bar steps, dashed placeholders |
| Green | `#5DCAA5` | `#0F6E56` | Fine |
| Amber | `#EF9F27` | `#BA7517` | Worth watching |
| Red | `#F09595` | `#A32D2D` | Act soon |
| Grey | `#a19f99` | `#6b6a66` | No data yet |

- A colour class sets a fill (`f-`) or a line (`k-`), never both. A class that sets both fills a ring that should be hollow and outlines words that should be plain, because a class beats the element's own `fill="none"`.
- Prefix every class and id with the block kind (`ctx-`): the phone app draws all pictures in one web view, where an unprefixed `.t` from one card would restyle another.
- Tints on a filled area (under a trend line, behind a status label) use the tone at `fill-opacity` 0.15 to 0.18.

## Status

For anything that fills up (context, usage limits, a budget), use the same thresholds and words so the colours mean the same everywhere:

| Filled | Tone | Words |
| --- | --- | --- |
| Under 50% | Green | Plenty of room |
| 50% to 79% | Amber | Getting full |
| 80% and over | Red | Almost full |
| No reading yet | Grey | Waiting for the first reply |

## States

- **No data yet:** show a dash (`–`), never a made-up 0. Say what will fill it ("Waiting for the first reply").
- **Not enough history:** draw the trend as a dashed track line and say when it will show ("The trend shows after a few replies").
- **Empty manual block:** one dimmed line that says how to fill it.

## Trends

- Keep the last 12 readings, newest last (`pushHistory`).
- Scale the line to the readings' own range, at least 5 points tall, so a small change still shows.
- A 2-unit line with round joins, the area under it tinted at 0.15, and a dot on the newest reading.
- An estimate counts only readings that went up, over the last 7, and says nothing while it isn't growing.

## Words

- Sentence case, short, plain. Say what it means for the person ("About 9 replies until full"), not only the number.
- Round every number: whole percents, `124k`, `1.2M`.

## More than one style

- Up to three styles a block. The `Style n/N` button cycles them, and each block's choice is kept in the store under `blockStyles`.
- Every style shows the same core numbers. The styles differ in emphasis, not in what they tell you.

## Before a block style ships

1. A test for each style: pure vector, has a light version, the numbers are in the picture and in the `alt`.
2. A test for the terminal version.
3. A look in dark and light, at a low, middle and high value and with no data: render the pictures to `.superpowers/gallery/` (git-ignored) and open them in the browser pane.
4. A check in the app itself, in the dashboard.
