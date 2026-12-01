# CCCustomized

Make the Claude desktop app look the way you want, and add small dashboard blocks that show what matters to you. Ask Claude in plain words ("make it look like a rainy evening", "add a block with my open PRs"), or click through `/customize`.

## What you can change

- **Looks:** twelve complete moods in one press, each a theme, a Live background and type that belong together: Rainy evening, Ember forge, Night meadow, Deep space, Northern lights, Snow cabin, Lava lounge, Still pool, Seaside, Spider lilies, Event horizon and Neon arcade.
- **Colours:** the whole app palette in light and dark mode. Pick from 34 themes in seven families (warm, cool, neutral, pastel, vivid, retro, high contrast), or type any colour (`#d6336c`, or a name like `teal`) and get a whole matching theme.
- **Backgrounds:** 15 **Live** backgrounds that play on your graphics card and react to your mouse (Rippling tide, Follow light, Live aurora, Liquid colour, Hyperspace, Rain on glass, Swarm, Pool, Metaballs, Blizzard, Embers, Smoke, Magnetic dots, Spider lilies, Event horizon), each with a quality setting, that liven while Claude works on your turn and settle when it's done, 26 slow animated scenes in five groups (nature, space, cozy, abstract, retro) and two still ones in your theme's colours, each with a light and a dark version. Or your own: ask Claude to draw one, or name a photo on your computer ("make D:\Pictures\harbour.jpg my background"): on Windows Claude converts it by itself in its browser pane, sets it and turns the app's colours to match it. In the desktop app your own backgrounds are live too: the drawing leans away from your mouse with a soft light following it, ripples where you click, and sways while Claude works. The app takes only vector drawings, so a photo goes through [`tools/photo-to-background.html`](tools/photo-to-background.html), a page that redraws it as 128 × 72 coloured cells with about 90 KB of packed detail written in as Braille text, a character a byte (its brightness at 1536 × 864 and its colour at 512 × 288, coded much as JPEG codes a photo, and the stars of a night sky as points, drawn back sharp) (nothing is uploaded; a picture enlarged from a smaller one, such as an anime still, can have its stair-stepped outlines smoothed first), or, made for the app maximised on a 1080p screen, about 46% more detail as Korean letters (Malgun Gothic) that read only at that window size; done by hand (or off Windows), tell Claude where you saved the file and it becomes your background; in the desktop app the background reads both back into a photo close to the original on a 1080p screen (the Braille needs Windows' Segoe UI Symbol font and a window of at least about 1440 × 810; otherwise, or if the shader can't play, the photo shows from its cells alone, softer; a photo converted with an older version of the page shows that way until you convert it again). Your phone plays no shader, so the page also draws the photo's middle at a phone's shape in 144 × 256 finer cells, saved beside it as `<name> phone.svg`; Claude takes it along when it sets the photo, and the phone app shows it in place of the soft cells (photos converted before this show softly blurred on the phone until you convert them again) and brings it to life: it shifts with your mouse as if behind glass, a soft light follows your mouse, and a breeze runs through it while Claude works; a **Birds** row in `/customize` adds a flock of gulls flying across it too, in groups near and far, flapping and gliding, veering away from your mouse and startled into a climb when you click, and a **Weather** row adds rain, snow, blossom petals, fireflies, rising embers or low mist, drawn in three depths and parting around your mouse (or ask Claude: "make it snow on my background", "heavy rain, only while you work"). Videos can't be shown, so Claude redraws what they show. Animation stops when your system asks for reduced motion.
- **Fonts and message style:** the conversation's text, headings, your messages, Claude's replies and tool-call rows. You can set the font style (sans, serif, mono, code or handwriting-like), size, weight, spacing, bubble colour, corners, borders and shadows.
- **Blocks:** small panels showing information, placed in the sidebar dashboard, a floating panel, the row above the message box, or the status line. You edit the layout in place: preset grids, or Free to put blocks anywhere.

**What stays the app's own** (the app doesn't let plugins change these): the session list's contents and position, the message box, menus, permission prompts and code blocks. The session list still takes on your colours, and an animated background shows through it. Fonts are the five generic styles; font files can't be loaded, and photos only through the converter above.

## Install

**Desktop app:** click **+** next to the prompt box, then **Plugins**, then **Add marketplace** with `MeneerJasp/CCCustomized`, then **Add plugin**.

**Terminal:**

```
/plugin install cccustomized --marketplace MeneerJasp/CCCustomized
```

There is nothing else to set up. New chats have `/customize` right away. A chat you already had gets it once you send it a message, because Claude Code loads plugins when a chat starts. The first time Claude uses one of the plugin's tools, Claude Code asks your permission as usual, and you can choose "always allow".

## Use

- **Ask Claude.** "Use the Fjord theme", "make a theme from teal", "give me the aurora background", "add a block with my weekly usage in the status line", "put my open PRs for this repo in the dashboard", "make D:\Pictures\harbour.jpg my background", "add fireflies to my background", "switch back to my harbour background".
- **Instant commands** change things at once, without a turn for Claude (nothing to wait for, no usage spent, and they run even while Claude is busy):
  - **`/bg <name>`** puts on a background, yours or any from the gallery, by its name or the start of it; **`/bg off`** takes it off; **`/bg shuffle day`**, **`/bg shuffle chat`** or **`/bg shuffle off`**; **`/bg glow on|off`**; **`/bg celebrate on|off`**; **`/bg sun Oslo`** for day and night in your town (**`/bg sun on`** uses your real-weather town, **`/bg sun off`** stops it). `/bg` alone lists yours.
  - **`/weather heavy snow`** (rain, snow, petals, fireflies, embers or mist, with light or heavy, and working for only while Claude works), **`/weather heavy`** to change only how much, **`/weather off`**, and **`/weather real Oslo`** for the weather outside in your town (**`/weather real off`** stops it). **`/weather town Oslo`** sets the town the weather block shows; without one it shows the real-weather or day-and-night town.
  - **`/birds lots`** (off, few, flock, lots or a number up to 16).
  - **`/look rainy evening`** puts on a look or a theme by name; **`/look here`** keeps the look in use for this folder (see below) and **`/look here off`** forgets it.
- **`/customize`** opens the Theme studio as its own block in the conversation:
  - At the top, **Themes**, **Backgrounds** and **Looks** switch between the three galleries, with **Search** beside them.
  - **Themes** is a gallery of cards, each a small picture of the app in that theme. Click anywhere on a card and the whole app changes at once. The theme in use has a ✓ and a frame in its colour.
  - **App default**, the first card, takes the theme's colours off and keeps your background, font and size.
  - The first three rows show until **Show all**. Tabs for **All**, **Favourites**, **Recent** and **Mine**; **Filter** narrows to a family of colours (warm, cool, pastel and so on). **Search** finds a theme by name or family.
  - **Undo** steps back (up to 20 changes).
  - **•••** holds the rest: **Make one from a colour** (type a colour, see a preview, then **Make theme** or **Save to Mine**), **Surprise me** (a theme you haven't used lately), **Edit layout**, the **Theme strip**, **Keep this look for this folder**, **Reset look**, the font and the text size.
  - **Keep this look for this folder** gives the folder the chat runs in a look of its own (up to 8 folders): every new chat there opens with it, changes you make there stay with that folder, and chats anywhere else keep your usual look. Press it again (it then reads **Forget … 's own look**) to go back to your usual look.
  - **Looks**: a gallery of whole moods. Press one and the theme, background and type change together; Undo brings back what you had.
  - **Backgrounds**: the same kind of gallery, with moving pictures. **No background** comes first, then **+ Add your own**, which puts "Make me an animated background of " in the message box for you to finish. Chips narrow it to a group. The **Live** ones react to where your mouse is and to clicks, over the chat too (not to scrolling, which the app doesn't pass to a background); where they can't play (the phone app, reduced motion, a graphics card that is too slow) you see their drawing instead. While one is in use, a **Quality** row sets how much it does, remembered for each background: **Ultra low** a still picture, **Low** only the drawing moves, **Medium** lighter effects, **High** full effects (the default), **Ultra high** extra detail for a strong graphics card. While one of your photos is in use, a **Birds** row (**Off**, **Few**, **Flock**, **Lots**) sends gulls across it, in the part of the sky the converter picked, and a **Weather** row (**Off**, **Rain**, **Snow**, **Petals**, **Fireflies**, **Embers**, **Mist**) draws weather over it. With weather on, **How much** makes it **Light**, **Normal** or **Heavy**, and **Only while Claude works** makes it set in when Claude starts a turn and clear when it is done, so a glance at your background tells you whether Claude is still busy. Rain falls harder while Claude works. Each is kept with that photo. Weather asks a little more of your graphics card than gulls do, so on a slow one the photo starts a little softer. **Outside** shows the weather in your town instead: it puts `/weather real ` in the message box for you to add the town, then the photo rains, snows or mists when it does there (checked every 20 minutes; while it's dry, nothing falls), and pressing it again turns it off. **Day and night** (**Follow the sun** or **Off**) makes a photo follow the sun in your town: warmer as the sun gets low, a blue hour after sunset, darker and cooler at night with a few stars twinkling where the sky is dark, and light again at dawn. The sun's height is worked out on your computer from the town and the time, every 2 minutes, and the photo eases from one to the next; by day the photo is exactly as it is. **Shuffle** puts a different background on **Each day** or in **Each chat**, from My backgrounds (or from the Live ones until you have two of your own). **When Claude needs you** (**Glow**, the default, or **Off**): while a question or a permission prompt waits for your answer, Live backgrounds and photos glow softly along the bottom, breathing slowly, so you notice from across the room; it fades once you answer. **When tests pass or Claude commits** (**Celebrate**, the default, or **Off**): when a command Claude runs passes its tests, makes a commit or pushes one, rings of gold light roll out from the bottom of a Live background or photo for about two seconds (on the desktop, where those play; a scene, the phone and reduced motion show none). Backgrounds Claude draws for you are kept in **My backgrounds** (up to 12), each with **Remove**.
  - **Done** folds the studio to one line, and **Open themes** opens it again. A new `/customize` folds the old one and opens a fresh one at the end of the conversation.
  - On the terminal, VS Code and the phone app, cards show colour blocks instead of pictures, and you press a theme's name to apply it.
- **The theme strip**, above the message box: your current theme (✓), then favourites, recent themes and the rest, as many as fit. **‹ ›** page through them and a chip applies its theme (Undo works for it too). **All themes** puts `/customize` in the message box: press Enter to open the studio. **✕** hides the strip, and **More → Theme strip** in the studio brings it back.
- **`/blocks`** shows or hides the blocks dashboard. (Claude Code has a `/dashboard` of its own.)
- **Edit layout** (on the dashboard) shows every place and what's in it. Select a block, then press a place, or drag it (desktop and terminal): while you drag, the other blocks make room where it would land and the place under the pointer lights up. Click a block in the drag area to select it, and the arrow keys move it. Arrangements are 1, 2 or 3 columns, List, or Free. Each block can be small, medium or wide, kept per project, or removed.

### Blocks

| Shows | Source |
| --- | --- |
| Context-window fill | `context` |
| 5-hour and weekly usage limits | `limits` |
| Session cost | `cost` |
| Model | `model` |
| Git branch, files changed and commits to push | `branch` |
| Turns and tool calls this session | `turns`, `tools` |
| Clock (updates each minute) | `clock` |
| Weather now and today in your town (°C, every 20 minutes) | `weather` |
| Anything Claude or a code block fills in | `manual` |

A manual block marked **per project** keeps its content separately for each project folder (for example, open PRs per repository). Blocks show as a number, a list, a progress bar or text.

In the desktop app, the phone app and VS Code each block is a card with its number large. Cost and tool calls get bars of what each turn added, the clock a face whose hands turn, the weather a small moving picture of the sky with today's high, low and chance of rain, the branch how many files changed and commits wait to be pushed (red on a conflict), usage limits a bar each with when they reset, and the context ring sweeps on from where it was. The pictures take your look's accent colour, and they hold still when your system asks for reduced motion. The terminal shows the same cards as text.

Examples Claude can start from (it gets these from the tools):

```json
{ "v": 1, "preset": "ocean", "colors": { "label": "Rainy evening" },
  "backdrop": { "scene": "ccc-tide", "glass": { "blur": 18, "opacity": 0.7 } },
  "style": { "Text": { "fontFamily": ["serif"], "fontSize": 16, "lineHeight": 24 } } }
```

```json
{ "id": "open-prs", "title": "Open PRs", "layout": "list", "source": "manual", "perProject": true }
```

### Code blocks

For information that refreshes by itself (weather, a build status, anything a script can work out), there is a code-block template in [`templates/code-block`](templates/code-block). Ask Claude to "make a code block that shows ...", or follow the template's README to do it by hand.

A code block is **your own code** and runs with the full powers of a Claude Code mod: files, commands and the network. Only install code blocks you trust. CCCustomized still checks everything a code block sends. A code block can only change the blocks it made (at most 8), can't read other blocks, and can never change your look.

## Other visual plugins

Only one theme can be active in the app at a time, so CCCustomized shares:

- Where another plugin sets something (say, its own background), **theirs wins** and your look fills in the rest.
- CCCustomized never takes over another plugin's animated background. If one is showing when you change your look, the change shows from your next session, or press **Apply now** to replace their background.
- Reset removes only your look. Another plugin's look stays.
- `/customize` shows which parts another plugin controls.

## Security and privacy

- CCCustomized reads no files except a background drawing Claude names for it (an `.svg`, such as a converted photo, and the phone drawing beside it, checked like any drawing); it runs no commands and calls no AI model (a branch block asks the app for your project's git status after each turn, on your computer, only while one exists). It uses the network only while you have real weather on (`/weather real <town>`): it sends the town's name to Open-Meteo's free place search once, then the town's coordinates to Open-Meteo's forecast every 20 minutes for the weather there now. Day and night (`/bg sun <town>`) sends only the town's name to that place search, once; the sun after that is worked out on your computer. A weather block sends the town's coordinates to Open-Meteo's forecast every 20 minutes, and only while you have one. No account, key or anything else about you is sent; `/weather real off` stops it. Otherwise it only uses the app's theme, display, storage, and read-only session information (usage, model, branch, turns).
- When you ask for a photo background on Windows, Claude runs the photo helper ([`tools/photo-server.ps1`](tools/photo-server.ps1)). It shows your photo and the converter page to Claude's browser pane on your own computer only (localhost, behind a random address), writes the drawing beside the photo and stops. Nothing is uploaded.
- Everything from outside (Claude, code blocks, saved settings) is checked before it is used. Bad values are refused with a message naming the field, and your current look stays.
- Custom background drawings must be pure vector drawings: no images, scripts, links or embedded fonts. The app checks them again before drawing.
- The tools follow your permission rules. Your settings are stored only on your computer, by Claude Code.

## Speed

The look is applied once when a session starts and once when you change it. Block information refreshes at the end of each turn. The only timers are the clock block's, once a minute and only while a clock block exists, real weather's, every 20 minutes and only while it is on, day and night's, every 2 minutes and only while it is on (it works the sun out, with no network), and the weather block's, every 20 minutes and only while one exists. Nothing else polls in the background. The glow while Claude waits for you costs a Live background up to about 6% of its frame time on a slow graphics card, and nothing measurable on a fast one. Celebrations cost nothing while none plays, but the app plans each background for the moment one does: on a slow graphics card a Live background draws about 1 to 5% softer (light, hyperspace, swarm, liquid and smoke, drawn sharper than your screen, 8 to 12%) and a photo 1 to 3%; on a fast one, at most 2%. `/bg celebrate off` does not win that back, as it only stops them playing. Day and night costs a photo nothing by day; around sunset and at night about 0.4 ms of each frame on a fast card, and a slow one draws the photo up to about 7% softer.

## Development

```
claude plugin test .
claude plugin validate .
```

How blocks should look (layout, colours, type sizes, states) is in [`STYLE.md`](STYLE.md).

## Licence

CCCustomized is source-available, not open source. You may install and use it for noncommercial purposes under the [PolyForm Strict License 1.0.0](LICENSE). You may not copy it into other work, change it, redistribute it, or use its code, drawings, themes or documentation to train AI models or to have them reproduce it. The full terms are in [LICENSE](LICENSE).
