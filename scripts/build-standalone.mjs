// Builds fully self-contained HTML files that open by double-click, with no server and no
// internet (except the web font, which falls back to a system font offline).
// Every panorama, HDR and thumbnail is embedded as a data: URL in window.__VOLUME_ASSETS.
//
//   dist/volume-standalone.html      backgrounds at 4096×2048 (light, recommended)
//   dist/volume-standalone-8k.html   backgrounds at 8192×4096 (sharpest, heavy)
//
// Needs the 4K copies in build/env-4k/ (made from public/env/*.jpg).
import { build } from 'vite';
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const env = join(root, 'public', 'env');
const env4k = join(root, 'build', 'env-4k');

await build({ root, base: './', logLevel: 'warn', build: { outDir: dist, emptyOutDir: true } });

const assetsDir = join(dist, 'assets');
const files = readdirSync(assetsDir);
const js = files.filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(assetsDir, f), 'utf8')).join('\n');
const css = files.filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(assetsDir, f), 'utf8')).join('\n');

let html = readFileSync(join(dist, 'index.html'), 'utf8')
  .replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>\s*/g, '')
  .replace(/<link rel="stylesheet"[^>]*href="\.\/assets\/[^"]+"[^>]*>\s*/g, '');

const dataUrl = (path, mime) => `data:${mime};base64,${readFileSync(path).toString('base64')}`;

function assets(bgDir) {
  const out = {};
  for (const f of readdirSync(env)) {
    if (f.endsWith('.rgbe.png')) out[`env/${f}`] = dataUrl(join(env, f), 'image/png');
    if (f.endsWith('.jpg')) {
      const p = existsSync(join(bgDir, f)) ? join(bgDir, f) : join(env, f);
      out[`env/${f}`] = dataUrl(p, 'image/jpeg');
    }
  }
  for (const f of readdirSync(join(env, 'thumbs'))) {
    out[`env/thumbs/${f}`] = dataUrl(join(env, 'thumbs', f), 'image/jpeg');
  }
  return out;
}

function write(name, bgDir) {
  const data = `<script>window.__VOLUME_ASSETS = ${JSON.stringify(assets(bgDir))};</script>`;
  const style = `<style>\n${css}\n</style>`;
  const script = `<script type="module">\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`;
  // function replacers: the bundle contains "$&"-like sequences
  const out = html
    .replace('</head>', () => `${style}\n</head>`)
    .replace('</body>', () => `${data}\n${script}\n</body>`);
  const path = join(dist, name);
  writeFileSync(path, out);
  console.log(`dist/${name}  ${(statSync(path).size / 1e6).toFixed(1)} MB`);
}

write('volume-standalone.html', env4k);
write('volume-standalone-8k.html', env);
