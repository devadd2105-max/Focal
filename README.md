# Focal

A photo coach that runs entirely in your browser. Drop in a photo and Focal checks the framing, light, sharpness, colour and camera settings, then draws what to fix right on the picture.

**Live site:** https://devadd2105-max.github.io/Focal/

**Your photo never leaves the page.** It is decoded and analysed locally. There is no server, no upload and no storage.

## What it checks

- **Framing:** rule of thirds, golden ratio, diagonals, centred subjects, rule of odds, leading lines and vanishing point, symmetry, reflections, frame within a frame, negative space, fill the frame, layers, repetition, isolation, headroom, Dutch angle, silhouette, low and high key, colour harmony, monochrome.
- **Impact (what makes a photo work):** how clearly the subject separates from its background, clutter, distractions at the frame edge, scattered bright highlights, the direction and hardness of the light, colour harmony and palette, depth and structure. The overall score is half fault-free technique and half impact, so a clean but plain picture no longer scores near the top. Night and low-key scenes with bright accents are not called underexposed.
- **Technical:** horizon tilt, leaning verticals, exposure, histogram, clipped highlights and shadows, contrast, sharpness against noise, colour cast, saturation.
- **Camera settings:** read from EXIF or typed in. Checks the exposure triangle (aperture, shutter, ISO), the 1/focal-length shake rule, diffraction, white balance mode, exposure compensation and flash, and suggests equivalent exposures.
- **Teaching:** names the histogram shape (balanced, underexposed, overexposed, dull, high-contrast, low-key), starting settings by situation, shooting and metering modes, white-balance presets, and questions that train the eye.
- **Crops and straighten:** tested crop suggestions with a preview, and a one-click straighten that crops to the largest clean rectangle.
- **Your goal:** say what you are trying to achieve (free text or chips). Findings are re-weighted and some "faults" are marked as deliberate, such as crushed shadows in a silhouette.

- **Before and after:** every edit (straighten, crop, fix white balance) opens a draggable before/after slider, and the edited photo can be saved.
- **Crop to a ratio:** one tap for 1:1, 4:5, 9:16, 16:9, 2:3, 3:2, A4 and more. The crop keeps the subject whole and on a strong point.
- **Cull a shoot:** drop 3 to 100 photos and Focal ranks them, groups near-duplicates (perceptual hash), and flags soft, badly exposed or tilted frames. It cannot see closed eyes or expressions.
- **Compare two shots:** side by side, with a plain explanation of why one scores higher.
- **Sharpness map and dust spots:** a soft-to-sharp heat map of the frame, and rings around isolated dark round blobs in smooth areas that look like sensor dust.
- **Colour tools:** white-balance advice with a one-click neutral preview, and a colour-blind preview (protan, deutan, tritan) with a check of whether the subject still stands out.
- **Progress over time:** optional. Scores and flagged problems are kept in this browser only (numbers and file names, never pictures) and compared across your recent photos.
- **More file types:** HEIC opens where the browser decodes it (Safari does; Chrome on Android does not). Camera RAW (DNG, CR2, NEF, ARW and others) opens from the full-size JPEG preview inside the file, not the raw sensor data.
- **Works offline:** a service worker caches the app after the first visit, so it can be installed on a phone or tablet and used with no connection.

Every finding is labelled **measured** (read from pixels) or **estimate** (a rule of thumb that can be wrong).

- **Edit suggestions:** exposure, shadows, highlights, contrast, levels, saturation and sharpening, each previewed before and after with the reason it was suggested.
- **Lens hints:** vignetting and colour fringing estimated from pixels; distortion hints from focal length only.
- **Learn and drills:** every finding has a plain-language lesson, 14 short drills with a daily pick, and shoot checklists for six situations.
- **Cull upgrades:** keep or reject override, CSV export, burst picker with a sharpness zoom, batch ZIP export (ratio, straighten), and keyboard control (press ? for the list).
- **Faces:** headroom, eye line and edge checks, and face-aware crops. These use the browser's Shape Detection API, which only some Chromium builds ship, so they are off elsewhere. The blink flag is an experimental heuristic.
- **Share card, light and dark theme, text size and a 30-second tour.**

## Limits

Focal is a rule engine with image maths, not a model. It reads your goal by matching keywords. It cannot judge emotion, story, originality, S-curves, juxtaposition or scale, so a low score does not mean a bad photograph. Dust spots are only possible spots. Ranking a shoot cannot reliably see closed eyes, expressions or the decisive moment; face and blink checks need a browser with face detection and were not tested against real faces. Colour-blind previews are simulations, not a clinical test. HEIC needs a browser that can decode it, and RAW files are read through their embedded JPEG preview.

## Run it

No build step.

```
python3 -m http.server 8000
```

Then open http://localhost:8000. Run the tests with `node --test tests/*.test.mjs` (Node 20 or later). `tests/regression.test.mjs` is a fixed set of reference photos with the findings each must and must not raise.

## How it is built

Plain ES modules. `js/analyze.js` measures a photo, `js/geometry.js` finds lines, symmetry and space, `js/checks.js` turns measurements into findings and scores, `js/intent.js` reads goals, `js/settings.js` handles camera settings, `js/crops.js` suggests crops, `js/extras.js` (dust, white balance, colour-blind preview, duplicate hashing, ranking, comparing, RAW previews), `js/history.js` (local progress), `js/multi.js` (several photos at once), `js/app.js` and `js/overlay.js` are the interface. Images are `{ w, h, data }` RGBA objects so the same code runs in the browser and in the tests.

## Licence

MIT. See `LICENSE`.

## Editor layout

Once a photo is open, Focal switches to a photo-editor style workspace on wide screens: a dark stage for the picture, a tool strip and histogram beneath it, and a side panel with slider-style scores. Shortcuts: G cycles the grid, J shows clipping, O subject, H horizon, F focus, E empty space, N lines, L lights out. On phones the page stays stacked.
