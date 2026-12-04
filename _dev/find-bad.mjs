// 找出正面为空 / 采样器识别异常的图，看它们的节点结构
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import extractChunks from 'png-chunks-extract';
import * as pngChunkText from 'png-chunk-text';
import { parseComfy } from './parse.mjs';

const DIR = process.argv[2];
const files = readdirSync(DIR).filter((f) => f.endsWith('.png'));

for (const f of files) {
  let byName;
  try {
    byName = Object.fromEntries(
      extractChunks(new Uint8Array(readFileSync(join(DIR, f))))
        .filter((c) => c.name === 'tEXt' || c.name === 'iTXt')
        .map((c) => (c.name === 'iTXt'
          ? { keyword: 'iTXt', text: new TextDecoder().decode(c.data.filter((x) => x !== 0)) }
          : pngChunkText.decode(c.data)))
        .map((x) => [x.keyword, x.text]),
    );
  } catch { continue; }
  if (!byName.prompt) continue;
  let obj;
  try { obj = JSON.parse(byName.prompt); } catch { continue; }
  const a = parseComfy(obj);
  const badSampler = !/^KSampler$|KSamplerAdvanced|SamplerCustomAdvanced/.test(a.samplerName);
  if (a.positive.trim() && !badSampler) continue;

  console.log(`\n=== ${f}  采样器=${a.samplerName} 节点=${a.nodeCount} 正面=${a.positive.length}字 负面=${a.negative.length}字`);
  const entries = Object.entries(obj);
  for (const [id, n] of entries) {
    const ins = JSON.stringify(n.inputs || {});
    if (/KSampler|Sampler/.test(n.class_type) || (ins.includes('"text"') && ins.length < 260)) {
      console.log(`  #${id} ${n.class_type} ${ins.slice(0, 240)}`);
    }
  }
  if (entries.length <= 6) for (const [id, n] of entries) console.log(`   ·#${id} ${n.class_type} ${JSON.stringify(n.inputs).slice(0, 160)}`);
}
