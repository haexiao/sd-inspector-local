import { readFileSync } from 'node:fs';
import extractChunks from 'png-chunks-extract';
import * as pngChunkText from 'png-chunk-text';
const f = process.argv[2];
const chunks = extractChunks(new Uint8Array(readFileSync(f)));
const t = chunks.filter(c=>c.name==='tEXt'||c.name==='iTXt').map(c=>c.name==='iTXt'
  ? {keyword:'iTXt',text:new TextDecoder().decode(c.data.filter(x=>x!==0))}
  : pngChunkText.decode(c.data));
const byName = Object.fromEntries(t.map(x=>[x.keyword,x.text]));
const json = JSON.parse(byName.prompt || '{}');
console.log('节点数', Object.keys(json).length);
for (const [id, n] of Object.entries(json)) {
  console.log(`#${id} ${n.class_type} ::`, JSON.stringify(n.inputs).slice(0, 300));
  if (n._meta) console.log('    meta:', JSON.stringify(n._meta).slice(0,120));
}
