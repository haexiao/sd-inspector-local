<template>
  <div class="params">
    <div v-for="p in sorted" :key="p.key" class="row" :class="'k-' + p.kind">
      <span class="k">{{ p.key }}</span>
      <span class="v">{{ p.value }}</span>
      <button class="cp" title="复制" @click="copy(p.value)">⧉</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { ParamItem } from './parse';

const props = defineProps<{ items: ParamItem[] }>();

const sorted = computed(() => props.items || []);

async function copy(v: string) {
  try {
    await navigator.clipboard.writeText(v);
  } catch {
    /* 忽略 */
  }
}
</script>

<style scoped>
.params {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 8px;
}

.row {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid #e6e0d4;
  border-radius: 8px;
  background: #fffdf8;
  min-width: 0;
}

.tag-row:hover .cp,
.row:hover .cp {
  opacity: 1;
}

.k {
  font-size: 11px;
  color: #9a8f7d;
  letter-spacing: 0.3px;
}

.v {
  font-size: 13px;
  color: #2f2a24;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  overflow-wrap: anywhere;
  line-height: 1.35;
}

.k-seed .v {
  color: #b45309;
  font-weight: 600;
}

.k-size .v {
  color: #0f766e;
  font-weight: 600;
}

.k-model .v {
  color: #6d28d9;
}

.k-hash .v {
  color: #64748b;
  font-size: 12px;
}

.k-num .v {
  color: #1e3a8a;
  font-weight: 600;
}

.cp {
  position: absolute;
  top: 6px;
  right: 6px;
  border: none;
  background: transparent;
  color: #b6ab98;
  cursor: pointer;
  font-size: 12px;
  opacity: 0;
  transition: opacity 0.15s;
  padding: 0 2px;
}

.cp:hover {
  color: #6b5f4d;
}
</style>
