# Volume 3D Studio

A browser tool for making 3D renders of simple elements: pick a shape, an icon, a word or your own model, give it a material, place it in a real photographed space, turn it to any angle and export the image.

Built with [three.js](https://threejs.org/) and [Vite](https://vitejs.dev/). No backend: everything renders on your machine.

![An uploaded SVG logo extruded in fluted glass, Dusk space](docs/screenshot-svg-logo.webp)

<table>
  <tr>
    <td><img src="docs/screenshot-chrome-knot.webp" alt="Chrome knot in the Sunset space"></td>
    <td><img src="docs/screenshot-glass-text.webp" alt="3D text in dispersion glass, Coast space"></td>
  </tr>
  <tr>
    <td align="center">Chrome knot</td>
    <td align="center">3D text in dispersion glass</td>
  </tr>
</table>

## Features

- **Elements.** 12 built-in shapes, 12 icons, 3D text, your own SVG (extruded into 3D) and your own `.glb` / `.gltf` models.
- **Materials.** Plastic, matte, chrome, brushed metal, worn gold, concrete, glass with spectral dispersion, frosted glass, fluted glass and ice. Each has its own settings, plus colour swatches and a custom colour.
- **Spaces.** 10 real 360° panoramas (city, rain, coast, snow, sunset, night sky, loft and more) and 2 studio backdrops. The panorama lights the object, shows in its reflections and is projected onto the ground, so the object stands in the scene and casts a shadow there.
- **Animation.** Some spaces have animated layers: rain with ripples, mist, snow, dust and drifting clouds.
- **Camera.** Free orbit, preset angles (front, 3/4, top, low, iso), lens, distance and a turntable mode.
- **Export.**
  - Formats: PNG, JPEG, SVG (the render inside an SVG file) and SVG vector (flat-shaded polygons).
  - Background: with the space, or the object only on a transparent background.
  - Aspect ratios 16:9, 1:1, 4:3, 3:4, 9:16; sizes 1K, 2K, 4K.
  - All export settings live in one place, under the Export button at the top.
  - One view, or 4 standard angles (front, 3/4 right, 3/4 left, top) saved as 4 files.

## Getting started

The tool runs on a small local server. Setting it up takes a minute.

1. **Install [Node.js](https://nodejs.org/)** (the LTS version, 18 or newer). Only needed once.

2. **Open a terminal in the project folder.**
   - Windows: open the folder, right-click an empty space → **Open in Terminal**.
   - macOS: right-click the folder in Finder → **New Terminal at Folder**.

3. **Type these commands, pressing Enter after each.**

   Only the first time, to download what the tool needs:

   ```bash
   npm install
   ```

   Then start the tool:

   ```bash
   npm run dev
   ```

4. **Open http://localhost:5173** in your browser: click the link or type the address.

Keep the terminal open while you use the tool. To stop it, press `Ctrl+C` in the terminal.

> Opening `index.html` by double-click does not work: browsers block the modules and panoramas for pages opened from disk. The page shows these same steps instead.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload. |
| `npm run build` | Production build into `dist/`. It needs a web server, because the panoramas are loaded from `dist/env/`. |
| `npm run preview` | Serves the production build locally. |
| `npm run build:single` | `dist/volume.html`: JS and CSS inlined into one page. It still loads the panoramas from `env/` next to it. |
| `npm run build:standalone` | Fully self-contained pages with every panorama embedded. They open by double-click, with no server and no internet. See below. |
| `npm run fetch-envs` | Downloads the panoramas from Poly Haven into `public/env/`. |
| `npm run pack-hdr` | Packs each `public/env/*.hdr` into a lossless `*.rgbe.png`. Run `fetch-envs` first. See below. |

### Self-contained build

You can build a single HTML file with the whole tool inside. It opens by double-click, with no install, no server and no internet, so it is the easiest way to share the tool with someone.

These files are **not included in the repository**. To build them, run `npm install` once (see Getting started), then:

```bash
npm run build:standalone
```

It creates two files in the `dist/` folder:

| File | Backgrounds | Size |
| --- | --- | --- |
| `dist/volume-standalone.html` | 4096×2048 (from `build/env-4k/`) | ~36 MB |
| `dist/volume-standalone-8k.html` | 8192×4096 (from `public/env/`) | ~89 MB |

Use the 4K file to send to someone. The only thing still fetched online is the DM Sans web font; without internet a system font is used instead.

## Project structure

```
index.html              page layout: top bar, element strip, settings panel
src/
  main.js               UI wiring, app state, export and download
  viewer.js             renderer, camera, spaces, object placement, PNG/JPEG/SVG export
  materials.js          materials, including the custom glass shader
  envs.js               HDR loading, studio light rigs, sun detection
  spaces.js             the list of spaces and their settings
  effects.js            animated layers: rain, ripples, mist, snow, dust
  shapes.js             procedural shapes, icons, SVG and text to geometry
  thumbs.js             live-rendered thumbnails for the pickers
  style.css             styles
scripts/
  fetch-envs.mjs        downloads panoramas from Poly Haven
  pack-hdr.mjs          packs .hdr files into lossless PNGs
  build-single.mjs      single-page build
  build-standalone.mjs  self-contained build with embedded assets
public/env/             panoramas: packed 1K HDR (.rgbe.png), 8K JPG backgrounds, thumbnails
build/env-4k/           4K copies of the backgrounds for the lighter standalone build
docs/                   screenshots for this README
```

## How the spaces work

Each panorama space uses two files:

- **A 1K HDR for light.** It lights the object, shows in reflections and gives the direction of the sun, which is found as the brightest point of the panorama.
- **An 8K JPG for the background.** It is what you see behind the object.

HDR files are shipped as **`.rgbe.png`**, so that only standard image formats are needed. The original `.hdr` files are not in the repository; `npm run fetch-envs` downloads them again when you need to re-pack.

- The PNG is twice as wide as the HDR.
- The left half holds the R, G, B mantissas; the right half holds the shared exponent.
- The packing is lossless. The page decodes it back to floating-point light values (`decodeRgbePng` in `src/envs.js`).

To add a space:

1. Add the Poly Haven asset id to `scripts/fetch-envs.mjs`.
2. Run `npm run fetch-envs`, then `npm run pack-hdr`.
3. Add a thumbnail (240×180 JPG) to `public/env/thumbs/`.
4. Add an entry to `SPACES` in `src/spaces.js`.

## Importing SVG

An uploaded SVG is extruded into a 3D object, with depth and bevel controls.

- Only **filled** shapes are used.
- Lines drawn as strokes are skipped. Convert them to outlines first: *Outline stroke* in Figma, *Object → Path → Outline Stroke* in Illustrator.
- Text must be converted to outlines.
- Colours, gradients and embedded raster images in the SVG are ignored. The whole object gets one material from the panel.

## Export formats

| Format | What you get |
| --- | --- |
| PNG | The render, with the space or transparent. |
| JPEG | The render as a lighter file. Without the background, the object is placed on white, since JPEG has no transparency. |
| SVG | An SVG file that contains the PNG render. Use it where an `.svg` file is required. It is not vector artwork. |
| SVG vector | True vector: every visible face is a flat-filled polygon, lit by a fixed light rig. Scales without limit and every face can be recoloured. The space and the materials (reflections, glass, textures) are not included, only the object's colour with light and shade. Best for faceted shapes, icons and text; smooth shapes produce many small faces. |

## Known limitations

- The projected ground of a panorama gets blurry close to the object.
- Glass on very thin shapes can look greyish.
- 3D text supports Latin characters only, because of the bundled font.
- Draco-compressed models need internet access: the decoder is loaded from gstatic.com.

## Credits and licenses

- **Panoramas.** [Poly Haven](https://polyhaven.com/hdris), CC0 (public domain). Assets used:
  - `the_sky_is_on_fire`
  - `shanghai_bund`
  - `canary_wharf`
  - `potsdamer_platz`
  - `cannon`
  - `venice_sunset`
  - `snowy_park_01`
  - `kloofendal_48d_partly_cloudy_puresky`
  - `rogland_clear_night`
  - `photo_studio_loft_hall`
- **Icons.** [Material Icons](https://fonts.google.com/icons) by Google, Apache License 2.0.
- **3D text font.** Helvetiker, bundled with three.js.
- **UI font.** [DM Sans](https://fonts.google.com/specimen/DM+Sans), SIL Open Font License 1.1.
- **Project code.** © 2026 AI Pulse, MIT License, see [LICENSE](LICENSE).
- **Libraries.** [three.js](https://github.com/mrdoob/three.js) (MIT) and [Vite](https://github.com/vitejs/vite) (MIT).
