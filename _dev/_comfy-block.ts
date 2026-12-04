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

function textOfNode(node: ComfyNode | null | undefined, depth = 0): string {
  if (!node || depth > 8) return '';
  const inp = node.inputs || {};

  if (typeof inp.text === 'string' && inp.text.trim()) return inp.text;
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

  const sampler =
    nodes.find((n) => /KSampler|SamplerCustom/i.test(n.class_type)) ||
    nodes.find((n) => n.inputs?.positive && n.inputs?.negative) ||
    null;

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

  const val = (k: string) => resolveScalar(sampler, k);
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

  a.positive = textOfNode(byId(String((sampler.inputs.positive || [])[0] ?? ''))).trim();
  a.negative = textOfNode(byId(String((sampler.inputs.negative || [])[0] ?? ''))).trim();

  // 模型链：model → CheckpointLoaderSimple / UNETLoader（可穿过 LoRA 等）
  let modelNode = byId(String((sampler.inputs.model || [])[0] ?? ''));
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
  if (a.size) a.params.push({ key: 'Size', value: a.size, kind: 'size' });
  if (a.model) a.params.push({ key: 'Model', value: a.model, kind: 'model' });
  a.params = parseParams(a.params.map((p) => `${p.key}: ${p.value}`).join(', '));
  return a;
}

