import { readFileSync } from 'node:fs';
import extractChunks from 'png-chunks-extract';
import * as pngChunkText from 'png-chunk-text';
import { parseComfy } from './parse.mjs';
const f = process.argv[2];
const byName = Object.fromEntries(
  extractChunks(new Uint8Array(readFileSync(f)))
    .filter((c) => c.name === 'tEXt' || c.name === 'iTXt')
    .map((c) => pngChunkText.decode(c.data))
    .map((x) => [x.keyword, x.text]),
);
const a = parseComfy(JSON.parse(byName.prompt));
console.log('采样器:', a.samplerName);
console.log('参数:', a.params.map((p) => p.key + '=' + p.value).join(' | '));
console.log('正面:', a.positive.slice(0, 160));
console.log('负面:', a.negative.slice(0, 100));
