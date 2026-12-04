import fs from 'fs';

const p = 'src/prompt/parse.ts';
let s = fs.readFileSync(p, 'utf8');

// ---------- 1) 采样器选择：先精确匹配，避免 KSamplerSelect 抢到位置 ----------
s = s.replace(
`  const sampler =
    nodes.find((n) => /KSampler|SamplerCustom/i.test(n.class_type)) ||
    nodes.find((n) => n.inputs?.positive && n.inputs?.negative) ||
    null;`,
`  const SAMPLER_ORDER = [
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
  if (!sampler) sampler = nodes.find((n) => n.inputs?.positive && n.inputs?.negative) || null;`);

// ---------- 2) 条件与参数：SamplerCustomAdvanced 走 guider / noise / sigmas ----------
s = s.replace(
`  const val = (k: string) => resolveScalar(sampler, k);`,
`  // SamplerCustomAdvanced 这类：positive/negative 在 guider 上，steps 在 sigmas，seed 在 noise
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
  };`);

s = s.replace(
`  a.positive = textOfNode(byId(String((sampler.inputs.positive || [])[0] ?? ''))).trim();
  a.negative = textOfNode(byId(String((sampler.inputs.negative || [])[0] ?? ''))).trim();`,
`  const posLink = sampler.inputs?.positive ?? guider?.inputs?.positive;
  const negLink = sampler.inputs?.negative ?? guider?.inputs?.negative;
  a.positive = textOfNode(byId(String(posLink?.[0] ?? ''))).trim();
  a.negative = textOfNode(byId(String(negLink?.[0] ?? ''))).trim();`);

// ---------- 3) 翻译：年份 / 画师标签这类规则直出 ----------
s = s.replace(
`    const tag = base.match(/^(lora|lyco|hypernet|embedding|ti)[:：](.+)$/i);`,
`    if (!zh && /^year\\s*\\d{4}$/i.test(base)) zh = base.replace(/\\D/g, '') + ' 年';
    if (!zh && /^\\d{4}$/.test(base)) zh = base + ' 年';
    if (!zh && /^@/.test(base)) zh = \`画师 \${base}\`;
    if (!zh && /^[a-z0-9_]+\\s+style$/i.test(base) && base.length > 6) zh = \`\${base.slice(0, -6)} 画风\`;
    const tag = base.match(/^(lora|lyco|hypernet|embedding|ti)[:：](.+)$/i);`);

fs.writeFileSync(p, s);
console.log('ok', s.includes('SAMPLER_ORDER'), s.includes('guider'), s.includes('画师'));
