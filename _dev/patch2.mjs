import fs from 'fs';

// ---------- A) parse.ts：负面走 negative_prompt 字段；ManualSigmas 推步数 ----------
const p = 'src/prompt/parse.ts';
let s = fs.readFileSync(p, 'utf8');

s = s.replace(
`function textOfNode(node: ComfyNode | null | undefined, depth = 0): string {
  if (!node || depth > 8) return '';
  const inp = node.inputs || {};

  if (typeof inp.text === 'string' && inp.text.trim()) return inp.text;`,
`type Side = 'positive' | 'negative';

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
  if (typeof inp.prompt === 'string' && inp.prompt.trim()) return inp.prompt;`);

s = s.replace(
`  a.positive = textOfNode(byId(String(posLink?.[0] ?? ''))).trim();
  a.negative = textOfNode(byId(String(negLink?.[0] ?? ''))).trim();`,
`  a.positive = textOfNode(byId(String(posLink?.[0] ?? '')), 0, 'positive').trim();
  a.negative = textOfNode(byId(String(negLink?.[0] ?? '')), 0, 'negative').trim();`);

// 步数：ManualSigmas 这类按 sigma 个数推算
s = s.replace(
`  if (a.size) a.params.push({ key: 'Size', value: a.size, kind: 'size' });`,
`  if (!a.params.some((x) => x.key === 'Steps') && sigmasNode) {
    const raw = sigmasNode.inputs?.sigmas;
    if (typeof raw === 'string' && raw.includes(',')) {
      const n = raw.split(',').filter((x: string) => x.trim()).length;
      if (n > 1) a.params.push({ key: 'Steps', value: String(n - 1), kind: 'num' });
    }
  }
  if (a.size) a.params.push({ key: 'Size', value: a.size, kind: 'size' });`);

fs.writeFileSync(p, s);

// ---------- B) 词典：补审计里出现最多的短语 ----------
const dp = '_dev/tools/tagdict-extra.json';
const j = JSON.parse(fs.readFileSync(dp, 'utf8'));
Object.assign(j, {
  'light blue hair': '浅蓝色头发',
  'red highlights': '红色挑染',
  'blue highlights': '蓝色挑染',
  'twin tails': '双马尾',
  'black hair ribbon': '黑色发带',
  'black stockings': '黑色长筒袜',
  'black thighhighs': '黑色过膝袜',
  'clean composition': '干净的构图',
  'detailed background': '细致背景',
  'simple composition': '简洁构图',
  'warm lighting': '暖色光照',
  'cool lighting': '冷色光照',
  'girl lying on back': '仰躺的女孩',
  'girl on back': '仰躺',
  'messy sheets': '凌乱的床单',
  'creampie': '内射',
  'sparkle': '闪光',
  'honkai star rail': '崩坏：星穹铁道',
  'sharp focus': '清晰对焦',
  'sharp focus on facial expressions': '聚焦面部表情',
  'high-quality digital art': '高质量数字绘画',
  'high quality digital art': '高质量数字绘画',
  'a highly aesthetic pixiv style illustration': '极具美感的 Pixiv 风格插画',
  'anime style illustration': '动漫风格插画',
  'focus on facial expression': '聚焦面部表情',
  'sparkling eyes': '闪亮的眼睛',
  'red highlights in hair': '头发红色挑染',
});
fs.writeFileSync(dp, JSON.stringify(j, null, 2) + '\n');
console.log('patched', s.includes('negative_prompt'), s.includes('ManualSigmas') || s.includes('sigmasNode'), Object.keys(j).length);
