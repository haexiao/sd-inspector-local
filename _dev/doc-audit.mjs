import fs from 'fs';
const p = '说明-原理与用法.md';
let s = fs.readFileSync(p, 'utf8');
if (!s.includes('## 九、')) {
  s += `
## 九、拿本机 614 张出图做的体检（2026-12）

数据：\`ComfyUI/output\` 共 614 张 PNG、1.2 GB，全部是 ComfyUI 格式；平均 15.8 个节点；
涉及 8 个主模型、7 个 LoRA（LoRA 引用 1812 次，平均每张 3 个）。

体检发现并修掉的问题：

| 问题 | 现象 | 修法 |
| --- | --- | --- |
| 采样器识别顺序错 | \`KSamplerSelect\` 被当成采样器，Steps/Seed/CFG 全空（1 张） | 改成精确优先：KSampler → KSamplerAdvanced → SamplerCustomAdvanced → 兜底 |
| 高级采样器读不到条件 | \`SamplerCustomAdvanced\` 图正负提示词都为空 | 走 \`guider\` / \`noise\` / \`sigmas\` 取条件、cfg、seed、steps |
| 正负提示词串味 | Qwen 图的正负走同一节点两个输出，显示成同一段 | 读 \`negative_prompt\` 字段区分正负 |
| 步数拿不到 | 用 \`ManualSigmas\` 的图没有 Steps | 按 sigma 个数 − 1 推算 |
| 模型链断在缓存节点 | 部分图 Model 空 | 模型链支持从 guider 起步、穿过 cache 节点 |
| 正面为空时一片空白 | 2 张图正面本来就是空字符串，界面像解析失败 | 明确显示「正面提示词是空的」说明卡 |

翻译覆盖率从 79.4% 提到 84.6%（24593 段），剩余为组合型短语（\`long light brown hair\`、\`teal blue eyes\`）与人名。

仍然存在的短板：

1. **没有批量**：614 张只能一张一张拖，缺少列表/网格视图与批量导出（CSV/JSON）。
2. **没有检索**：想找「某角色/某画师/某个 seed」得手动翻。
3. **组合短语翻译**：颜色+名词这类没做语法组合，靠人工补词表。
4. 大图（5 MB 以上）首次解码略慢；无缩略图缓存。
`;
  fs.writeFileSync(p, s);
}
console.log('ok', s.includes('## 九、'));
