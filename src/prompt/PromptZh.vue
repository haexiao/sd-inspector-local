<template>
  <div class="pl">
    <div class="pl-h">
      <span class="lbl">中文对照</span>
      <span class="stat" v-if="ready">{{ hit }}/{{ segs.length }} 段命中</span>
      <span class="stat loading" v-else>词典加载中…</span>
      <button class="tog" @click="hideZh = !hideZh">{{ hideZh ? '显示翻译' : '隐藏翻译' }}</button>
    </div>

    <div class="pl-b">
      <span class="seg" v-for="(s, i) in segs" :key="i">
        <span class="en"
          ><PromptNodes :nodes="s.nodes" /><span class="cm" v-if="i < segs.length - 1">,</span></span
        >
        <span class="zh" v-if="!hideZh && s.zh">{{ s.zh }}</span>
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import PromptNodes from './PromptNodes.vue';
import { parsePrompt, splitTopSegments, translateSegments, type PromptNode } from './parse';

const props = defineProps<{ text: string }>();
const dict = ref<Record<string, string>>({});
const ready = ref(false);
const hideZh = ref(false);

let loader: Promise<Record<string, string>> | null = null;
function loadDict() {
  if (!loader) {
    const url = `${import.meta.env.BASE_URL || '/'}tagdict.json`;
    loader = fetch(url)
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}));
  }
  return loader;
}

interface Seg {
  nodes: PromptNode[];
  zh: string;
  raw: string;
}

const segs = computed<Seg[]>(() => {
  const text = props.text || '';
  return splitTopSegments(text).map((seg) => {
    const rows = translateSegments(seg, dict.value).rows;
    const zh = rows
      .map((r) => r.zh)
      .filter(Boolean)
      .join('、');
    return { nodes: parsePrompt(seg), zh, raw: seg.replace(/[()[\]{}]/g, '') };
  });
});

const hit = computed(() => segs.value.filter((s) => s.zh).length);

async function ensure() {
  if (ready.value || !props.text) return;
  dict.value = await loadDict();
  ready.value = true;
}

onMounted(ensure);
watch(() => props.text, ensure);
</script>

<style scoped>
.pl {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pl-h {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: #a89c88;
}

.lbl {
  color: #8a6a2a;
  font-weight: 600;
}

.stat.loading {
  color: #b8ae9c;
}

.tog {
  margin-left: auto;
  border: 1px solid #e6ddcd;
  background: #fff;
  color: #7a7061;
  border-radius: 6px;
  font-size: 11px;
  padding: 1px 8px;
  cursor: pointer;
}

.tog:hover {
  background: #fff8ec;
  color: #3a342c;
}

.pl-b {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 2px 9px;
}

.seg {
  display: inline-flex;
  flex-direction: column;
  max-width: 100%;
  padding: 0;
}

.en {
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}

.cm {
  color: #b8ae9c;
  margin-right: 4px;
}

.zh {
  font-size: 11px;
  line-height: 1.15;
  color: #9c9c9c;
  margin-top: 1px;
  padding-left: 0;
  white-space: pre-wrap;
  word-break: break-word;
}

.zh.miss {
  color: #b8ae9c;
}
</style>
