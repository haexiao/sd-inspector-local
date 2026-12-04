import fs from 'fs';
const p = 'src/components/Root.vue';
let s = fs.readFileSync(p, 'utf8');

// 空提示词卡片
s = s.replace(
`        <article class="card" v-if="positiveText">`,
`        <article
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

        <article class="card" v-if="positiveText">`);

s = s.replace(`.usage {`, `.empty-hint {
  font-size: 13px;
  color: #8a8073;
  line-height: 1.7;
}

.usage {`);

fs.writeFileSync(p, s);
console.log('ok', s.includes('empty-hint'));
