// 生成内置中文标签词典：public/tagdict.json
// 数据源：GuWuW/danbooru-dict tags.csv（tag,category,count,aliases,中文）
// 用法：node tools/build-tagdict.mjs [数量，默认 20000]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const N = Number(process.argv[2] || 30000);
const CACHE = new URL('../.cache/tags.csv', import.meta.url); // _dev/.cache
const OUT = new URL('../../public/tagdict.json', import.meta.url);

const SRC = 'https://raw.githubusercontent.com/GuWuW/danbooru-dict/main/tags.csv';

if (!existsSync(CACHE)) {
  mkdirSync(new URL('../.cache/', import.meta.url), { recursive: true });
  console.log('下载词典源 ...');
  execFileSync('curl', ['-sSL', '--proxy', 'http://127.0.0.1:7897', '-m', '120', '-o', CACHE.pathname, SRC], {
    stdio: 'inherit',
  });
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (c === '\r') i++;
    } else if (c === '\r') { /* skip */ }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const rows = parseCsv(readFileSync(CACHE, 'utf8'));
const items = [];
for (const r of rows) {
  if (!r || r.length < 5) continue;
  const [tag, , countStr, aliases, zh] = r;
  const count = Number(countStr) || 0;
  const name = (tag || '').trim();
  const cn = (zh || '').trim();
  if (!name || !cn || name === cn) continue;
  items.push({ name, count, cn, aliases: (aliases || '').split(',').map((x) => x.trim()).filter(Boolean) });
}

items.sort((a, b) => b.count - a.count);

const norm = (k) => k.toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim();
const dict = Object.create(null);
let n = 0;
for (const it of items) {
  if (n >= N) break;
  dict[norm(it.name)] = it.cn;
  n++;
  // 前 12000 条顺带收录别名，命中率更高
  if (n <= 12000) {
    for (const a of it.aliases) {
      const k = norm(a);
      if (k && !(k in dict)) dict[k] = it.cn;
    }
  }
}

const extra = JSON.parse(readFileSync(new URL('./tagdict-extra.json', import.meta.url), 'utf8'));
for (const [k, v] of Object.entries(extra)) dict[norm(k)] = v;

mkdirSync(new URL('../../public/', import.meta.url), { recursive: true });
writeFileSync(OUT, JSON.stringify(dict));
const bytes = Buffer.byteLength(JSON.stringify(dict));
console.log(`词条 ${Object.keys(dict).length} 条（主标签 ${n}），${(bytes / 1024 / 1024).toFixed(2)} MB → public/tagdict.json`);
