// Downloads the environment panoramas from Poly Haven (CC0) into public/env/.
// For each space: a 1K HDR (lighting + reflections) and the tone-mapped JPG (sharp background).
// URLs are taken from the Poly Haven API rather than hard-coded.
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const IDS = [
  'the_sky_is_on_fire',
  'canary_wharf',
  'shanghai_bund',
  'potsdamer_platz',
  'cannon',
  'kloofendal_48d_partly_cloudy_puresky',
  'venice_sunset',
  'snowy_park_01',
  'rogland_clear_night',
  'photo_studio_loft_hall',
];

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'env');
await mkdir(out, { recursive: true });

const exists = async (p) => !!(await stat(p).catch(() => null));

async function get(url, dest) {
  if (await exists(dest)) return console.log('  have', dest);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(dest, buf);
  console.log(`  got  ${dest.split(/[\\/]/).pop()}  ${(buf.length / 1e6).toFixed(1)} MB`);
}

for (const id of IDS) {
  console.log(id);
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  await get(files.hdri['1k'].hdr.url, join(out, `${id}_1k.hdr`));
  await get(files.tonemapped.url, join(out, `${id}.jpg`));
}
console.log('done');
