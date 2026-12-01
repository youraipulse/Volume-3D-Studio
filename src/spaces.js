/*
  Spaces the object can be placed in.
  - hdri:    real 360° photos from Poly Haven (CC0): a 1K HDR for light/reflections and an
             8K JPG for the visible background.
  - studio:  procedural softbox studios (envs.js) with a plain backdrop.

  ground:  camera height (m) the panorama was shot from; used to project the photo's floor
           so the object stands on it. null = the object floats (sky-only panoramas).
  radius:  how far the projected world reaches (m).
  floor:   with ground: null, still drop a soft shadow under the object (interiors, where
           projecting the floor would warp the room).
  effects: animated layers on top (see effects.js).
  drift:   slow rotation of the sky, degrees/second (only for sky-only panoramas).
*/

// horizon 125° turns the panorama's centre (what the thumbnails show) to face the default camera
export const SPACES = [
  { id: 'dusk', label: 'Dusk', kind: 'hdri', file: 'the_sky_is_on_fire', ground: 1.6, exposure: 1.0, horizon: 125, effects: ['dust'] },
  { id: 'rain', label: 'Rain', kind: 'hdri', file: 'shanghai_bund', ground: 1.6, exposure: 1.0, horizon: 125, sun: 0.15, effects: ['rain', 'ripples', 'mist'] },
  { id: 'city', label: 'City', kind: 'hdri', file: 'canary_wharf', ground: 1.7, exposure: 0.9, horizon: 305, effects: [] },
  { id: 'street', label: 'Street', kind: 'hdri', file: 'potsdamer_platz', ground: 1.7, exposure: 1.0, horizon: 125, effects: ['mist'] },
  { id: 'coast', label: 'Coast', kind: 'hdri', file: 'cannon', ground: 1.6, exposure: 1.0, horizon: 125, effects: ['mist'] },
  { id: 'sunset', label: 'Sunset', kind: 'hdri', file: 'venice_sunset', ground: 1.7, exposure: 0.9, horizon: 125, effects: ['dust'] },
  { id: 'snow', label: 'Snow', kind: 'hdri', file: 'snowy_park_01', ground: 1.6, exposure: 1.0, horizon: 125, effects: ['snow'] },
  { id: 'clouds', label: 'Clouds', kind: 'hdri', file: 'kloofendal_48d_partly_cloudy_puresky', ground: null, exposure: 1.0, horizon: 125, drift: 1.2, effects: [] },
  { id: 'stars', label: 'Stars', kind: 'hdri', file: 'rogland_clear_night', ground: 1.6, exposure: 1.6, horizon: 125, sun: 0.2, effects: [] },
  { id: 'loft', label: 'Loft', kind: 'hdri', file: 'photo_studio_loft_hall', ground: null, floor: true, exposure: 1.0, horizon: 125, effects: ['dust'] },
  { id: 'seamless', label: 'Seamless', kind: 'studio', env: 'studio', backdrop: ['#c9c9cb', '#8e8e90'], exposure: 1.0, horizon: 40, effects: [] },
  { id: 'black', label: 'Black', kind: 'studio', env: 'dramatic', backdrop: ['#1a1a1c', '#000000'], exposure: 1.0, horizon: 40, effects: [] },
];

export const spaceById = (id) => SPACES.find((s) => s.id === id) || SPACES[0];

// Relative paths: they resolve next to the page, both in dev and when published.
// The self-contained build (scripts/build-standalone.mjs) embeds every file as a data: URL
// in window.__VOLUME_ASSETS, so the page works opened straight from disk. Otherwise the
// files are fetched from the env/ folder next to the page.
const asset = (path) => globalThis.__VOLUME_ASSETS?.[path] || path;

// HDRs ship as lossless PNGs (only standard image formats can be published); see scripts/pack-hdr.mjs
export const hdrUrl = (s) => asset(`env/${s.file}_1k.rgbe.png`);
export const jpgUrl = (s) => asset(`env/${s.file}.jpg`);
export const thumbUrl = (s) => (s.kind === 'hdri' ? asset(`env/thumbs/${s.file}.jpg`) : null);

/** Short name for messages (embedded files are long data: URLs). */
export const fileLabel = (url) => (url.startsWith('data:') ? 'embedded file' : url);
