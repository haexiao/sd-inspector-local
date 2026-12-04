// 用「真实解析模块」跑一遍输出目录的全部图片，统计能读出什么、读不出什么
// 用法：node _dev/audit.mjs [目录] [限制数量]
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import extractChunks from 'png-chunks-extract';
import * as pngChunkText from 'png-chunk-text';
import { parseComfy, splitA1111, splitSegments, stripWeightSyntax, translateSegments, normTag } from './parse.mjs';

const DIR = process.argv[2] || 'F:/LLMs/sd-ComfyUI-aki/ComfyUI-aki-v3/ComfyUI/output';
const LIMIT = Number(process.argv[3] || 10000);
const dict = JSON.parse(readFileSync('public/tagdict.json', 'utf8'));

const files = readdirSync(DIR).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).slice(0, LIMIT);

const S = {
  total: 0, files: { comfy: 0, a1111: 0, nai: 0, none: 0 },
  comfy: { noPos: 0, noNeg: 0, missingParam: {}, sampler: {}, resources: {}, nodeCount: [] },
  seg: { total: 0, prose: 0, hit: 0, miss: new Map() },
  res: {}, models: new Map(), loras: new Map(),
  emptyFiles: [], missingSeed: [], wide: [],
};

const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };

for (const f of files) {
  const buf = readFileSync(join(DIR, f));
  S.total++;
  let texts = [];
  try {
    texts = extractChunks(new Uint8Array(buf))
      .filter((c) => c.name === 'tEXt' || c.name === 'iTXt')
      .map((c) => (c.name === 'iTXt'
        ? { keyword: 'iTXt', text: new TextDecoder().decode(c.data.filter((x) => x !== 0)) }
        : pngChunkText.decode(c.data)));
  } catch {
    S.files.none++;
    S.emptyFiles.push([f, 'chunk 解析失败']);
    continue;
  }
  const byName = Object.fromEntries(texts.map((t) => [t.keyword, t.text]));

  let positive = '';
  let negative = '';
  let params = [];

  if (byName.prompt || byName.workflow) {
    S.files.comfy++;
    let obj;
    try { obj = JSON.parse(byName.prompt || byName.workflow); } catch { obj = null; }
    if (!obj) { S.emptyFiles.push([f, 'prompt 非 JSON']); continue; }
    const a = parseComfy(obj);
    positive = a.positive;
    negative = a.negative;
    params = a.params;
    bump(S.comfy.sampler, a.samplerName || '(无采样器)');
    S.comfy.nodeCount.push(a.nodeCount);
    if (!positive.trim()) S.comfy.noPos++;
    if (!negative.trim()) S.comfy.noNeg++;
    for (const p of params) bump(S.comfy.missingParam, 'have:' + p.key);
    const names = new Set(params.map((p) => p.key));
    for (const k of ['Steps', 'CFG scale', 'Seed', 'Size', 'Model']) {
      if (!names.has(k)) bump(S.comfy.missingParam, 'miss:' + k);
    }
    if (!names.has('Seed')) S.missingSeed.push(f);
    for (const r of collectRes(a.nodes)) {
      bump(S.comfy.resources, r.kind);
      if (r.kind === '主模型') S.models.set(r.name, (S.models.get(r.name) || 0) + 1);
      if (r.kind === 'LoRA') S.loras.set(r.name, (S.loras.get(r.name) || 0) + 1);
    }
  } else if (byName.parameters) {
    S.files.a1111++;
    const s = splitA1111(byName.parameters);
    positive = s.positive;
    negative = s.negative;
  } else if (texts.length) {
    S.files.nai++;
    positive = byName.Description || '';
    negative = byName.Comment || '';
  } else {
    S.files.none++;
    S.emptyFiles.push([f, '没有文本块']);
    continue;
  }

  // 分段 / 翻译 / 长句占比
  for (const seg of splitSegments(positive)) {
    S.seg.total++;
    const base = stripWeightSyntax(seg);
    if (!base) continue;
    const isProse = base.length > 55;
    if (isProse) S.seg.prose++;
    const { rows } = translateSegments(seg, dict);
    const ok = rows.some((r) => r.zh);
    if (ok) S.seg.hit++;
    else if (!isProse) S.seg.miss.set(base, (S.seg.miss.get(base) || 0) + 1);
  }
}

// collectRes 简化：从 collectResources 同名逻辑取
function collectRes(nodes) {
  const out = [];
  const RULES = [
    [/^CheckpointLoader/, '主模型', ['ckpt_name']],
    [/^UNETLoader/, '主模型', ['unet_name']],
    [/^VAELoader/, 'VAE', ['vae_name']],
    [/^LoraLoader/, 'LoRA', ['lora_name']],
    [/CLIPVisionLoader/, 'CLIP', ['clip_name']],
    [/CLIPLoader/, 'CLIP', ['clip_name', 'clip_name1', 'clip_name2']],
    [/ControlNetLoader/, 'ControlNet', ['control_net_name']],
    [/^UpscaleModelLoader/, '放大模型', ['model_name']],
  ];
  for (const n of nodes) {
    const r = RULES.find(([re]) => re.test(n.class_type));
    if (!r) continue;
    for (const k of r[2]) {
      const v = (n.inputs || {})[k];
      if (typeof v === 'string' && v) out.push({ kind: r[1], name: v });
    }
  }
  return out;
}

const avg = (arr) => (arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1) : '0');

console.log(`图片 ${S.total} 张 | ComfyUI ${S.files.comfy} / A1111 ${S.files.a1111} / NAI ${S.files.nai} / 读不到 ${S.files.none}`);
console.log(`\n[ComfyUI] 正面为空 ${S.comfy.noPos}，负面为空 ${S.comfy.noNeg}，平均节点数 ${avg(S.comfy.nodeCount)}`);
console.log('采样器:', Object.entries(S.comfy.sampler).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}×${v}`).join('  '));
console.log('参数命中:', Object.entries(S.comfy.missingParam).filter(([k]) => k.startsWith('have')).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k.slice(5)}×${v}`).join('  '));
console.log('参数缺失:', Object.entries(S.comfy.missingParam).filter(([k]) => k.startsWith('miss')).map(([k, v]) => `${k.slice(5)}×${v}`).join('  ') || '无');
console.log('资源:', Object.entries(S.comfy.resources).map(([k, v]) => `${k}×${v}`).join('  '));
console.log(`\n[翻译] 段 ${S.seg.total}，长句 ${S.seg.prose}（${((S.seg.prose / S.seg.total) * 100).toFixed(0)}%），命中 ${S.seg.hit}（${((S.seg.hit / S.seg.total) * 100).toFixed(1)}%）`);
console.log('未译（非长句）Top15:', [...S.seg.miss.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k}×${v}`).join(' | '));
console.log(`\n[主模型] ${S.models.size} 种:`, [...S.models.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k.split(/[\\/]/).pop()}×${v}`).join('  '));
console.log(`[LoRA] ${S.loras.size} 种:`, [...S.loras.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k}×${v}`).join('  '));
console.log(`\n读不到元数据 ${S.emptyFiles.length} 张:`, S.emptyFiles.slice(0, 8).map(([f, why]) => `${f}(${why})`).join(', '));
console.log(`缺 Seed 的 ${S.missingSeed.length} 张:`, S.missingSeed.slice(0, 6).join(', '));
