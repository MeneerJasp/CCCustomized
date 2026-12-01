---
name: photo-background
description: Make a photo or picture file the person's CCCustomized background in one step. Claude converts it on this computer, applies it and matches the app's colours to it. Use when the person asks to use a photo, picture, wallpaper or image file as their background.
---

# A photo as the background

The app shows only vector drawings, so a photo is first redrawn by the converter page `tools/photo-to-background.html`, which is two folders up from this skill's folder. On Windows, `tools/photo-server.ps1` runs that page for you, so the person only names the photo.

1. **Get the file.** You need the photo's path on this computer: jpg, png, webp, gif, bmp or avif. If the person attached an image without a path, ask where the file is saved. For HEIC, ask them to save it as JPEG first.

2. **Start the helper** in the background:
   `powershell -NoProfile -ExecutionPolicy Bypass -File "<plugin>\tools\photo-server.ps1" -Photo "<photo>"`
   - Write both paths the Windows way (`C:\...`).
   - The helper serves the page and the photo on localhost only, behind a random token, and writes the drawing beside the photo as `<name> background.svg`.
   - Add `-Smooth` for a picture enlarged from a smaller one whose outlines step like stairs, such as an anime still or a screenshot.
   - Add `-Glyphs` only if the person wants the most detail and keeps the app maximised on a 1920 × 1080 screen. Away from that window size, a glyph photo shows softer.
   - The helper's first line of output is an address.

3. **Open that address** in the built-in browser (`preview_start` with `url`). Don't click anything.
   - The page converts the photo in about 30 seconds (about 45 with `-Smooth`), sends the drawing back with a second one for phones, and the helper exits.
   - Wait for the exit notice. Don't poll.
   - If the browser asks the person to allow the localhost site, wait for them.

4. **Apply it** with one call to the `look` tool, using what the helper printed:
   `{"action":"set","merge":true,"look":{"v":1,"seed":"<Theme colour>","backdrop":{"scene":"ccc-custom","name":"<a few words>","svgFile":"<Saved path>"}}}`
   - The seed turns the photo's own colour into the app's theme (accent and tinted surfaces, both modes). Leave `seed` out if the person wants to keep their colours.
   - If the reply says another mod's background is showing, ask whether to replace it now. On a yes, call `{"action":"apply_now"}`.
   - Never read or paste the .svg yourself: it is about 125,000 characters.
   - The look tool takes the phone drawing (`<name> phone.svg`, printed as Phone drawing) from beside the Saved file by itself: don't name it.

5. **Tidy up.** Close the browser tab. Then tell the person:
   - the background is set, and its colour is now their theme;
   - the two drawing files are beside the photo. They may delete them, because My backgrounds keeps a copy.

## If something goes wrong

- **Exit 2:** the file is not a picture the browser opens. **Exit 4:** the page never answered within 10 minutes. **Exit 5:** the page could not convert the photo, and the helper printed the reason. Tell the person what it printed.
- **Not on Windows, or no PowerShell:** the person converts the photo by hand. They open `tools/photo-to-background.html` in Chrome or Edge, drop the photo on it and press **Download background.svg**. Then use that file as `svgFile` in step 4. The page also shows the theme colour in its report line.
