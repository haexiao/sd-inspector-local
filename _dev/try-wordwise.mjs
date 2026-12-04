// 试验：未收录的长句/复合标签用「逐词替换」兜底，看效果与覆盖率
import { readFileSync } from 'node:fs';

const dict = JSON.parse(readFileSync('public/tagdict.json', 'utf8'));
const norm = (s) => s.toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim();

const samples = [
  'smooth skin',
  'wooden interior',
  'long black hair',
  'heavy-lidded eyes',
  'silk texture',
  'nude upper body',
  'petite female',
  'medium shot',
  'soft sunlight',
  'girl lying flat on a tatami floor supine with upper body sleeves remaining and lower skirt pulled down exposing crotch and abdomen',
  'she is wearing a black and white swimsuit with frilled trim under a white jacket that has slipped off one shoulder',
  'morning mood inside shrine room',
  'with her white kimono top slipped off one shoulder',
  'girl sitting on a tree branch gently holding a white cat against her chest while looking down at the viewer with a calm expression',
];

const STOP = new Set(['a', 'an', 'the', 'of', 'with', 'and', 'while', 'as', 'to', 'in', 'on', 'at', 'her', 'his', 'their', 'is', 'are', 'was', 'that', 'this', 'it', 'by', 'from', 'for', 'into', 'over', 'up', 'down', 'off', 'only', 'before', 'after']);

function wordwise(seg) {
  const words = norm(seg).split(' ').filter(Boolean);
  let known = 0;
  const out = [];
  for (const w of words) {
    const zh = dict[w];
    if (zh) { known++; out.push(zh); }
    else if (STOP.has(w)) out.push('');
    else out.push(w);
  }
  const ratio = known / Math.max(1, words.filter((w) => !STOP.has(w)).length);
  return { text: out.filter(Boolean).join(''), ratio, known };
}

for (const s of samples) {
  const r = wordwise(s);
  const flag = r.ratio >= 0.5 ? '✓' : '·';
  console.log(`${flag} [${(r.ratio * 100).toFixed(0)}%] ${s}\n    → ${r.text}\n`);
}
