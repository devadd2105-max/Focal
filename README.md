# Focal

A photo coach that runs in your browser. Drop in a photo: machine-learning models find the faces, eyes, people and objects, a rule-based coach checks framing, light, sharpness, colour and camera settings, and Focal draws what to fix right on the picture.

**Live site:** https://devadd2105-max.github.io/Focal/

**Analysis stays on your device.** Photos are decoded and analysed locally, with no Focal server. The one exception is optional: if you press **Send to Gemini** with your own API key, that photo goes to Google.

## The workspace
- **Studio:** choose a photo, check the preview, then analyse. Analysis preferences are optional.
- **Sample gallery:** openly licensed photographs (NASA, SpaceX, and two CC0 photos via scikit-image) and drawn practice scenes.
- **Library:** photos you choose to save, with feedback and notes, kept in your browser only.
- **Learn:** lessons, shooting guides, challenges and checklists.
- **Ask Focal:** optional questions about a photo, answered by Gemini with your own key.

## Machine learning and AI

- **Faces, eyes, bodies and objects** (on device): models from [Human](https://github.com/vladmandic/human), MIT. They drive the subject choice, blink and eye-focus checks, face light, crops through joints, eye line and room to look into.
- **Aesthetic rating** (on device): a MobileNet [NIMA](https://arxiv.org/abs/1709.05424) model from [idealo](https://github.com/idealo/image-quality-assessment), Apache 2.0, trained on about 255,000 photo-contest pictures rated by their contestants (AVA). It gives a 1 to 10 rating, is shown beside the score and is not part of it.
- **Ask Gemini** (optional, off until you use it): your key stays in your browser and is never part of this repository. The photo is re-encoded without camera data or location before it is sent. Google may use free-tier content to improve its products, and requires API users to be 18 or over.
- The score and the findings come from readable rules, so every one can be traced to a measurement.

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
- **Cull a shoot:** drop 3 to 100 photos and Focal ranks them, groups near-duplicates (perceptual hash), and flags soft, badly exposed or tilted frames. It flags likely blinks and soft eyes, but cannot judge expressions.
- **My shooting habits:** add photos or a whole folder and see which cameras, lenses, focal lengths, apertures, shutter speeds, ISO values, modes, times of day and months you actually use. Tap any bar to filter the other charts, and export the list as CSV. Only the camera data is read.
- **Compare two shots:** side by side, with a plain explanation of why one scores higher.
- **Inspect:** colour scope with a skin-tone line, palette hex values, pixel inspector (RGB, hex, Lab), single channels and bit planes, frequency spectrum, and hints of editing (file details, copied patches, error levels, grain). The hints are not proof.
- **Simple view:** one button hides the more technical tabs.
- **For editors:** XMP sidecars with star ratings, colour labels and keywords for a culled shoot, and search within a shoot by what was detected.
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
- **Photo details:** device, device type, date and time, shooting mode (including Pro or manual when the file records it), lens, aperture, shutter, ISO, metering, white balance and flash, from JPEG, TIFF-based RAW, PNG, WebP and HEIC.
- **Subject advice:** recognises portraits, groups, pets, vehicles, food, objects, night, landscape and architecture, and gives starting settings and common mistakes for each.
- **Judge's view:** the twelve elements competition judges weigh, estimated where the picture allows and left as questions where it does not.
- **Share card, light and dark theme, text size and a 30-second tour.**

## Limits

The detectors and the rating are estimates and will sometimes be wrong, for example with sunworkspacees, profiles, tiny faces or unusual objects. The rating reflects the taste of one contest community and cannot say why. Focal reads your goal by matching keywords and cannot judge emotion, story, originality, juxtaposition or scale, so a low score does not mean a bad photograph. Dust spots are only possible spots. Colour-blind previews are simulations, not a clinical test. HEIC needs a browser that can decode it, and RAW files are read through their embedded JPEG preview. The models are about 25 MB, downloaded once on first use.

## Run it

No build step.

```
python3 -m http.server 8000
```

Then open http://localhost:8000. Run the tests with `node --test tests/*.test.mjs` (Node 20 or later). `tests/regression.test.mjs` is a fixed set of reference photos with the findings each must and must not raise.

## How it is built

Plain ES modules. `js/analyze.js` measures a photo, `js/geometry.js` finds lines, symmetry and space, `js/checks.js` turns measurements into findings and scores, `js/intent.js` reads goals, `js/settings.js` handles camera settings, `js/crops.js` suggests crops, `js/vision.js` and `js/aesthetic.js` run the models, `js/people.js` and `js/scene.js` judge what they find, `js/knowledge.js` holds the per-subject advice, `js/gemini.js` is the optional Gemini call, `js/habits.js` charts many photos (with [Chart.js](https://www.chartjs.org), MIT, in `vendor/`), `js/forensics.js` and `js/inspect.js` are the Inspect tab, `js/extras.js` (dust, white balance, colour-blind preview, duplicate hashing, ranking, comparing, RAW previews), `js/history.js` (local progress), `js/multi.js` (several photos at once), `js/app.js` and `js/overlay.js` are the interface. Images are `{ w, h, data }` RGBA objects so the same code runs in the browser and in the tests.

## Licence

MIT. See `LICENSE`. The models in `vision/` keep their own licences: see `vision/NOTICE.md` and `vision/aesthetic/NOTICE.md`.

## Editor layout

Once a photo is open, Focal switches to a photo-editor style workspace on wide screens: a dark stage for the picture, a tool strip and histogram beneath it, and a side panel with slider-style scores. Shortcuts: G cycles the grid, J shows clipping, O subject, H horizon, F focus, E empty space, N lines, L lights out. On phones the page stays stacked.

## Works with Shutterpath

Each fix links to the Shutterpath lesson that teaches it, and a photo can be passed either way. Both apps are served from the same web address, so the file goes through the browser's own storage (`js/bridge.js`) and is not uploaded. It is read once and then deleted.
