import fs from 'fs';

const p = 'src/prompt/parse.ts';
let s = fs.readFileSync(p, 'utf8');
s = s.replace(
`  let modelNode = byId(String((sampler.inputs.model || [])[0] ?? ''));`,
`  const modelLink = sampler.inputs?.model ?? guider?.inputs?.model;
  let modelNode = byId(String(modelLink?.[0] ?? ''));`);
fs.writeFileSync(p, s);

const dp = '_dev/tools/tagdict-extra.json';
const j = JSON.parse(fs.readFileSync(dp, 'utf8'));
Object.assign(j, {
  'kneeling on bed': '跪在床上',
  'anime screen tone': '动漫网点',
  'blue nail polish': '蓝色指甲油',
  'cute and slightly suggestive': '可爱且略微挑逗',
  'cozy atmosphere': '温馨氛围',
  'open white shirt': '敞开的白衬衫',
  'morning light': '晨光',
  'long straight hair': '长直发',
  'legs spread wide': '双腿大张',
  'romantic': '浪漫',
  'intimate': '亲密',
  'location': '场景',
  'blue archive': '蔚蓝档案',
  'kyouyama kazusa': '杏山和纱',
  'slightly suggestive': '略挑逗',
  'on bed': '在床上',
  'white shirt': '白衬衫',
  'black thighhighs': '黑色过膝袜',
  'blue nail polish': '蓝色指甲油',
  'screen tone': '网点',
});
fs.writeFileSync(dp, JSON.stringify(j, null, 2) + '\n');
console.log('ok', s.includes('guider?.inputs?.model'), Object.keys(j).length);
