<template>
  <span class="pn">
    <template v-for="(n, i) in nodes" :key="i">
      <template v-if="n.kind === 'text'">{{ n.text }}</template>

      <span
        v-else-if="n.kind === 'group'"
        class="grp"
        :class="[OPEN_CLASS[n.open], weightTone(childEff(n))]"
      >
        <PromptNodes :nodes="n.children" :eff="childEff(n)" :depth="depth + 1" />
        <sup class="w" :class="{ 'w-impl': n.weight === null }" v-if="showWeight(n)">{{ fmtWeight(childEff(n)) }}</sup>
      </span>

      <span v-else-if="n.kind === 'tag'" class="tag" :class="'tag-' + (TAG_KIND[n.tag] || 'other')">
        <span class="tag-name">{{ n.tag }}:{{ n.name }}</span>
        <span class="tag-w" v-if="n.weight !== null">{{ n.weight }}</span>
      </span>

      <span v-else-if="n.kind === 'keyword'" class="kw">{{ n.text }}</span>

      <span v-else-if="n.kind === 'alt'" class="alt">|</span>
    </template>
  </span>
</template>

<script setup lang="ts">
import { DEFAULT_WEIGHT, type PromptNode } from './parse';

const props = withDefaults(defineProps<{ nodes: PromptNode[]; eff?: number; depth?: number }>(), {
  eff: 1,
  depth: 0,
});

const OPEN_CLASS = { '(': 'go-paren', '[': 'go-bracket', '{': 'go-brace' };

const TAG_KIND: Record<string, string> = {
  lora: 'lora',
  lyco: 'lora',
  hypernet: 'hyper',
  embedding: 'embed',
  ti: 'embed',
};

function childEff(n: Extract<PromptNode, { kind: 'group' }>) {
  return props.eff * (n.weight ?? DEFAULT_WEIGHT[n.open] ?? 1);
}

function showWeight(n: Extract<PromptNode, { kind: 'group' }>) {
  const v = childEff(n);
  return Math.abs(v - 1) > 0.005 || n.weight !== null;
}

function fmtWeight(v: number) {
  const s = v.toFixed(2);
  return s.endsWith('0') ? s.slice(0, -1) : s;
}

function weightTone(v: number) {
  if (v > 1.02) return 'up';
  if (v < 0.98) return 'down';
  return 'flat';
}
</script>

<style scoped>
.pn {
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.95;
  font-size: 14px;
  color: #2c2c2c;
}

.grp {
  border-radius: 4px;
  padding: 1px 2px;
  box-decoration-break: clone;
  border-bottom: 1px solid transparent;
}

.go-paren {
  background: rgba(240, 120, 20, 0.08);
  border-bottom-color: rgba(240, 120, 20, 0.35);
}

.go-bracket {
  background: rgba(60, 120, 240, 0.08);
  border-bottom-color: rgba(60, 120, 240, 0.35);
}

.go-brace {
  background: rgba(150, 80, 220, 0.08);
  border-bottom-color: rgba(150, 80, 220, 0.35);
}

.grp.up {
  background: rgba(235, 90, 20, 0.16);
}

.grp.down {
  background: rgba(60, 120, 240, 0.16);
}

.w {
  font-size: 10px;
  margin-left: 1px;
  color: #8a6a2a;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid rgba(180, 140, 60, 0.35);
  border-radius: 4px;
  padding: 0 3px;
  vertical-align: super;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.w-impl {
  color: #a99b82;
  border-color: rgba(180, 160, 120, 0.25);
  background: rgba(255, 253, 246, 0.9);
}

.tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 6px;
  padding: 0 6px;
  margin: 0 1px;
  font-size: 12px;
  line-height: 18px;
  vertical-align: baseline;
  border: 1px solid;
}

.tag-lora {
  color: #7a3fb0;
  background: #f5ecff;
  border-color: #d9bff5;
}

.tag-hyper {
  color: #b03f7a;
  background: #fff0f7;
  border-color: #f5c0dc;
}

.tag-embed {
  color: #1f7a6b;
  background: #eafaf6;
  border-color: #b6e5da;
}

.tag-other {
  color: #5a5a5a;
  background: #f2f2f2;
  border-color: #dcdcdc;
}

.tag-name {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
}

.tag-w {
  font-size: 10px;
  background: rgba(255, 255, 255, 0.9);
  border-radius: 3px;
  padding: 0 3px;
  border: 1px solid currentColor;
  opacity: 0.75;
}

.kw {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: #fff;
  background: #6b6b6b;
  border-radius: 4px;
  padding: 0 5px;
  margin: 0 2px;
}

.alt {
  color: #c05a00;
  font-weight: 700;
}
</style>
