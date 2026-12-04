// 零依赖静态服务器：把 dist/ 跑在 http://127.0.0.1:8977
// · 端口被别的程序占用时自动顺延
// · 如果是本项目的旧实例在跑，直接复用（不再起第二个服务器，也不再额外开页面）
// · 打开浏览器只在「本次真的启动了服务」时做一次
// 用法：node serve.mjs [端口] [--open]   或   NO_OPEN=1 node serve.mjs
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('./dist', import.meta.url)));
const args = process.argv.slice(2);
const portArg = args.find((a) => /^\d+$/.test(a));
const START_PORT = Number(portArg || process.env.PORT || 8977);
const FORCE_OPEN = args.includes('--open');
const MAX_TRIES = 20;
const HOST = '127.0.0.1';
const NO_OPEN = process.env.NO_OPEN === '1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
};

if (!existsSync(ROOT)) {
  console.error(`[!] 找不到构建产物：${ROOT}\n    先执行 npm install && npm run build`);
  process.exit(1);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/__ping') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, pid: process.pid }));
      return;
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const target = normalize(join(ROOT, pathname));
    if (!target.startsWith(ROOT)) {
      res.writeHead(403).end('403');
      return;
    }
    let file = target;
    const info = await stat(file).catch(() => null);
    if (!info || info.isDirectory()) file = join(ROOT, 'index.html'); // SPA 回退
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Service-Worker-Allowed': '/',
    });
    res.end(body);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(String(e));
  }
});

function openBrowser(url) {
  if (NO_OPEN) return;
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '""', url], { stdio: 'ignore', detached: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
    } else {
      spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
    }
  } catch {
    /* 打不开就算了 */
  }
}

/** 这个端口上跑的是不是本项目的实例？ */
async function isOurServer(port) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 900);
    const res = await fetch(`http://${HOST}:${port}/`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return false;
    const html = await res.text();
    return html.includes('法术解析') || html.includes('stable-diffusion-inspector') || html.includes('/assets/index.');
  } catch {
    return false;
  }
}

function listen(port, attempt = 0) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && attempt < MAX_TRIES) {
      listen(port + 1, attempt + 1);
    } else {
      console.error(`[!] 启动失败：${err.message}`);
      process.exit(1);
    }
  });
  server.listen(port, HOST, () => {
    const url = `http://${HOST}:${port}/`;
    console.log('');
    console.log(`  法术解析本地版已启动： ${url}`);
    if (port !== START_PORT) console.log(`  （${START_PORT} 被别的程序占用，已顺延到 ${port}）`);
    console.log('  把图片拖进页面即可；按 Ctrl+C 或关闭本窗口即停止服务。');
    console.log('');
    openBrowser(url);
  });
}

// 关掉控制台窗口后，父 cmd 会先消失；这里 2 秒探测一次，及时退出，别留下「关了还在跑」的僵尸服务
if (process.env.NO_PARENT_WATCH !== '1') {
  const PARENT = process.ppid;
  const timer = setInterval(() => {
    try {
      process.kill(PARENT, 0);
    } catch {
      console.log('\n[!] 启动窗口已关闭，服务退出。');
      process.exit(0);
    }
  }, 2000);
  timer.unref?.();
}

process.on('SIGHUP', () => process.exit(0));
process.on('SIGBREAK', () => process.exit(0));

process.on('SIGINT', () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 300);
});

// 已有实例 → 复用，不再起第二个进程，默认也不再额外开页面
if (await isOurServer(START_PORT)) {
  const url = `http://${HOST}:${START_PORT}/`;
  console.log('');
  console.log(`  本程序已经在另一个窗口里运行： ${url}`);
  console.log('  直接看浏览器里的页面即可；要停止服务，关掉那个窗口。');
  console.log('');
  if (FORCE_OPEN) openBrowser(url);
  process.exit(2);
}

listen(START_PORT);
