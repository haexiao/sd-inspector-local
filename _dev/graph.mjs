import { readFileSync } from 'node:fs';
import extractChunks from 'png-chunks-extract';
import * as pngChunkText from 'png-chunk-text';
const f = process.argv[2];
const byName = Object.fromEntries(extractChunks(new Uint8Array(readFileSync(f)))
  .filter((c) => c.name === 'tEXt' || c.name === 'iTXt')
  .map((c) => pngChunkText.decode(c.data)).map((x) => [x.keyword, x.text]));
const j = JSON.parse(byName.prompt);
for (const [id, n] of Object.entries(j)) console.log(`#${id} ${n.class_type} ${JSON.stringify(n.inputs).slice(0, 200)}`);
