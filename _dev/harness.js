// 调试用入口：自动把 fixtures/<name>.png 灌进页面，便于无头浏览器截图验收
// 访问 /harness.html?fixture=a1111|comfy|nai
import 'uno.css';
import '../src/reset.css';
import '../src/style.css';

import { createApp } from 'vue';
import Root from '../src/components/Root.vue';
import ElementPlus from 'element-plus';
import 'element-plus/dist/index.css';

createApp(Root).use(ElementPlus).mount('#app');

const params = new URLSearchParams(location.search);
const name = params.get('fixture') || 'a1111';

async function feed() {
  const fileName = name === 'model' ? 'model.safetensors' : `${name}.png`;
  const res = await fetch(`/_dev/fixtures/${fileName}`);
  const buf = await res.arrayBuffer();
  const file = new File([buf], fileName, {
    type: fileName.endsWith('.png') ? 'image/png' : 'application/octet-stream',
  });
  const dt = new DataTransfer();
  dt.items.add(file);
  const target = document.querySelector('.app');
  if (!target) throw new Error('root not ready');
  target.dispatchEvent(
    new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
  );
  document.documentElement.dataset.fixtureLoaded = name;
}

feed().catch((e) => {
  document.documentElement.dataset.fixtureError = String(e);
  console.error(e);
});


// 调试辅助：把运行期报错显示在页面上，便于无头截图排查
function showError(msg) {
  let el = document.getElementById('__err');
  if (!el) {
    el = document.createElement('pre');
    el.id = '__err';
    el.style.cssText =
      'position:fixed;left:0;right:0;bottom:0;max-height:40vh;overflow:auto;background:#2b0f0f;color:#ffb4b4;font:12px/1.5 monospace;padding:8px;z-index:9999;white-space:pre-wrap';
    document.body.appendChild(el);
  }
  el.textContent += msg + '\n';
}
window.addEventListener('error', (e) => showError('[error] ' + (e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => showError('[reject] ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
