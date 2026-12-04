// 提示词语法解析：把纯文本 prompt 拆成带权重的语法树，并把 parameters 串拆成键值对
// 说明：原站只做字符串分割，这里的权重/标签/嵌套是本地移植版新增的解析层

export type PromptNode =
  | { kind: 'text'; text: string }
  | { kind: 'group'; open: '(' | '[' | '{'; weight: number | null; children: PromptNode[] }
  | { kind: 'tag'; tag: string; name: string; weight: number | null; raw: string }
  | { kind: 'keyword'; text: string }
  | { kind: 'alt' };

const CLOSE: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
export const DEFAULT_WEIGHT: Record<string, number> = { '(': 1.1, '[': 1 / 1.1, '{': 1.05 };

/** 找与 open 配对的右括号（同类型计数，跳过反斜杠转义） */
function findClose(src: string, from: number, open: string): number {
  const close = CLOSE[open];
  let depth = 0;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') { i++; continue; }
    if (c === open) depth++;
    else if (c === close) {
      if (depth === 0) return i;
      depth--;
    }
  }
  return -1;
}

const TAG_RE = /<([a-zA-Z_][\w-]*):([^<>]*)>|\b(BREAK|ADDBASE|ADDCOL|ADDROW|ADDCOMM|AND)\b|(\|)/g;

function pushText(out: PromptNode[], text: string) {
  if (!text) return;
  TAG_RE.lastIndex = 0;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = TAG_RE.exec(text))) {
    if (m.index > last) out.push({ kind: 'text', text: text.slice(last, m.index) });
    if (m[1]) {
      const parts = m[2].split(':');
      let weight: number | null = null;
      const tail = parts[parts.length - 1];
      if (parts.length > 1 && tail !== '' && !Number.isNaN(Number(tail))) {
        weight = Number(parts.pop());
      }
      out.push({ kind: 'tag', tag: m[1].toLowerCase(), name: parts.join(':'), weight, raw: m[0] });
    } else if (m[3]) {
      out.push({ kind: 'keyword', text: m[3] });
    } else {
      out.push({ kind: 'alt' });
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
}

export function parsePrompt(src: string): PromptNode[] {
  const out: PromptNode[] = [];
  let buf = '';
  const flush = () => { if (buf) { pushText(out, buf); buf = ''; } };

  for (let i = 0; i < src.length;) {
    const c = src[i];
    if (c === '\\' && i + 1 < src.length) { buf += src.slice(i, i + 2); i += 2; continue; }
    if (CLOSE[c]) {
      const end = findClose(src, i + 1, c);
      if (end === -1) { buf += c; i++; continue; }
      flush();
      let inner = src.slice(i + 1, end);
      let weight: number | null = null;
      const m = inner.match(/:([0-9]*\.?[0-9]+)\s*$/);
      if (m && m.index !== undefined) {
        weight = Number(m[1]);
        inner = inner.slice(0, m.index);
      }
      out.push({ kind: 'group', open: c as '(' | '[' | '{', weight, children: parsePrompt(inner) });
      i = end + 1;
      continue;
    }
    buf += c;
    i++;
  }
  flush();
  return out;
}

/** 判断这段文本里是否有值得高亮的语法 */
export function hasSyntax(text: string): boolean {
  if (!text) return false;
  return /[([{<]|\b(BREAK|AND)\b/.test(text);
}

// ---------------- parameters 字符串解析 ----------------

export interface ParamItem {
  key: string;
  value: string;
  kind: 'seed' | 'size' | 'model' | 'hash' | 'num' | 'text';
}

/** 按顶层分隔符切分，跳过双引号内的内容（Lora hashes 里含逗号） */
export function splitTopLevel(s: string, sep = ','): string[] {
  const out: string[] = [];
  let buf = '';
  let quote = false;
  for (const ch of s) {
    if (ch === '"') { quote = !quote; buf += ch; continue; }
    if (ch === sep && !quote) { out.push(buf); buf = ''; continue; }
    buf += ch;
  }
  out.push(buf);
  return out.map((x) => x.trim()).filter(Boolean);
}

const PRIORITY = [
  'steps', 'sampler', 'schedule type', 'cfg scale', 'seed', 'size',
  'model', 'model hash', 'vae', 'vae hash', 'denoising strength',
  'clip skip', 'hires upscale', 'hires steps', 'hires upscaler',
  'lora hashes', 'ti hashes', 'version', 'ensd',
];

function classify(key: string, value: string): ParamItem['kind'] {
  const k = key.toLowerCase();
  if (k === 'seed' || k.includes('seed')) return 'seed';
  if (k === 'size' || k === 'resolution') return 'size';
  if (k.includes('hash')) return 'hash';
  if (k.startsWith('model') || k === 'vae' || k === 'sampler') return 'model';
  if (/^-?[\d.]+$/.test(value)) return 'num';
  return 'text';
}

export function parseParams(raw: string): ParamItem[] {
  if (!raw) return [];
  const items: ParamItem[] = [];
  for (const part of splitTopLevel(raw)) {
    const i = part.indexOf(':');
    if (i <= 0) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (!key) continue;
    items.push({ key, value, kind: classify(key, value) });
  }
  const rank = (k: string) => {
    const i = PRIORITY.indexOf(k.toLowerCase());
    return i === -1 ? 999 : i;
  };
  return items.sort((a, b) => rank(a.key) - rank(b.key));
}

/** A1111 / NAI-DESCRIPTION 的整串切分 */
export function splitA1111(text: string) {
  const idx = text.indexOf('Steps: ');
  let promptPart = text;
  let paramsRaw = '';
  if (idx !== -1) {
    promptPart = text.slice(0, idx);
    paramsRaw = text.slice(idx);
  }
  const negIdx = promptPart.indexOf('Negative prompt: ');
  let positive = promptPart;
  let negative = '';
  if (negIdx !== -1) {
    positive = promptPart.slice(0, negIdx);
    negative = promptPart.slice(negIdx + 'Negative prompt: '.length);
  }
  return { positive: positive.trim(), negative: negative.trim(), paramsRaw: paramsRaw.trim() };
}

// ---------------- ComfyUI 图结构解析 ----------------

export interface ComfyNode {
  id: string;
  class_type: string;
  inputs: Record<string, any>;
  title?: string;
}

export interface ComfyAnalysis {
  sampler: ComfyNode | null;
  samplerName: string;
  params: ParamItem[];
  positive: string;
  negative: string;
  model: string;
  size: string;
  nodeCount: number;
  nodes: ComfyNode[];
  clipSkips: string[];
}

let nodeIndex = new Map<string, ComfyNode>();

const isLink = (v: any): v is [string, number] =>
  Array.isArray(v) && v.length >= 2 && !Array.isArray(v[0]) && typeof v[0] !== 'object';

const byId = (id: string) => nodeIndex.get(String(id)) || null;

/** 同名/别名兜底：sampler 的 steps 常常连到一个只叫 steps_total 的配置节点 */
const LINK_ALIASES: Record<string, string[]> = {
  steps: ['steps', 'steps_total', 'step', 'step_count'],
  cfg: ['cfg', 'cfg_scale', 'scale', 'guidance'],
  sampler_name: ['sampler_name', 'sampler', 'sampler_type'],
  scheduler: ['scheduler', 'schedule', 'scheduler_name'],
  seed: ['seed', 'noise_seed', 'seed_num'],
  denoise: ['denoise', 'denoising_strength', 'strength'],
  positive: ['positive'],
  negative: ['negative'],
};

/** 少数「配置节点」按输出槽位给字段名（rgthree 之类多输出节点） */
const SLOT_MAP: Record<string, string[]> = {
  'KSampler Config (rgthree)': ['steps_total', 'refiner_step', 'cfg', 'sampler_name', 'scheduler', 'denoise', 'seed'],
};

const SCALAR_KEYS = ['value', 'text', 'string', 'STRING', 'INT', 'FLOAT', 'int', 'float', 'number'];

function resolveScalar(node: ComfyNode | null, key: string, depth = 0): string | null {
  if (!node || depth > 8) return null;
  const inp = node.inputs || {};
  const raw = inp[key];

  if (raw !== undefined && raw !== null && !isLink(raw)) return String(raw);
  for (const alias of LINK_ALIASES[key] || []) {
    const v = inp[alias];
    if (v !== undefined && v !== null && !isLink(v)) return String(v);
  }

  if (isLink(raw)) {
    const src = byId(raw[0]);
    if (src) {
      for (const alias of [key, ...(LINK_ALIASES[key] || [])]) {
        const v = (src.inputs || {})[alias];
        if (v !== undefined && v !== null && !isLink(v)) return String(v);
      }
      const slotMap = SLOT_MAP[src.class_type];
      if (slotMap) {
        const field = slotMap[Number(raw[1])];
        const v = field ? (src.inputs || {})[field] : undefined;
        if (v !== undefined && v !== null && !isLink(v)) return String(v);
      }
      // Reroute / 单输入透传
      for (const v of Object.values(src.inputs || {})) {
        if (!isLink(v)) continue;
        const r = resolveScalar(byId(v[0] as string), key, depth + 1);
        if (r !== null) return r;
      }
      // 兜底：源节点上的第一个标量
      for (const k of SCALAR_KEYS) {
        const v = (src.inputs || {})[k];
        if (typeof v === 'string' || typeof v === 'number') return String(v);
      }
    }
  }
  return null;
}

/** 拼字符串类节点：string_1 / text_a / string2 … 按序号收集 */
function joinParts(node: ComfyNode): string | null {
  const inp = node.inputs || {};
  const keys = Object.keys(inp).filter((k) => /^(strings?|text)[_-]?[a-z0-9]+$/i.test(k));
  if (!keys.length) return null;
  const rank = (k: string) => Number((k.match(/(\d+)$/) || [])[1] ?? 0) || (k.charCodeAt(k.length - 1) - 96);
  keys.sort((a, b) => rank(a) - rank(b));
  const sep = String(inp.delimiter ?? inp.separator ?? inp.sep ?? '');
  const parts = keys.map((k) => resolveScalar(node, k) ?? '').filter((x) => x.trim() !== '');
  if (!parts.length) return null;
  return parts.join(sep);
}

type Side = 'positive' | 'negative';

function textOfNode(node: ComfyNode | null | undefined, depth = 0, side: Side = 'positive'): string {
  if (!node || depth > 8) return '';
  const inp = node.inputs || {};

  // Qwen / Flux 这类编码节点把正负放在同一条节点的两个字段里
  if (side === 'negative' && typeof inp.negative_prompt === 'string' && inp.negative_prompt.trim()) return inp.negative_prompt;
  if (side === 'negative' && isLink(inp.negative_prompt)) {
    const t = textOfNode(byId(String(inp.negative_prompt[0])), depth + 1, 'negative');
    if (t.trim()) return t;
  }
  if (typeof inp.text === 'string' && inp.text.trim()) return inp.text;
  if (typeof inp.prompt === 'string' && inp.prompt.trim()) return inp.prompt;
  if (typeof inp.value === 'string' && inp.value.trim()) return inp.value;
  if (typeof inp.string === 'string' && inp.string.trim()) return inp.string;
  if (typeof inp.prompt === 'string' && inp.prompt.trim()) return inp.prompt;

  const joined = joinParts(node);
  if (joined) return joined;

  const out: string[] = [];
  for (const v of Object.values(inp)) {
    if (!isLink(v)) continue;
    const t = textOfNode(byId(v[0] as string), depth + 1);
    if (t.trim()) out.push(t);
  }
  return out.join('\n');
}

export function parseComfy(json: Record<string, any>): ComfyAnalysis {
  const nodes: ComfyNode[] = Object.entries(json || {})
    .filter(([, v]) => v && typeof v === 'object' && 'class_type' in (v as any))
    .map(([id, v]: [string, any]) => ({
      id,
      class_type: String(v.class_type),
      inputs: v.inputs || {},
      title: v._meta?.title,
    }));
  nodeIndex = new Map(nodes.map((n) => [n.id, n]));

  const SAMPLER_ORDER = [
    /^KSampler$/,
    /^KSamplerAdvanced$/,
    /^SamplerCustomAdvanced$/,
    /^SamplerCustom$/,
    /KSampler/i,
    /Sampler/i,
  ];
  let sampler: ComfyNode | null = null;
  for (const re of SAMPLER_ORDER) {
    const hit = nodes.find((n) => re.test(n.class_type));
    if (hit) { sampler = hit; break; }
  }
  if (!sampler) sampler = nodes.find((n) => n.inputs?.positive && n.inputs?.negative) || null;

  const a: ComfyAnalysis = {
    sampler,
    samplerName: sampler?.class_type || '',
    params: [],
    positive: '',
    negative: '',
    model: '',
    size: '',
    nodeCount: nodes.length,
    nodes: nodes.slice().sort((x, y) => Number(x.id) - Number(y.id)),
    clipSkips: [],
  };
  if (!sampler) return a;

  // SamplerCustomAdvanced 这类：positive/negative 在 guider 上，steps 在 sigmas，seed 在 noise
  const guider = isLink(sampler.inputs?.guider) ? byId(String(sampler.inputs.guider[0])) : null;
  const noiseNode = isLink(sampler.inputs?.noise) ? byId(String(sampler.inputs.noise[0])) : null;
  const sigmasNode = isLink(sampler.inputs?.sigmas) ? byId(String(sampler.inputs.sigmas[0])) : null;
  const samplerSelect = isLink(sampler.inputs?.sampler) ? byId(String(sampler.inputs.sampler[0])) : null;

  const val = (k: string) => {
    const direct = resolveScalar(sampler, k);
    if (direct !== null) return direct;
    if (k === 'cfg' && guider) return resolveScalar(guider, 'cfg');
    if (k === 'seed' && noiseNode) return resolveScalar(noiseNode, 'noise_seed');
    if (k === 'steps' && sigmasNode) return resolveScalar(sigmasNode, 'steps');
    if (k === 'sampler_name' && samplerSelect) return resolveScalar(samplerSelect, 'sampler_name');
    if (k === 'scheduler' && sigmasNode && sigmasNode.class_type === 'BasicScheduler') return resolveScalar(sigmasNode, 'scheduler');
    return null;
  };
  const push = (key: string, value: string | null) => {
    if (value === undefined || value === null || value === '') return;
    a.params.push({ key, value: String(value), kind: classify(key, String(value)) });
  };
  push('Seed', val('seed') ?? val('noise_seed'));
  push('Steps', val('steps'));
  push('CFG scale', val('cfg'));
  push('Sampler', val('sampler_name'));
  push('Scheduler', val('scheduler'));
  push('Denoising strength', val('denoise'));

  const posLink = sampler.inputs?.positive ?? guider?.inputs?.positive;
  const negLink = sampler.inputs?.negative ?? guider?.inputs?.negative;
  a.positive = textOfNode(byId(String(posLink?.[0] ?? '')), 0, 'positive').trim();
  a.negative = textOfNode(byId(String(negLink?.[0] ?? '')), 0, 'negative').trim();

  // 模型链：model → CheckpointLoaderSimple / UNETLoader（可穿过 LoRA 等）
  const modelLink = sampler.inputs?.model ?? guider?.inputs?.model;
  let modelNode = byId(String(modelLink?.[0] ?? ''));
  for (let d = 0; modelNode && d < 8; d++) {
    const m = modelNode.inputs || {};
    const name = resolveScalar(modelNode, 'ckpt_name') || resolveScalar(modelNode, 'unet_name');
    if (name) { a.model = name; break; }
    const next = m.model ?? m.unet;
    modelNode = isLink(next) ? byId(String(next[0])) : null;
  }

  // 尺寸：latent 链 → EmptyLatentImage；找不到就全图找分辨率节点
  let latent = byId(String((sampler.inputs.latent_image || [])[0] ?? ''));
  for (let d = 0; latent && d < 8; d++) {
    const m = latent.inputs || {};
    const w = resolveScalar(latent, 'width');
    const h = resolveScalar(latent, 'height');
    if (w && h) { a.size = `${w}x${h}`; break; }
    const next = m.latent_image ?? m.samples;
    latent = isLink(next) ? byId(String(next[0])) : null;
  }
  if (!a.size) {
    const res = nodes.find((n) => /Empty.*Latent|EmptyLatent/i.test(n.class_type) && n.inputs?.width);
    if (res) a.size = `${res.inputs.width}x${res.inputs.height}`;
  }

  for (const n of a.nodes) {
    const cs = n.inputs?.clip_skip;
    if (cs !== undefined && !isLink(cs)) a.clipSkips.push(String(cs));
  }
  if (!a.params.some((x) => x.key === 'Steps') && sigmasNode) {
    const raw = sigmasNode.inputs?.sigmas;
    if (typeof raw === 'string' && raw.includes(',')) {
      const n = raw.split(',').filter((x: string) => x.trim()).length;
      if (n > 1) a.params.push({ key: 'Steps', value: String(n - 1), kind: 'num' });
    }
  }
  if (a.size) a.params.push({ key: 'Size', value: a.size, kind: 'size' });
  if (a.model) a.params.push({ key: 'Model', value: a.model, kind: 'model' });
  a.params = parseParams(a.params.map((p) => `${p.key}: ${p.value}`).join(', '));
  return a;
}

// ---------------- ComfyUI 资源（模型 / VAE / LoRA / CLIP …）收集 ----------------

export interface ComfyResource {
  kind: '主模型' | 'VAE' | 'LoRA' | 'CLIP' | 'ControlNet' | '放大模型' | '其它';
  name: string;
  detail?: string;
  nodeId: string;
  classType: string;
}

const LOADER_RULES: { re: RegExp; kind: ComfyResource['kind']; keys: string[] }[] = [
  { re: /^CheckpointLoader/, kind: '主模型', keys: ['ckpt_name'] },
  { re: /^UNETLoader/, kind: '主模型', keys: ['unet_name'] },
  { re: /^VAELoader/, kind: 'VAE', keys: ['vae_name'] },
  { re: /^LoraLoader/, kind: 'LoRA', keys: ['lora_name'] },
  { re: /^HypernetworkLoader/, kind: 'LoRA', keys: ['hypernetwork_name'] },
  { re: /CLIPVisionLoader/, kind: 'CLIP', keys: ['clip_name'] },
  { re: /CLIPLoader/, kind: 'CLIP', keys: ['clip_name', 'clip_name1', 'clip_name2', 'clip_name3'] },
  { re: /ControlNetLoader|DiffControlNetLoader/, kind: 'ControlNet', keys: ['control_net_name'] },
  { re: /^UpscaleModelLoader/, kind: '放大模型', keys: ['model_name'] },
  { re: /^StyleModelLoader/, kind: '其它', keys: ['style_model_name'] },
  { re: /^GLIGENLoader/, kind: '其它', keys: ['gligen_name'] },
];

export function collectResources(nodes: ComfyNode[]): ComfyResource[] {
  const out: ComfyResource[] = [];
  for (const n of nodes) {
    const rule = LOADER_RULES.find((r) => r.re.test(n.class_type));
    if (!rule) continue;
    for (const k of rule.keys) {
      const v = (n.inputs || {})[k];
      if (typeof v !== 'string' || !v) continue;
      let detail = '';
      const inp = n.inputs || {};
      if (rule.kind === 'LoRA') {
        const ms = inp.strength_model;
        const cs = inp.strength_clip;
        if (ms !== undefined && ms !== null) {
          detail = `模型 ${ms}${cs !== undefined && cs !== null ? ` · CLIP ${cs}` : ''}`;
        } else if (typeof inp.strength === 'number') {
          detail = `权重 ${inp.strength}`;
        }
      }
      if (rule.kind === 'CLIP' && inp.type && k === rule.keys.find((kk) => typeof inp[kk] === 'string')) {
        detail = String(inp.type);
      }
      out.push({ kind: rule.kind, name: v, detail, nodeId: n.id, classType: n.class_type });
    }
  }
  return out;
}

// ---------------- 分段与中文翻译辅助 ----------------

/** 按逗号分段：SD 里括号内的逗号同样是标签分隔符，所以一律按逗号切（转义 \\, 除外） */
export function splitSegments(text: string): string[] {
  const out: string[] = [];
  let buf = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\' && i + 1 < text.length) { buf += text.slice(i, i + 2); i++; continue; }
    if (c === ',') { out.push(buf); buf = ''; continue; }
    buf += c;
  }
  out.push(buf);
  return out.map((x) => x.trim()).filter(Boolean);
}

/** 顶层逗号分段（括号内的逗号保留在段内），用于逐段排版 */
export function splitTopSegments(text: string): string[] {
  const out: string[] = [];
  let buf = '';
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\' && i + 1 < text.length) { buf += text.slice(i, i + 2); i++; continue; }
    if (c === '(' || c === '[' || c === '{' || c === '<') depth++;
    else if (c === ')' || c === ']' || c === '}' || c === '>') depth = Math.max(0, depth - 1);
    if (c === ',' && depth === 0) { out.push(buf); buf = ''; continue; }
    buf += c;
  }
  out.push(buf);
  return out.map((x) => x.trim()).filter(Boolean);
}

/** 去掉权重与括号，得到可用于查词典的纯净短语 */
export function stripWeightSyntax(seg: string): string {
  let s = seg;
  s = s.replace(/<\s*([a-z_]+)\s*:\s*([^:<>]+?)(?::[-\d.]+)?\s*>/gi, (_m, t, n) => `${t}:${n.trim()}`);
  s = s.replace(/\\([()[\]{}|])/g, '$1');
  s = s.replace(/:[-+]?\d*\.?\d+/g, '');
  s = s.replace(/[()[\]{}]/g, '');
  return s.replace(/\s+/g, ' ').trim();
}

/** 词典键规范化：小写、下划线转空格、压缩空白 */
export function normTag(s: string): string {
  return s.toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface ZhRow {
  base: string;
  zh: string;
  seg: string;
}

/** 逐段查词典；整段命中优先，其次按词拼装 */
export function translateSegments(
  text: string,
  dict: Record<string, string>,
): { rows: ZhRow[]; hit: number } {
  const rows: ZhRow[] = [];
  let hit = 0;
  for (const seg of splitSegments(text)) {
    const base = stripWeightSyntax(seg);
    if (!base) continue;
    const key = normTag(base);
    let zh = dict[key] || '';
    if (!zh && key.includes(' ')) {
      const parts = key.split(' ').map((w) => dict[w] || '');
      if (parts.every(Boolean)) zh = parts.join('');
    }
    if (!zh && /^year\s*\d{4}$/i.test(base)) zh = base.replace(/\D/g, '') + ' 年';
    if (!zh && /^\d{4}$/.test(base)) zh = base + ' 年';
    if (!zh && /^@/.test(base)) zh = `画师 ${base}`;
    if (!zh && /^[a-z0-9_]+\s+style$/i.test(base) && base.length > 6) zh = `${base.slice(0, -6)} 画风`;
    const tag = base.match(/^(lora|lyco|hypernet|embedding|ti)[:：](.+)$/i);
    if (!zh && tag) {
      const label = { lora: 'LoRA', lyco: 'LyCORIS', hypernet: '超网络', embedding: '嵌入', ti: '嵌入' }[tag[1].toLowerCase()];
      zh = `${label} ${tag[2].trim()}`;
    }
    if (zh) hit++;
    rows.push({ base, zh, seg });
  }
  return { rows, hit };
}
