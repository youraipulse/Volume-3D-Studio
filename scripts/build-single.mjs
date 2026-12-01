// Builds the app with Vite and inlines the JS and CSS into one HTML file.
//   dist/volume.html          — standalone page, opens by double-click, easy to send
//   dist/volume-artifact.html — same page without the <html>/<head>/<body> skeleton,
//                               for publishing as a claude.ai artifact
import { build } from 'vite';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

await build({ root, base: './', logLevel: 'warn', build: { outDir: dist, emptyOutDir: true } });

const assetsDir = join(dist, 'assets');
const files = readdirSync(assetsDir);
const js = files.filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(assetsDir, f), 'utf8')).join('\n');
const css = files.filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(assetsDir, f), 'utf8')).join('\n');

let html = readFileSync(join(dist, 'index.html'), 'utf8');
html = html
  .replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>\s*/g, '')
  .replace(/<link rel="stylesheet"[^>]*href="\.\/assets\/[^"]+"[^>]*>\s*/g, '');

const style = `<style>\n${css}\n</style>`;
const script = `<script type="module">\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`;

// Function replacers: the minified JS contains "$'" / "$&", which a string replacement would expand.
const full = html
  .replace('</head>', () => `${style}\n</head>`)
  .replace('</body>', () => `${script}\n</body>`);
writeFileSync(join(dist, 'volume.html'), full);

// Artifact variant: title + meta + fonts + style first, then body content and script.
const head = full.match(/<head>([\s\S]*?)<\/head>/)[1]
  .replace(/<meta charset[^>]*>\s*/i, '')
  .replace(/<meta name="viewport"[^>]*>\s*/i, '');
// The bundled JS itself may contain "</body>", so cut at the LAST closing tag.
const body = full.slice(full.indexOf('<body>') + '<body>'.length, full.lastIndexOf('</body>'));
writeFileSync(join(dist, 'volume-artifact.html'), `${head.trim()}\n${body.trim()}\n`);

const kb = (s) => `${Math.round(Buffer.byteLength(s) / 1024)} KB`;
console.log(`dist/volume.html          ${kb(full)}`);
console.log(`dist/volume-artifact.html ${kb(head + body)}`);
