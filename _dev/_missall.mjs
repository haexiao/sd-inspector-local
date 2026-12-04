// 统计真实图提示词里「词典没收录」的段，用来决定词典要补什么
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import extractChunks from 'png-chunks-extract';
import * as pngChunkText from 'png-chunk-text';

const DIR = process.argv[2] || 'F:/LLMs/sd-ComfyUI-aki/ComfyUI-aki-v3/ComfyUI/output';
const DICT_PATH = process.argv[3] || 'public/tagdict.json';
const dict = JSON.parse(readFileSync(DICT_PATH, 'utf8'));

const norm = (s) => s.toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim();
const strip = (seg) =>
  seg
    .replace(/<\s*([a-z_]+)\s*:\s*([^:<>]+?)(?::[-\d.]+)?\s*>/gi, (_m, t, n) => `${t}:${n.trim()}`)
    .replace(/\\([()[\]{}|])/g, '$1')
    .replace(/:[-+]?\d*\.?\d+/g, '')
    .replace(/[()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const splitAll = (text) => {
  const out = [];
  let buf = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') { buf += text.slice(i, i + 2); i++; continue; }
    if (c === ',') { out.push(buf); buf = ''; continue; }
    buf += c;
  }
  out.push(buf);
  return out.map((x) => x.trim()).filter(Boolean);
};

function textOf(node, byId, depth = 0) {
  if (!node || depth > 8) return '';
  const i = node.inputs || {};
  if (typeof i.text === 'string' && i.text.trim()) return i.text;
  if (typeof i.value === 'string' && i.value.trim()) return i.value;
  const keys = Object.keys(i).filter((k) => /^(strings?|text)[_-]?[a-z0-9]+$/i.test(k));
  if (keys.length) {
    keys.sort((a, b) => (Number((a.match(/(\d+)$/) || [])[1] || 0)) - (Number((b.match(/(\d+)$/) || [])[1] || 0)));
    const sep = String(i.delimiter ?? i.separator ?? '');
    return keys.map((k) => {
      const v = i[k];
      const src = Array.isArray(v) ? byId.get(String(v[0])) : null;
      return src ? textOf(src, byId, depth + 1) : typeof v === 'string' ? v : '';
    }).filter((x) => x.trim()).join(sep);
  }
  const parts = [];
  for (const v of Object.values(i)) {
    if (Array.isArray(v) && typeof v[0] === 'string') {
      const t = textOf(byId.get(v[0]), byId, depth + 1);
      if (t.trim()) parts.push(t);
    }
  }
  return parts.join('\n');
}

const files = readdirSync(DIR).filter((f) => f.toLowerCase().endsWith('.png')).slice(0, Number(process.argv[4] || 60));
const miss = new Map();
let total = 0;
let hit = 0;

for (const f of files) {
  let chunks;
  try { chunks = extractChunks(new Uint8Array(readFileSync(join(DIR, f)))); } catch { continue; }
  const byName = Object.fromEntries(chunks.filter((c) => c.name === 'tEXt' || c.name === 'iTXt')
    .map((c) => (c.name === 'iTXt'
      ? { keyword: 'iTXt', text: new TextDecoder().decode(c.data.filter((x) => x !== 0)) }
      : pngChunkText.decode(c.data)))
    .map((x) => [x.keyword, x.text]));
  if (!byName.prompt) continue;
  let j;
  try { j = JSON.parse(byName.prompt); } catch { continue; }
  const nodes = new Map(Object.entries(j).map(([id, v]) => [id, { inputs: v.inputs || {}, cls: v.class_type }]));
  const sampler = [...nodes.entries()].find(([, n]) => /KSampler/i.test(n.cls));
  if (!sampler) continue;
  const [, s] = sampler;
  const posSrc = nodes.get(String((s.inputs.positive || [])[0] || ''));
  const negSrc = nodes.get(String((s.inputs.negative || [])[0] || ''));
  for (const t of [textOf(posSrc, nodes), textOf(negSrc, nodes)]) {
    for (const seg of splitAll(t)) {
      const base = strip(seg);
      if (!base) continue;
      total++;
      const key = norm(base);
      if (dict[key]) { hit++; continue; }
      miss.set(base, (miss.get(base) || 0) + 1);
    }
  }
}

console.log(`段总数 ${total}，命中 ${hit}（${((hit / total) * 100).toFixed(1)}%），未收录 ${miss.size} 种`);
console.log('\n未收录（按出现次数）：');
[...miss.entries()].sort((a, b) => b[1] - a[1]).slice(0, 400).forEach(([k, v]) => console.log(`  ${v}× ${k}`));
