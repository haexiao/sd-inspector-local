// 用与 src/prompt/parse.ts 相同的逻辑，检查真实 ComfyUI 图里正/负提示词能否取到
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import extractChunks from 'png-chunks-extract';
import * as pngChunkText from 'png-chunk-text';

const DIR = process.argv[2] || 'F:/LLMs/sd-ComfyUI-aki/ComfyUI-aki-v3/ComfyUI/output';
const LIMIT = Number(process.argv[3] || 200);

const files = readdirSync(DIR).filter((f) => f.toLowerCase().endsWith('.png')).slice(0, LIMIT);

const report = [];

for (const f of files) {
  let chunks = [];
  try { chunks = extractChunks(new Uint8Array(readFileSync(join(DIR, f)))); } catch { continue; }
  const texts = chunks.filter((c) => c.name === 'tEXt' || c.name === 'iTXt')
    .map((c) => (c.name === 'iTXt'
      ? { keyword: 'iTXt', text: new TextDecoder().decode(c.data.filter((x) => x !== 0)) }
      : pngChunkText.decode(c.data)));
  const byName = Object.fromEntries(texts.map((t) => [t.keyword, t.text]));
  if (!byName.prompt) continue;

  let json;
  try { json = JSON.parse(byName.prompt); } catch { continue; }

  const nodes = Object.entries(json).map(([id, v]) => ({ id, class_type: String(v.class_type || ''), inputs: v.inputs || {} }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const follow = (v) => (Array.isArray(v) && v.length && typeof v[0] === 'string' ? byId.get(v[0]) || null : null);

  function textOf(node, depth = 0) {
    if (!node || depth > 6) return '';
    const t = node.inputs?.text;
    if (typeof t === 'string') return t;
    const out = [];
    for (const v of Object.values(node.inputs || {})) {
      if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'string') out.push(textOf(follow(v), depth + 1));
    }
    return out.filter(Boolean).join('\n');
  }

  const sampler = nodes.find((n) => /KSampler|SamplerCustom|KSamplerAdvanced/i.test(n.class_type));
  const posNode = sampler ? follow(sampler.inputs.positive) : null;
  const negNode = sampler ? follow(sampler.inputs.negative) : null;
  const pos = textOf(posNode);
  const neg = textOf(negNode);

  report.push({
    file: f,
    sampler: sampler?.class_type || '(无)',
    samplerKeys: sampler ? Object.keys(sampler.inputs).join(',') : '',
    posNode: posNode ? `${posNode.class_type}#${posNode.id}` : '(无)',
    negNode: negNode ? `${negNode.class_type}#${negNode.id}` : '(无)',
    posLen: pos.length,
    negLen: neg.length,
    posHead: pos.slice(0, 40),
    totalNodes: nodes.length,
  });
}

const bad = report.filter((r) => r.posLen === 0 && r.negLen > 0);
const bothBad = report.filter((r) => r.posLen === 0 && r.negLen === 0);
const ok = report.filter((r) => r.posLen > 0);

console.log(`共 ${report.length} 张 ComfyUI 图：正面可读 ${ok.length}，只有负面 ${bad.length}，都为空 ${bothBad.length}`);
console.log('\n采样器种类分布：');
const dist = {};
for (const r of report) dist[r.sampler] = (dist[r.sampler] || 0) + 1;
console.log(Object.entries(dist).map(([k, v]) => `  ${k} × ${v}`).join('\n'));

if (bad.length) {
  console.log('\n只有负面的样本（前 8）：');
  for (const r of bad.slice(0, 8)) console.log(' ', r.file, '|', r.sampler, '| posNode=' + r.posNode, '| keys=' + r.samplerKeys);
}
if (bothBad.length) {
  console.log('\n正负都空（前 8）：');
  for (const r of bothBad.slice(0, 8)) console.log(' ', r.file, '|', r.sampler, '| keys=' + r.samplerKeys);
}
const weird = report.filter((r) => r.posLen === 0 && r.negLen > 0 && r.samplerKeys.includes('positive'));
if (weird.length) {
  console.log('\n有 positive 连线却读不到文本（前 8）：');
  for (const r of weird.slice(0, 8)) console.log(' ', r.file, '| posNode=' + r.posNode);
}
