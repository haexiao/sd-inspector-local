// 扫描 ComfyUI/output 里的真实图片，统计元数据结构，找出「只读到负面提示词」的情况
// 用法：node _dev/inspect-real.mjs [目录] [最多文件数]
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import extractChunks from 'png-chunks-extract';
import * as pngChunkText from 'png-chunk-text';

const DIR = process.argv[2] || 'F:/LLMs/sd-ComfyUI-aki/ComfyUI-aki-v3/ComfyUI/output';
const LIMIT = Number(process.argv[3] || 120);

const files = readdirSync(DIR).filter((f) => f.toLowerCase().endsWith('.png')).slice(0, LIMIT);
const stats = { comfy: 0, a1111: 0, nai: 0, empty: 0, noPos: [], noNeg: [], other: [] };

for (const f of files) {
  let chunks = [];
  try {
    chunks = extractChunks(new Uint8Array(readFileSync(join(DIR, f))));
  } catch {
    stats.other.push([f, 'chunk 解析失败']);
    continue;
  }
  const texts = chunks
    .filter((c) => c.name === 'tEXt' || c.name === 'iTXt')
    .map((c) => {
      if (c.name === 'iTXt') {
        const d = c.data.filter((x) => x !== 0);
        return { keyword: 'iTXt', text: new TextDecoder().decode(d) };
      }
      return pngChunkText.decode(c.data);
    });
  const byName = Object.fromEntries(texts.map((t) => [t.keyword, t.text]));
  const keys = texts.map((t) => t.keyword).join('|');

  if (byName.prompt) {
    stats.comfy++;
    let obj;
    try { obj = JSON.parse(byName.prompt); } catch { stats.other.push([f, 'prompt 非 JSON']); continue; }
    const nodes = Object.values(obj);
    const samplers = nodes.filter((n) => /KSampler/i.test(n.class_type || ''));
    const texts2 = nodes.filter((n) => /CLIPTextEncode/i.test(n.class_type || '')).map((n) => String(n.inputs?.text ?? ''));
    if (!texts2.some((t) => t.trim())) stats.noPos.push([f, `节点 ${nodes.length}，采样器 ${samplers.length}，CLIPText ${texts2.length}`]);
  } else if (byName.parameters) {
    const s = byName.parameters;
    stats.a1111++;
    const hasNeg = s.includes('Negative prompt: ');
    const posPart = hasNeg ? s.slice(0, s.indexOf('Negative prompt: ')) : s.split('Steps: ')[0];
    if (!posPart.trim()) stats.noPos.push([f, `positive 段为空（含 neg=${hasNeg}），开头：${JSON.stringify(s.slice(0, 80))}`]);
  } else if (keys) {
    stats.nai++;
    if (!byName.Description && !byName.Comment) stats.other.push([f, 'keys=' + keys]);
  } else {
    stats.empty++;
  }
}

console.log(`扫描 ${files.length} 张`);
console.log(`  ComfyUI ${stats.comfy} / A1111 ${stats.a1111} / NAI 多块 ${stats.nai} / 无元数据 ${stats.empty}`);
console.log(`\n读不到正面提示词（${stats.noPos.length}）：`);
for (const [f, why] of stats.noPos.slice(0, 15)) console.log('  -', f, '|', why);
console.log(`\n其它异常（${stats.other.length}）：`);
for (const [f, why] of stats.other.slice(0, 10)) console.log('  -', f, '|', why);
