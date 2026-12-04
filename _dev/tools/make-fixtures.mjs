// 生成测试图（A1111 / ComfyUI / NovelAI 三种元数据形态）与一个假 safetensors
// 用法：node tools/make-fixtures.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import zlib from 'node:zlib';

const OUT = new URL('../fixtures/', import.meta.url); // _dev/fixtures
mkdirSync(OUT, { recursive: true });

// ---------- 最小 PNG 编码 ----------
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

function gradient(w, h) {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const row = y * (1 + w * 3);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h;
      const cx = u - 0.5;
      const cy = v - 0.42;
      const glow = Math.max(0, 1 - Math.sqrt(cx * cx + cy * cy) * 2.6);
      const p = row + 1 + x * 3;
      raw[p] = Math.min(255, 90 + 130 * glow + 60 * (1 - v));
      raw[p + 1] = Math.min(255, 60 + 110 * glow + 40 * u);
      raw[p + 2] = Math.min(255, 120 + 120 * glow * 0.7 + 70 * v);
    }
  }
  return raw;
}

function makePng(w, h, texts) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts = [
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
  ];
  for (const [keyword, text] of texts) {
    parts.push(
      chunk(
        'tEXt',
        Buffer.concat([Buffer.from(keyword + '\0', 'latin1'), Buffer.from(text, 'latin1')]),
      ),
    );
  }
  parts.push(chunk('IDAT', zlib.deflateSync(gradient(w, h), { level: 9 })));
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

// ---------- A1111 ----------
const a1111Params = [
  '(masterpiece, best quality:1.2), (1girl:1.1), solo, ((detailed eyes:1.3)), [blurry:0.8], {soft light}, <lora:add_detail:0.8>, <lora:KoreanDollLikeness:0.5>, embedding:easynegative, BREAK, (long hair, silver hair:1.15), looking at viewer, (cherry blossoms:0.9), cinematic lighting, depth of field',
  'Negative prompt: (worst quality, low quality:1.4), (deformed, bad anatomy:1.2), [extra limbs], text, watermark, signature, (blurry:1.1)',
  'Steps: 28, Sampler: DPM++ 2M Karras, Schedule type: Karras, CFG scale: 7, Seed: 1234567890, Size: 512x768, Model hash: 6ce0161689, Model: v1-5-pruned-emaonly, VAE hash: 735e4c3a44, Denoising strength: 0.45, Clip skip: 2, Version: v1.10.1',
].join('\n');

writeFileSync(new URL('a1111.png', OUT), makePng(512, 768, [['parameters', a1111Params]]));

// ---------- ComfyUI ----------
const comfyPrompt = {
  3: {
    class_type: 'KSampler',
    _meta: { title: 'KSampler' },
    inputs: {
      seed: 1234567890,
      steps: 30,
      cfg: 7.5,
      sampler_name: 'euler_ancestral',
      scheduler: 'karras',
      denoise: 1,
      model: ['10', 0],
      positive: ['6', 0],
      negative: ['7', 0],
      latent_image: ['5', 0],
    },
  },
  4: {
    class_type: 'CheckpointLoaderSimple',
    _meta: { title: 'Load Checkpoint' },
    inputs: { ckpt_name: 'anything-v5-PrtRE.safetensors' },
  },
  5: {
    class_type: 'EmptyLatentImage',
    _meta: { title: 'Empty Latent Image' },
    inputs: { width: 832, height: 1216, batch_size: 1 },
  },
  6: {
    class_type: 'CLIPTextEncode',
    _meta: { title: 'Positive' },
    inputs: {
      text: '(masterpiece:1.2), 1girl, solo, <lora:add_detail:0.7>, (silver hair:1.1), {looking at viewer}, depth of field',
      clip: ['12', 0],
    },
  },
  7: {
    class_type: 'CLIPTextEncode',
    _meta: { title: 'Negative' },
    inputs: { text: '(worst quality:1.4), low quality, bad anatomy, watermark', clip: ['12', 0] },
  },
  8: { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['11', 0] } },
  9: { class_type: 'SaveImage', inputs: { filename_prefix: 'ComfyUI', images: ['14', 0] } },
  10: {
    class_type: 'LoraLoader',
    _meta: { title: 'Load LoRA' },
    inputs: {
      lora_name: 'add_detail.safetensors',
      strength_model: 0.8,
      strength_clip: 0.6,
      model: ['4', 0],
      clip: ['4', 1],
    },
  },
  11: {
    class_type: 'VAELoader',
    _meta: { title: 'Load VAE' },
    inputs: { vae_name: 'sdxl_vae-fp16fix.safetensors' },
  },
  12: {
    class_type: 'DualCLIPLoader',
    _meta: { title: 'Dual CLIP Loader' },
    inputs: { clip_name1: 'clip_l.safetensors', clip_name2: 't5xxl_fp16.safetensors', type: 'sdxl' },
  },
  13: {
    class_type: 'UpscaleModelLoader',
    _meta: { title: 'Load Upscale Model' },
    inputs: { model_name: '4x-UltraSharp.pth' },
  },
  14: {
    class_type: 'ImageUpscaleWithModel',
    _meta: { title: 'Upscale Image (using Model)' },
    inputs: { upscale_model: ['13', 0], image: ['8', 0] },
  },
};
const comfyWorkflow = {
  last_node_id: 14,
  last_link_id: 8,
  nodes: Object.keys(comfyPrompt).map((id) => ({ id: Number(id) })),
  links: [[0, 1, 2, 3, 0, 'MODEL']],
};
writeFileSync(
  new URL('comfy.png', OUT),
  makePng(832, 1216, [
    ['prompt', JSON.stringify(comfyPrompt)],
    ['workflow', JSON.stringify(comfyWorkflow)],
  ]),
);

// ---------- NovelAI ----------
const naiDesc = [
  '1girl, {{silver hair}}, [blonde], {{looking at viewer}}, best quality, absurdres, {soft lighting}',
  'Steps: 28, Sampler: Euler a, CFG scale: 5.5, Seed: 987654321, Size: 832x1216, Model: nai-diffusion-3, Clip skip: 2',
].join('\n');
const naiComment = JSON.stringify({
  prompt: '1girl, silver hair, blonde, looking at viewer, best quality, absurdres, soft lighting',
  uc: 'lowres, bad anatomy, bad hands, watermark',
  steps: 28,
  scale: 5.5,
  seed: 987654321,
  sampler: 'k_euler_ancestral',
  width: 832,
  height: 1216,
  model: 'nai-diffusion-3',
  noise_schedule: 'karras',
  sm: false,
  sm_dyn: false,
  dynamic_thresholding: false,
  cfg_rescale: 0,
  n_samples: 1,
  ucPreset: 0,
  qualityToggle: true,
});
writeFileSync(
  new URL('nai.png', OUT),
  makePng(832, 1216, [
    ['Title', 'AI generated image'],
    ['Description', naiDesc],
    ['Software', 'NovelAI'],
    ['Source', 'Stable Diffusion XL C1E1DE52'],
    ['Comment', naiComment],
  ]),
);

// ---------- 假 safetensors（只有头部，够测解析） ----------
const header = {
  __metadata__: {
    'ss_base_model_version': 'sdxl_base_v1-0',
    'ss_network_module': 'networks.lora',
    'ss_network_dim': '32',
    'ss_network_alpha': '16',
    'ss_tag_frequency': '{"1_girl": {"1girl": 42, "solo": 17}}',
    'modelspec.architecture': 'stable-diffusion-xl-v1-base/lora',
  },
  'lora_unet_down_blocks_0_attentions_0_to_q.lora_down.weight': {
    dtype: 'F16',
    shape: [32, 320],
    data_offsets: [0, 20480],
  },
};
let head = JSON.stringify(header);
while (Buffer.byteLength(head) % 8 !== 0) head += ' ';
const len = Buffer.alloc(8);
len.writeBigUInt64LE(BigInt(Buffer.byteLength(head)));
writeFileSync(
  new URL('model.safetensors', OUT),
  Buffer.concat([len, Buffer.from(head, 'utf8'), Buffer.alloc(64 * 1024)]),
);

console.log('fixtures 已生成 →', OUT.pathname);
