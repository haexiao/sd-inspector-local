<template>
  <div class="app" @dragover.prevent @drop.prevent="onDrop">
    <header class="topbar">
      <div class="brand">
        <h1>Stable Diffusion 法术解析</h1>
        <span class="badge">本地版</span>
        <span class="build">Build {{ commitHash }}</span>
      </div>
      <div class="acts">
        <label class="btn primary">
          <input type="file" hidden multiple @change="onPick" />
          {{ file ? '换一个文件' : '选择文件' }}
        </label>
        <button class="btn" v-if="file" @click="reset">清空</button>
      </div>
    </header>

    <div class="offline" v-if="serverDown">
      <b>服务已停止</b>
      <span>启动窗口已关闭，当前页面只是浏览器里残留的内容（离线仍可解析，但刷新后会打不开）。重新双击「启动.bat」即可恢复。</span>
      <button class="btn" @click="ping">重试</button>
    </div>

    <main v-if="!file" class="empty">
      <div class="drop">
        <div class="drop-icon">⬆</div>
        <p class="drop-main">把图片或模型文件拖到这里</p>
        <p class="drop-sub">PNG / JPG / WebP / AVIF · safetensors / ckpt / pt</p>
        <label class="btn primary big">
          <input type="file" hidden multiple @change="onPick" />
          点击选择文件
        </label>
        <p class="drop-note">全部在浏览器内本地解析</p>
      </div>
      <div class="tips">
        <div class="tip"><b>A1111 / WebUI</b><span>读 PNG 的 tEXt「parameters」</span></div>
        <div class="tip"><b>ComfyUI</b><span>读 tEXt「prompt」的节点 JSON，回溯采样器与正负提示词</span></div>
        <div class="tip"><b>NovelAI</b><span>多块 tEXt，或 Alpha 通道 LSB 隐写 + gzip</span></div>
      </div>
    </main>

    <main v-else class="work">
      <!-- 左栏 -->
      <aside class="left">
        <div class="preview" v-if="imageRef">
          <img :src="imageRef.src" :alt="file.name" @click="openFull" />
          <span class="dim">{{ imageRef.width }} × {{ imageRef.height }}</span>
        </div>
        <div class="filecard" v-else>
          <div class="ficon">🗂</div>
          <div class="fname">{{ file.name }}</div>
        </div>

        <div class="side">
          <div class="side-row"><span>文件名</span><b :title="file.name">{{ file.name }}</b></div>
          <div class="side-row"><span>大小</span><b>{{ prettySize(file.size) }}</b></div>
          <div class="side-row"><span>来源</span><b>{{ result?.container || '—' }}</b></div>
          <div class="side-row"><span>格式</span><b><i class="fmt" :class="'f-' + fmtKey">{{ result?.format || '—' }}</i></b></div>
        </div>

        <div class="side-acts" v-if="positiveText">
          <button class="btn" @click="copy(positiveText)">复制正面提示词</button>
          <button class="btn" @click="copy(allText)">复制全部参数</button>
        </div>
      </aside>

      <!-- 右栏 -->
      <section class="panels">
        <div class="unknown" v-if="result && result.kind === 'image' && result.format === '未知'">
          <h2>读不到生成信息</h2>
          <p>{{ result.note }}</p>
        </div>

        <article
          class="card"
          v-if="result && !positiveText && ['ComfyUI', 'A1111 / WebUI', 'NovelAI'].includes(result.format)"
        >
          <div class="card-h"><h2><i class="dot pos"></i>正面提示词</h2><span class="cnt">空</span></div>
          <div class="card-b">
            <p class="empty-hint">
              这张图的正面提示词是空的 —— 工作流里对应的编码节点 text 本身就是空字符串（只有负面提示词）。参数与模型信息仍然有效。
            </p>
          </div>
        </article>

        <article class="card" v-if="positiveText">
          <div class="card-h">
            <h2><i class="dot pos"></i>正面提示词</h2>
            <span class="cnt">{{ countOf(positiveText) }}</span>
            <button class="cbtn" @click="copy(positiveText)">复制</button>
          </div>
          <div class="card-b"><PromptZh :text="positiveText" /></div>
        </article>

        <article class="card" v-if="negativeText">
          <div class="card-h">
            <h2><i class="dot neg"></i>负面提示词</h2>
            <span class="cnt">{{ countOf(negativeText) }}</span>
            <button class="cbtn" @click="copy(negativeText)">复制</button>
          </div>
          <div class="card-b"><PromptZh :text="negativeText" /></div>
        </article>

        <article class="card legend" v-if="syntaxPresent">
          <div class="card-h"><h2>语法图例</h2><span class="cnt">括号 × 权重 = 生效强度</span></div>
          <div class="card-b legend-b">
            <span class="lg"><i class="lg-box go-paren"></i>( ) 加权重 <b>×1.1</b></span>
            <span class="lg"><i class="lg-box go-bracket"></i>[ ] 降权重 <b>×0.91</b></span>
            <span class="lg"><i class="lg-box go-brace"></i>{ } 轻加权 <b>×1.05</b></span>
            <span class="lg"><i class="tag tag-lora"><span class="tag-name">lora:name:0.8</span></i>LoRA</span>
            <span class="lg"><i class="tag tag-embed"><span class="tag-name">embedding:name</span></i>Embedding</span>
            <span class="lg"><i class="kw">BREAK</i>分段</span>
            <span class="lg"><i class="alt">|</i>随机 / 交替</span>
            <span class="lg muted">右上角 ×N 为括号嵌套后的累计权重</span>
          </div>
        </article>

        <article class="card" v-if="params.length">
          <div class="card-h"><h2>生成参数</h2><span class="cnt">{{ params.length }} 项</span></div>
          <div class="card-b"><ParamsGrid :items="params" /></div>
        </article>

        <article class="card" v-if="resources.length">
          <div class="card-h">
            <h2>用到的模型 / 资源</h2>
            <span class="cnt">{{ resources.length }} 个</span>
          </div>
          <div class="card-b res-list">
            <div class="res-row" v-for="r in resources" :key="r.nodeId + ':' + r.name + ':' + r.classType">
              <span class="res-kind" :class="'rk-' + kindClass(r.kind)">{{ r.kind }}</span>
              <span class="res-name">{{ r.name }}</span>
              <span class="res-detail">{{ r.detail }}</span>
              <span class="res-node" v-if="r.nodeId">#{{ r.nodeId }}</span>
            </div>
          </div>
        </article>

        <article class="card" v-if="result?.comfy">
          <div class="card-h">
            <h2>工作流节点</h2>
            <span class="cnt">{{ result.comfy.nodeCount }} 个 · 采样器 {{ result.comfy.samplerName || '未识别' }}</span>
          </div>
          <div class="card-b"><ComfyNodes :nodes="result.comfy.nodes" /></div>
        </article>

        <details class="card raw" v-if="result?.raw">
          <summary>
            原始生成信息
            <button class="cbtn" @click.prevent="copy(result.raw)">复制</button>
          </summary>
          <pre>{{ result.raw }}</pre>
        </details>

        <article class="card" v-if="extraRows.length">
          <div class="card-h"><h2>其他元数据</h2><span class="cnt">{{ extraRows.length }} 项</span></div>
          <div class="card-b">
            <div class="kv" v-for="r in extraRows" :key="r.key">
              <span class="kv-k">{{ r.key }}</span>
              <span class="kv-v">{{ r.value }}</span>
            </div>
          </div>
        </article>

        <details class="card raw" v-if="exifRows.length">
          <summary>EXIF（{{ exifRows.length }} 项）</summary>
          <div class="kv" v-for="r in exifRows" :key="r.key">
            <span class="kv-k">{{ r.key }}</span>
            <span class="kv-v">{{ r.value }}</span>
          </div>
        </details>

        <details class="card raw" v-if="result?.json">
          <summary>JSON</summary>
          <json-viewer :value="result.json" :expand-depth="3" />
        </details>

        <article class="card" v-if="result?.kind === 'model'">
          <div class="card-h">
            <h2>模型信息</h2>
            <span class="cnt">{{ result.model?.typeName || '未识别' }}</span>
          </div>
          <div class="card-b">
            <p class="usage" v-if="result.note">{{ result.note }}</p>
            <p class="usage" v-if="result.model?.usage">{{ result.model.usage }}</p>
            <p class="usage" v-if="!result.note && !result.model?.usage">已读取 safetensors 头部；完整张量信息见下方 JSON。</p>
          </div>
        </article>
      </section>
    </main>

  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import ExifReader from 'exifreader';
import prettyBytes from 'pretty-bytes';
import extractChunks from 'png-chunks-extract';
import * as pngChunkText from 'png-chunk-text';
import jsonViewer from 'vue-json-viewer';
import modelsig from '../assets/modelsig.json';

import ParamsGrid from '../prompt/ParamsGrid.vue';
import ComfyNodes from '../prompt/ComfyNodes.vue';
import PromptZh from '../prompt/PromptZh.vue';
import {
  hasSyntax,
  parseComfy,
  parseParams,
  parsePrompt,
  splitA1111,
  collectResources,
  type ComfyAnalysis,
  type ParamItem,
} from '../prompt/parse';
import { asyncFileReaderAsDataURL, getStealthExif, getSafetensorsMeta } from '../utils';

interface Analysis {
  kind: 'image' | 'model';
  format: string;
  container: string;
  positive?: string;
  negative?: string;
  params?: ParamItem[];
  raw?: string;
  comfy?: ComfyAnalysis;
  json?: any;
  model?: { typeName: string; usage: string };
  note?: string;
}

const commitHash = import.meta.env.VITE_COMMIT_HASH || 'local';
const file = ref<File | null>(null);
const imageRef = ref<{ src: string; width: number; height: number } | null>(null);
const result = ref<Analysis | null>(null);
const exifRows = ref<{ key: string; value: string }[]>([]);
const serverDown = ref(false);
let pingTimer: any = null;

async function ping() {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch('/__ping', { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(timer);
    serverDown.value = !res.ok;
  } catch {
    serverDown.value = true;
  }
}

onMounted(() => {
  ping();
  pingTimer = setInterval(ping, 4000);
});

onUnmounted(() => {
  if (pingTimer) clearInterval(pingTimer);
});

const IMG_EXT = ['png', 'jpeg', 'jpg', 'webp', 'bmp', 'avif'];
const MODEL_EXT = ['pt', 'pth', 'ckpt', 'safetensors', 'bin'];

const positiveText = computed(() => result.value?.positive || '');
const negativeText = computed(() => result.value?.negative || '');
const positiveNodes = computed(() => (positiveText.value ? parsePrompt(positiveText.value) : []));
const negativeNodes = computed(() => (negativeText.value ? parsePrompt(negativeText.value) : []));
const params = computed(() => result.value?.params || []);
const extraRows = computed(() => (result.value as any)?.extra || []);
const resources = computed(() => {
  const r = result.value;
  if (r?.comfy) return collectResources(r.comfy.nodes);

  const out: { kind: string; name: string; detail?: string; nodeId: string; classType: string }[] = [];
  // 主模型 / VAE 来自参数表
  const pick = (k: string) => params.value.find((x: any) => x.key.toLowerCase() === k)?.value || '';
  const mainModel = pick('model');
  const vae = pick('vae');
  // 提示词里的 <lora:…> / <lyco:…> / <embedding:…> 以及裸写的 embedding:xxx
  const re = /<?\b(lora|lyco|hypernet|embedding|ti):([^:<>,>\s]+)(?::([\d.]+))?>?/gi;
  const text = `${positiveText.value}\n${negativeText.value}`;
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const kind = m[1].toLowerCase();
    const name = m[2].trim();
    if (!name || seen.has(kind + name)) continue;
    seen.add(kind + name);
    out.push({
      kind: kind === 'embedding' || kind === 'ti' ? '嵌入' : kind === 'hypernet' ? '其它' : 'LoRA',
      name,
      detail: m[3] ? `权重 ${m[3]}` : '默认权重',
      nodeId: '',
      classType: m[1],
    });
  }
  if (vae) out.unshift({ kind: 'VAE', name: vae, detail: '来自参数表', nodeId: '', classType: 'vae' });
  if (mainModel) {
    out.unshift({
      kind: '主模型',
      name: mainModel,
      detail: pick('model hash') ? `hash ${pick('model hash')}` : '',
      nodeId: '',
      classType: 'model',
    });
  }
  return out;
});

const kindClass = (k: string) =>
  ({ 主模型: 'model', VAE: 'vae', LoRA: 'lora', CLIP: 'clip', 嵌入: 'embed', ControlNet: 'cn', 放大模型: 'up', 其它: 'other' } as Record<string, string>)[k] || 'other';

const syntaxPresent = computed(
  () => hasSyntax(positiveText.value) || hasSyntax(negativeText.value),
);
const fmtKey = computed(() => {
  const f = result.value?.format || '';
  if (f === 'ComfyUI') return 'comfy';
  if (f === 'NovelAI') return 'nai';
  if (f === 'A1111 / WebUI') return 'a1111';
  if (f === '模型文件') return 'model';
  return 'unknown';
});
const allText = computed(() => {
  const r = result.value;
  if (!r) return '';
  const lines: string[] = [];
  if (r.positive) lines.push(r.positive);
  if (r.negative) lines.push(`Negative prompt: ${r.negative}`);
  if (r.params?.length) lines.push(r.params.map((p) => `${p.key}: ${p.value}`).join(', '));
  return lines.join('\n');
});

function countOf(t: string) {
  const tags = t.split(',').filter((x) => x.trim()).length;
  return `${t.length} 字符 · ${tags} 段`;
}

function prettySize(n: number) {
  return prettyBytes(n);
}

function openFull() {
  const src = imageRef.value?.src;
  if (!src) return;
  const w = window.open('');
  if (w) w.document.write(`<img src="${src}" style="max-width:100%">`);
}

async function copy(v: string) {
  if (!v) return;
  try {
    await navigator.clipboard.writeText(v);
    ElMessage({ message: '已复制', type: 'success', duration: 1200 });
  } catch {
    ElMessage({ message: '复制失败', type: 'warning', duration: 1200 });
  }
}

function reset() {
  file.value = null;
  imageRef.value = null;
  result.value = null;
  exifRows.value = [];
}

function onPick(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) handle(f);
}

function onDrop(e: DragEvent) {
  const f = e.dataTransfer?.files?.[0];
  if (f) handle(f);
}

async function handle(f: File) {
  reset();
  file.value = f;
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  if (MODEL_EXT.includes(ext)) {
    result.value = await inspectModel(f);
    return;
  }
  if (!IMG_EXT.includes(ext)) {
    result.value = { kind: 'image', format: '未知', container: '不支持的扩展名', note: `不认识 .${ext} 这种文件。` };
    return;
  }
  const srcPromise = asyncFileReaderAsDataURL(f);
  const analysis = analyzeImage(f, srcPromise);
  const exif = readExif(f);
  const img = loadImage(srcPromise);
  result.value = await analysis;
  exifRows.value = await exif;
  imageRef.value = await img;
}

async function loadImage(srcPromise: Promise<string>) {
  const src = await srcPromise;
  const img = new Image();
  img.src = src;
  const size = await new Promise<{ width: number; height: number }>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 });
    };
    if (img.complete && img.naturalWidth) return finish();
    img.onload = finish;
    img.onerror = finish;
    setTimeout(finish, 2500);
  });
  return { src, width: size.width, height: size.height };
}

async function readExif(f: File) {
  try {
    const data = await ExifReader.load(f);
    return Object.entries(data as any).map(([key, v]: [string, any]) => ({
      key,
      value: typeof v?.description === 'string' ? v.description : String(v?.value ?? v),
    }));
  } catch {
    return [] as { key: string; value: string }[];
  }
}

// ---------- 元数据提取 ----------

async function readTextChunks(f: File): Promise<{ chunks: { keyword: string; text: string }[]; container: string }> {
  const isPng = f.type === 'image/png' || /\.png$/i.test(f.name);
  if (isPng) {
    try {
      const buf = await f.arrayBuffer();
      const chunks = extractChunks(new Uint8Array(buf));
      const textChunks = chunks
        .filter((c) => c.name === 'tEXt' || c.name === 'iTXt')
        .map((c) => {
          if (c.name === 'iTXt') {
            const data = c.data.filter((x) => x !== 0);
            const header = new TextDecoder().decode(data.slice(0, 11));
            if (header === 'Description') {
              return { keyword: 'Description', text: new TextDecoder().decode(data.slice(11)) };
            }
            return { keyword: 'iTXt', text: new TextDecoder().decode(data) };
          }
          const d = pngChunkText.decode(c.data);
          return { keyword: d.keyword, text: d.text };
        });
      return { chunks: textChunks, container: 'PNG · tEXt/iTXt' };
    } catch {
      return { chunks: [], container: 'PNG（chunk 解析失败）' };
    }
  }
  if (/jpe?g|webp|avif|bmp/i.test(f.type) || /\.(jpe?g|webp|avif|bmp)$/i.test(f.name)) {
    try {
      const data = await ExifReader.load(f);
      const uc: any = (data as any).UserComment;
      if (uc) {
        const raw = uc.value ? String.fromCodePoint(...uc.value).replaceAll('\x00', '') : String(uc.description || '');
        const text = raw.replace(/^UNICODE/, '').replace(/^\s+/, '');
        return { chunks: [{ keyword: 'parameters', text }], container: 'JPEG/WebP · EXIF UserComment' };
      }
      return { chunks: [], container: 'EXIF（无 UserComment）' };
    } catch {
      return { chunks: [], container: 'EXIF（读取失败）' };
    }
  }
  return { chunks: [], container: '未知容器' };
}

const NAI_LABEL: Record<string, string> = {
  steps: 'Steps',
  sampler: 'Sampler',
  scale: 'CFG scale',
  seed: 'Seed',
  model: 'Model',
  noise_schedule: 'Noise schedule',
  cfg_rescale: 'CFG rescale',
  n_samples: 'Samples',
  ucPreset: 'UC preset',
  qualityToggle: 'Quality toggle',
  sm: 'SMEA',
  sm_dyn: 'SMEA dyn',
  dynamic_thresholding: 'Dynamic thresholding',
  skip_cfg_above_sigma: 'Skip CFG above σ',
  controlnet_strength: 'ControlNet',
  add_original_image: 'Add original image',
};

function naiParams(obj: Record<string, any>): ParamItem[] {
  const skip = new Set([
    'prompt', 'uc', 'negative_prompt', 'image', 'mask',
    'reference_image', 'reference_image_multiple', 'reference_information_extracted_multiple',
    'director_reference_images', 'stream', 'characterPrompts', 'reference_information_extracted',
    'req_type', 'parameters', 'width', 'height',
  ]);
  const parts: string[] = [];
  if (obj.width && obj.height) parts.push(`Size: ${obj.width}x${obj.height}`);
  for (const [k, v] of Object.entries(obj)) {
    if (skip.has(k)) continue;
    if (v === null || typeof v === 'object') continue;
    parts.push(`${NAI_LABEL[k] || k}: ${String(v)}`);
  }
  return parseParams(parts.join(', '));
}

async function analyzeImage(f: File, srcPromise?: Promise<string>): Promise<Analysis> {
  const { chunks, container } = await readTextChunks(f);
  const byName: Record<string, string> = {};
  for (const c of chunks) byName[c.keyword] = c.text;

  // 1) ComfyUI：tEXt 里是 prompt / workflow 的 JSON
  if (byName.prompt || byName.workflow) {
    try {
      const promptObj = JSON.parse(byName.prompt || byName.workflow);
      const workflow = byName.workflow ? JSON.parse(byName.workflow) : undefined;
      const comfy = parseComfy(promptObj);
      return {
        kind: 'image',
        format: 'ComfyUI',
        container,
        positive: comfy.positive,
        negative: comfy.negative,
        params: comfy.params,
        comfy,
        raw: byName.prompt,
        json: workflow || promptObj,
        extra: workflow ? [{ key: 'workflow', value: `节点 ${(workflow.nodes || []).length} 个、连线 ${(workflow.links || []).length} 条` }] : [],
      } as any;
    } catch (e) {
      return { kind: 'image', format: '未知', container, raw: byName.prompt, note: 'prompt 字段不是合法 JSON。' };
    }
  }

  // 2) A1111：单块 parameters
  if (byName.parameters) {
    const s = splitA1111(byName.parameters);
    return {
      kind: 'image',
      format: 'A1111 / WebUI',
      container,
      positive: s.positive,
      negative: s.negative,
      params: parseParams(s.paramsRaw),
      raw: byName.parameters,
    };
  }

  // 3) NovelAI：多块 tEXt（Description / Comment / Software…）
  if (chunks.length) {
    const desc = byName.Description || '';
    const comment = byName.Comment || '';
    let json: any = undefined;
    try {
      if (comment.trim().startsWith('{')) json = JSON.parse(comment);
    } catch { json = undefined; }

    let positive = desc;
    let negative = '';
    let ps: ParamItem[] = [];
    if (desc.includes('Steps: ')) {
      const s = splitA1111(desc);
      positive = s.positive;
      negative = s.negative;
      ps = parseParams(s.paramsRaw);
    }
    if (json) {
      // Description 里保留的是带 {{}}/[] 语法的原文，优先用它显示；JSON 补参数
      if (!positive) positive = json.prompt || '';
      if (!negative) negative = json.uc || '';
      const seen = new Set(ps.map((x) => x.key.toLowerCase()));
      for (const x of naiParams(json)) {
        if (seen.has(x.key.toLowerCase())) continue;
        ps.push(x);
        seen.add(x.key.toLowerCase());
      }
      ps = parseParams(ps.map((x) => `${x.key}: ${x.value}`).join(', '));
    }
    const extra = chunks
      .filter((c) => c.keyword !== 'Description' && c.keyword !== 'Comment')
      .map((c) => ({ key: c.keyword, value: c.text.slice(0, 300) }));
    return {
      kind: 'image',
      format: 'NovelAI',
      container,
      positive,
      negative,
      params: ps,
      raw: [desc, comment].filter(Boolean).join('\n\n'),
      json,
      extra,
    } as any;
  }

  // 4) 都没有 → 试 Alpha LSB 隐写
  const stealth = await getStealthExif(srcPromise ? await srcPromise : imageRef.value?.src || '');
  if (stealth) {
    return {
      kind: 'image',
      format: 'NovelAI',
      container: `${container} → Alpha LSB 隐写`,
      positive: stealth.prompt || '',
      negative: stealth.uc || '',
      params: naiParams(stealth),
      raw: JSON.stringify(stealth, null, 2),
      json: stealth,
    };
  }

  return {
    kind: 'image',
    format: '未知',
    container,
    note: '读不到任何生成元数据。可能不是 SD 生成的图，或者经过二次压缩 / 转发 / 截图导致元数据丢失。',
  };
}

// ---------- 模型文件 ----------

async function inspectModel(f: File): Promise<Analysis> {
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  if (f.size < 1024 * 10) {
    return {
      kind: 'model',
      format: '模型文件',
      container: ext.toUpperCase(),
      note: '文件只有几 KB，不像正常模型；可能是分片、占位文件或下载未完成。',
      params: [
        { key: '文件名', value: f.name, kind: 'text' },
        { key: '大小', value: prettyBytes(f.size), kind: 'text' },
      ],
    };
  }
  let keysContent = '';
  let info: any = undefined;
  if (ext === 'safetensors') {
    try {
      const meta: any = await getSafetensorsMeta(f);
      if (meta.__metadata__) {
        info = meta.__metadata__;
        delete info['modelspec.thumbnail'];
        for (const k of ['ss_bucket_info', 'ss_network_args', 'ss_dataset_dirs', 'ss_tag_frequency']) {
          if (typeof info[k] === 'string' && info[k].length < 10000) {
            try { info[k] = JSON.parse(info[k]); } catch { /* 保留原样 */ }
          }
        }
      }
      keysContent = Object.keys(meta).filter((k) => k !== '__metadata__').join('\n');
    } catch {
      return { kind: 'model', format: '未知', container: 'safetensors', note: 'safetensors 头部解析失败。' };
    }
  } else {
    keysContent = await f.slice(0, 1024 * 50).text();
  }

  const list = (modelsig as any).data as { name: string; identifier: string; usage: string; sigs: string[] }[];
  let type: any = null;
  if (info && info['modelspec.architecture']) {
    type = list.find((m) => m.identifier === info['modelspec.architecture']) || null;
  }
  if (!type) {
    for (const m of list) {
      if (m.sigs?.some((s) => keysContent.includes(s))) { type = m; break; }
    }
  }
  return {
    kind: 'model',
    format: '模型文件',
    container: ext.toUpperCase(),
    model: { typeName: type?.name || '未知模型种类', usage: type?.usage || '' },
    json: info,
    params: [
      { key: '文件名', value: f.name, kind: 'text' },
      { key: '大小', value: prettyBytes(f.size), kind: 'text' },
      { key: '种类', value: type?.name || '未知', kind: 'model' },
      { key: '架构', value: info?.['modelspec.architecture'] || '—', kind: 'text' },
    ],
  };
}
</script>

<style scoped>
.app {
  min-height: 100vh;
  background: #faf7f0;
  color: #2f2a24;
  display: flex;
  flex-direction: column;
}

/* 顶栏 */
.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 18px;
  background: rgba(255, 253, 248, 0.94);
  backdrop-filter: blur(6px);
  border-bottom: 1px solid #eae3d5;
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.brand h1 {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.3px;
}

.badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  background: #2f2a24;
  color: #fdf8ee;
}

.build {
  font-size: 11px;
  color: #b0a491;
}

.acts {
  display: flex;
  gap: 8px;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 6px 14px;
  border-radius: 8px;
  border: 1px solid #ddd4c4;
  background: #fff;
  color: #4a4238;
  font-size: 13px;
  cursor: pointer;
  transition: all 0.15s;
  white-space: nowrap;
}

.btn:hover {
  border-color: #c2b49c;
  background: #fffaf0;
}

.btn.primary {
  background: #2f2a24;
  border-color: #2f2a24;
  color: #fdf8ee;
}

.btn.primary:hover {
  background: #443c31;
}

.btn.big {
  padding: 9px 26px;
  font-size: 14px;
  margin: 10px 0 14px;
}

.offline {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 10px 18px 0;
  padding: 9px 14px;
  border: 1px solid #f0c9a0;
  background: #fff6ec;
  border-radius: 10px;
  font-size: 12px;
  color: #8a5a20;
}

.offline b {
  color: #b45309;
  white-space: nowrap;
}

.offline span {
  flex: 1;
  min-width: 0;
  line-height: 1.5;
}

.offline .btn {
  padding: 3px 10px;
  font-size: 12px;
}

/* 空状态 */
.empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
  gap: 26px;
}

.drop {
  width: min(680px, 92vw);
  border: 2px dashed #d9bf8f;
  border-radius: 16px;
  background: #fffdf8;
  padding: 38px 24px 26px;
  text-align: center;
}

.drop-icon {
  font-size: 34px;
  color: #c9a35c;
  line-height: 1;
}

.drop-main {
  font-size: 16px;
  font-weight: 600;
  margin-top: 10px;
}

.drop-sub {
  font-size: 12px;
  color: #a2967f;
  margin: 6px 0 4px;
}

.drop-note {
  font-size: 12px;
  color: #b3a897;
  margin: 0;
}

.tips {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 220px));
  gap: 12px;
}

.tip {
  border: 1px solid #eee6d8;
  border-radius: 10px;
  padding: 10px 12px;
  background: #fffdf8;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.tip b {
  font-size: 13px;
}

.tip span {
  font-size: 11px;
  color: #9a8f7d;
  line-height: 1.5;
}

/* 主体双栏 */
.work {
  flex: 1;
  display: grid;
  grid-template-columns: minmax(300px, 40%) minmax(0, 1fr);
  align-items: start;
  gap: 18px;
  padding: 18px;
}

.left {
  position: sticky;
  top: 70px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: calc(100vh - 88px);
}

.preview {
  position: relative;
  background: #fff;
  border: 1px solid #eae3d5;
  border-radius: 12px;
  padding: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.preview img {
  max-width: 100%;
  max-height: calc(100vh - 300px);
  object-fit: contain;
  cursor: zoom-in;
  border-radius: 6px;
  display: block;
}

.dim {
  position: absolute;
  right: 12px;
  bottom: 12px;
  font-size: 11px;
  color: #6b6154;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid #e6ddcd;
  border-radius: 6px;
  padding: 1px 7px;
}

.filecard {
  background: #fff;
  border: 1px solid #eae3d5;
  border-radius: 12px;
  padding: 26px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.ficon {
  font-size: 40px;
}

.fname {
  font-size: 12px;
  color: #6b6154;
  word-break: break-all;
  text-align: center;
}

.side {
  background: #fff;
  border: 1px solid #eae3d5;
  border-radius: 12px;
  padding: 6px 12px;
}

.side-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 7px 0;
  border-bottom: 1px dashed #f0e9dc;
  font-size: 12px;
}

.side-row:last-child {
  border-bottom: none;
}

.side-row span {
  color: #a2967f;
  flex: 0 0 44px;
}

.side-row b {
  color: #3a342c;
  font-weight: 500;
  word-break: break-all;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 12px;
}

.fmt {
  font-style: normal;
  padding: 1px 7px;
  border-radius: 5px;
  font-size: 11px;
}

.f-a1111 {
  background: #eef2ff;
  color: #3730a3;
}

.f-comfy {
  background: #fef6e7;
  color: #b45309;
}

.f-nai {
  background: #f6f0ff;
  color: #6d28d9;
}

.f-model {
  background: #eefaf7;
  color: #0f766e;
}

.f-unknown {
  background: #f5f5f4;
  color: #57534e;
}

.side-acts {
  display: flex;
  gap: 8px;
}

.side-acts .btn {
  flex: 1;
}

/* 右栏卡片 */
.panels {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.card {
  background: #fff;
  border: 1px solid #eae3d5;
  border-radius: 12px;
  overflow: hidden;
}

.card-h {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 14px;
  border-bottom: 1px solid #f2ecdf;
  background: #fffdf8;
}

.card-h h2 {
  font-size: 13px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 6px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}

.dot.pos {
  background: #22a06b;
}

.dot.neg {
  background: #d9534f;
}

.cnt {
  font-size: 11px;
  color: #a89c88;
  margin-left: auto;
}

.cbtn {
  border: 1px solid #e6ddcd;
  background: #fff;
  color: #7a7061;
  border-radius: 6px;
  font-size: 11px;
  padding: 2px 8px;
  cursor: pointer;
}

.cbtn:hover {
  background: #fff8ec;
  color: #3a342c;
}

.card-b {
  padding: 14px 16px;
}

.legend-b {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  font-size: 12px;
  color: #6b6154;
  align-items: center;
}

.lg {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.lg b {
  color: #b45309;
  font-weight: 600;
}

.lg.muted {
  color: #a89c88;
  font-size: 11px;
}

.lg-box {
  width: 22px;
  height: 14px;
  border-radius: 4px;
  display: inline-block;
  border-bottom: 1px solid transparent;
}

.lg-box.go-paren {
  background: rgba(240, 120, 20, 0.16);
  border-bottom-color: rgba(240, 120, 20, 0.45);
}

.lg-box.go-bracket {
  background: rgba(60, 120, 240, 0.16);
  border-bottom-color: rgba(60, 120, 240, 0.45);
}

.lg-box.go-brace {
  background: rgba(150, 80, 220, 0.16);
  border-bottom-color: rgba(150, 80, 220, 0.45);
}

.legend .tag,
.legend .kw,
.legend .alt {
  font-size: 11px;
  padding: 0 5px;
  border-radius: 5px;
  font-family: ui-monospace, Consolas, monospace;
  font-style: normal;
}

.legend .tag {
  border: 1px solid #d9bff5;
  background: #f5ecff;
  color: #7a3fb0;
}

.legend .tag-embed {
  border-color: #b6e5da;
  background: #eafaf6;
  color: #1f7a6b;
}

.legend .kw {
  background: #6b6b6b;
  color: #fff;
  font-weight: 700;
}

.legend .alt {
  color: #c05a00;
  font-weight: 700;
}

.res-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 4px 14px;
}

.res-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 0;
  border-bottom: 1px dashed #f0e9dc;
  min-width: 0;
}

.res-row:last-child {
  border-bottom: none;
}

.res-kind {
  flex: 0 0 auto;
  font-size: 11px;
  padding: 1px 8px;
  border-radius: 5px;
  border: 1px solid;
}

.rk-model {
  color: #4338ca;
  background: #eef2ff;
  border-color: #c7d0fb;
}

.rk-vae {
  color: #be185d;
  background: #fdf2f8;
  border-color: #f6c9de;
}

.rk-lora {
  color: #7a3fb0;
  background: #f5ecff;
  border-color: #d9bff5;
}

.rk-clip {
  color: #0f766e;
  background: #eefaf7;
  border-color: #b8e6dc;
}

.rk-cn {
  color: #b45309;
  background: #fef6e7;
  border-color: #f6d9a4;
}

.rk-up {
  color: #1e40af;
  background: #eff3ff;
  border-color: #c7d4fb;
}

.rk-embed {
  color: #0f766e;
  background: #eefaf7;
  border-color: #b8e6dc;
}

.rk-other {
  color: #57534e;
  background: #f5f5f4;
  border-color: #e2ded8;
}

.res-name {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 12px;
  color: #2f2a24;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.res-detail {
  font-size: 11px;
  color: #a2967f;
  white-space: nowrap;
}

.res-node {
  margin-left: auto;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
  color: #b8ae9c;
  flex: 0 0 auto;
}

.raw summary {
  cursor: pointer;
  padding: 9px 14px;
  font-size: 13px;
  font-weight: 600;
  background: #fffdf8;
  display: flex;
  align-items: center;
  gap: 10px;
}

.raw pre {
  margin: 0;
  padding: 12px 16px;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  color: #4a4238;
  white-space: pre-wrap;
  word-break: break-word;
  background: #fcfaf4;
  max-height: 340px;
  overflow: auto;
}

.kv {
  display: flex;
  gap: 12px;
  padding: 5px 14px;
  font-size: 12px;
  border-bottom: 1px solid #f6f1e6;
}

.kv:last-child {
  border-bottom: none;
}

.kv-k {
  flex: 0 0 150px;
  color: #a2967f;
  word-break: break-all;
}

.kv-v {
  color: #3a342c;
  word-break: break-word;
  white-space: pre-wrap;
}

.empty-hint {
  font-size: 13px;
  color: #8a8073;
  line-height: 1.7;
}

.usage {
  font-size: 12px;
  color: #6b6154;
  line-height: 1.7;
  white-space: pre-wrap;
}

.unknown {
  background: #fff;
  border: 1px solid #eae3d5;
  border-radius: 12px;
  padding: 20px;
}

.unknown h2 {
  font-size: 14px;
  margin-bottom: 8px;
}

.unknown p {
  font-size: 13px;
  color: #6b6154;
  line-height: 1.7;
}

@media (max-width: 900px) {
  .work {
    grid-template-columns: 1fr;
  }

  .left {
    position: static;
    max-height: none;
  }

  .preview img {
    max-height: 46vh;
  }

  .tips {
    grid-template-columns: 1fr;
  }
}
</style>
