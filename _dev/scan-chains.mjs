// 统计真实工作流里「文本链」与「参数来源」的节点类型，用于针对性解析
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import extractChunks from 'png-chunks-extract';
import * as pngChunkText from 'png-chunk-text';

const DIR = process.argv[2];
const LIMIT = Number(process.argv[3] || 300);
const files = readdirSync(DIR).filter((f) => f.toLowerCase().endsWith('.png')).slice(0, LIMIT);
const textChain = {};
const paramChain = {};
const nodeClasses = {};

for (const f of files) {
  let chunks;
  try { chunks = extractChunks(new Uint8Array(readFileSync(join(DIR, f)))); } catch { continue; }
  const byName = Object.fromEntries(
    chunks
      .filter((c) => c.name === 'tEXt' || c.name === 'iTXt')
      .map((c) => (c.name === 'iTXt'
        ? { keyword: 'iTXt', text: new TextDecoder().decode(c.data.filter((x) => x !== 0)) }
        : pngChunkText.decode(c.data)))
      .map((x) => [x.keyword, x.text]),
  );
  if (!byName.prompt) continue;
  let j;
  try { j = JSON.parse(byName.prompt); } catch { continue; }
  const nodes = Object.entries(j).map(([id, v]) => ({ id, cls: String(v.class_type || ''), inputs: v.inputs || {} }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) nodeClasses[n.cls] = (nodeClasses[n.cls] || 0) + 1;
  const link = (v) => (Array.isArray(v) && v.length >= 2 && typeof v[0] === 'string' ? byId.get(v[0]) : null);
  const s = nodes.find((n) => /KSampler|SamplerCustom/i.test(n.cls));
  if (!s) continue;

  const seen = new Set();
  const chain = [];
  (function walk(n, d = 0) {
    if (!n || d > 8 || seen.has(n.id)) return;
    seen.add(n.id);
    chain.push(n.cls);
    for (const v of Object.values(n.inputs)) {
      const t = link(v);
      if (t) walk(t, d + 1);
    }
  })(link(s.inputs.positive));
  const key = chain.slice(0, 3).join(' > ');
  textChain[key] = (textChain[key] || 0) + 1;

  for (const p of ['steps', 'cfg', 'sampler_name', 'scheduler']) {
    const src = link(s.inputs[p]);
    const k = `${p}: ${src ? src.cls : 'literal'}`;
    paramChain[k] = (paramChain[k] || 0) + 1;
  }
}

const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
console.log('=== 文本链（positive 前 3 层）');
for (const [k, v] of top(textChain, 10)) console.log('  ', v, '×', k);
console.log('\n=== 参数来源');
for (const [k, v] of top(paramChain, 12)) console.log('  ', v, '×', k);
console.log('\n=== 常见节点类');
for (const [k, v] of top(nodeClasses, 25)) console.log('  ', v, '×', k);
