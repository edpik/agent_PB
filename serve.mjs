import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';

const root = fileURLToPath(new URL('./public', import.meta.url));
const portArg = process.argv.indexOf('--port');
const port = Number(process.env.PORT ?? (portArg >= 0 ? process.argv[portArg + 1] : 3000));
const contentTypes = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  woff2: 'font/woff2',
  txt: 'text/plain; charset=utf-8'
};

http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const path = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!path.startsWith(root + sep)) {
      res.writeHead(404).end();
      return;
    }
    const body = await readFile(path);
    res.writeHead(200, {
      'Content-Type': contentTypes[path.split('.').at(-1)] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff'
    }).end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404).end('Страница не найдена');
  }
}).listen(port, '0.0.0.0', () => console.log(`Агент ПБ · http://localhost:${port}`));
