// 功能自检：造一张带 A1111 parameters 的 PNG，用项目同一套依赖走一遍解析链路
// 用法：node test-parse-smoke.mjs
import zlib from 'node:zlib';
import extractChunks from 'png-chunks-extract';
import * as pngChunkText from 'png-chunk-text';

const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = -1;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

// 1x1 RGB 像素
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(1, 0);
ihdr.writeUInt32BE(1, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // color type RGB
const raw = Buffer.from([0x00, 0xff, 0x00, 0x00]); // filter 0 + 1 red pixel

const params =
  'masterpiece, best quality, 1girl, solo, (detailed eyes:1.2), <lora:add_detail:0.8>\n' +
  'Negative prompt: lowres, bad anatomy, [blurry], (worst quality:1.4)\n' +
  'Steps: 28, Sampler: DPM++ 2M Karras, CFG scale: 7, Seed: 1234567890, ' +
  'Size: 512x768, Model hash: 6ce0161689, Model: v1-5-pruned-emaonly, Clip skip: 2';

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('tEXt', Buffer.concat([Buffer.from('parameters\0', 'latin1'), Buffer.from(params, 'latin1')])),
  chunk('IDAT', zlib.deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
]);

// ---- 以下与 src/components/Root.vue 的 extractMetadata / handleWebUiTag 同逻辑 ----
const chunks = extractChunks(new Uint8Array(png));
const textChunks = chunks
  .filter((c) => c.name === 'tEXt' || c.name === 'iTXt')
  .map((c) => pngChunkText.decode(c.data));

const handleWebUiTag = (data) => {
  const [prompts, otherParas] = data.text.split('Steps: ');
  const promptSplit = prompts.split('Negative prompt: ');
  const negativePrompt = promptSplit.length > 1 ? promptSplit[1] : '无';
  return [
    { keyword: '提示词', text: promptSplit[0] },
    { keyword: '负面提示词', text: negativePrompt },
    { keyword: '其他参数', text: 'Steps: ' + otherParas },
  ];
};

console.log('PNG 字节数:', png.length);
console.log('tEXt 块:', textChunks.map((t) => t.keyword));
console.log('块数量:', textChunks.length, '→ metaType =', textChunks.length === 1 ? 'SD-WEBUI' : 'NOVELAI');
for (const row of handleWebUiTag(textChunks[0])) {
  console.log(`\n[${row.keyword}]\n${row.text}`);
}
