import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const publicDir = new URL('../public/', import.meta.url);
const outputDir = new URL('../demo/', import.meta.url);
const read = (file) => readFile(new URL(file, publicDir));

const [html, stylesheet, license, bundle] = await Promise.all([
  read('index.html').then((buffer) => buffer.toString()),
  read('styles.css').then((buffer) => buffer.toString()),
  read('assets/Inter-OFL.txt').then((buffer) => buffer.toString()),
  build({
    entryPoints: [fileURLToPath(new URL('app.js', publicDir))],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    write: false
  })
]);

let css = stylesheet;
for (const font of ['inter-cyrillic.woff2', 'inter-latin.woff2']) {
  const bytes = await read('assets/' + font);
  css = css.replace('./assets/' + font, 'data:font/woff2;base64,' + bytes.toString('base64'));
}

const cssTag = '<style>\n/*\n' + license + '*/\n' + css + '</style>';
const scriptTag = '<script type="module">\n' + bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>';
const result = html
  .replace('<link rel="stylesheet" href="./styles.css">', () => cssTag)
  .replace('<script type="module" src="./app.js"></script>', () => scriptTag);

if (result.includes('src="./app.js"') || !result.includes('data:font/woff2;base64,')) {
  throw new Error('В демо остались внешние зависимости.');
}

await mkdir(outputDir, { recursive: true });
await writeFile(new URL('agent-pb.html', outputDir), result);
