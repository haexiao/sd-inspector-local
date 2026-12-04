<template>
  <div class="nodes">
    <div class="node" v-for="n in nodes" :key="n.id">
      <div class="hdr">
        <span class="id">#{{ n.id }}</span>
        <span class="cls" :class="clsTone(n.class_type)">{{ n.class_type }}</span>
        <span class="ttl" v-if="n.title && n.title !== n.class_type">{{ n.title }}</span>
        <span class="res" v-if="resourceName(n)" :class="'rk-' + resKind(n)">{{ resourceName(n) }}</span>
      </div>
      <div class="body">
        <span
          v-for="[k, v] in entries(n)"
          :key="k"
          class="chip"
          :class="kvTone(k, v)"
          :title="String(v)"
        >
          <b>{{ k }}</b>
          <template v-if="isLink(v)"><i class="lnk">← #{{ (v as any)[0] }}</i></template>
          <template v-else-if="k === 'text'">{{ previewText(v) }}</template>
          <template v-else-if="typeof v === 'string' && v.length > 64">{{ v.slice(0, 64) }}…</template>
          <template v-else>{{ v }}</template>
        </span>
        <span class="chip empty" v-if="!entries(n).length">无输入</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ComfyNode } from './parse';
import { collectResources } from './parse';

const props = defineProps<{ nodes: ComfyNode[] }>();

const resources = collectResources(props.nodes);
const resByNode = new Map<string, { name: string; kind: string }>();
for (const r of resources) {
  if (!resByNode.has(r.nodeId)) resByNode.set(r.nodeId, { name: r.name, kind: kindKey(r.kind) });
}

function kindKey(kind: string) {
  return { 主模型: 'model', VAE: 'vae', LoRA: 'lora', CLIP: 'clip', ControlNet: 'cn', 放大模型: 'up', 其它: 'other' }[kind] || 'other';
}

function resourceName(n: ComfyNode) {
  return resByNode.get(n.id)?.name || '';
}

function resKind(n: ComfyNode) {
  return resByNode.get(n.id)?.kind || 'other';
}

function clsTone(c: string) {
  if (/Checkpoint|UNET|VAELoader|LoraLoader|CLIPLoader|ControlNetLoader|UpscaleModelLoader/i.test(c)) return 't-model';
  if (/CLIPTextEncode|Conditioning/i.test(c)) return 't-text';
  if (/KSampler|Sampler/i.test(c)) return 't-sampler';
  if (/SaveImage|PreviewImage/i.test(c)) return 't-out';
  if (/Latent|Empty/i.test(c)) return 't-latent';
  return 't-other';
}

function isLink(v: any) {
  return Array.isArray(v) && v.length === 2 && typeof v[0] === 'string';
}

function entries(n: ComfyNode): [string, any][] {
  return Object.entries(n.inputs || {});
}

function preview(v: any) {
  return String(v).replace(/\s+/g, ' ').trim();
}

const RES_KEYS = /^(ckpt_name|unet_name|vae_name|lora_name|hypernetwork_name|clip_name\d?|control_net_name|model_name|style_model_name|gligen_name)$/;
const SEED_KEYS = /seed/i;
const DIM_KEYS = /^(width|height|batch_size|resolution|upscale_by)$/i;
const SAMPLER_KEYS = /^(sampler_name|scheduler|scheduler_name)$/i;
const VAL_KEYS = /^(steps|cfg|denoise|strength|strength_model|strength_clip|start_at_step|end_at_step|noise_strength)$/i;

function previewText(v: any) {
  const t = preview(v);
  return t.length > 46 ? t.slice(0, 46) + '…' : t;
}

function kvTone(k: string, v: any) {
  if (k === 'text') return 'c-text';
  if (RES_KEYS.test(k) && typeof v === 'string') return 'c-res';
  if (SEED_KEYS.test(k)) return 'c-seed';
  if (DIM_KEYS.test(k)) return 'c-dim';
  if (SAMPLER_KEYS.test(k)) return 'c-sampler';
  if (VAL_KEYS.test(k)) return 'c-val';
  if (Array.isArray(v)) return 'c-link';
  return '';
}
</script>

<style scoped>
.nodes {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.node {
  border: 1px solid #ece5d8;
  border-radius: 9px;
  background: #fffdf8;
  overflow: hidden;
}

.hdr {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: #fcf8ef;
  border-bottom: 1px solid #f3eee4;
  min-width: 0;
}

.id {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
  color: #a89c88;
  flex: 0 0 32px;
}

.cls {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 12px;
  padding: 0 6px;
  border-radius: 4px;
  border: 1px solid;
  white-space: nowrap;
}

.t-model {
  color: #6d28d9;
  background: #f6f0ff;
  border-color: #ddc9f7;
}

.t-text {
  color: #0f766e;
  background: #eefaf7;
  border-color: #b8e6dc;
}

.t-sampler {
  color: #b45309;
  background: #fef6e7;
  border-color: #f6d9a4;
}

.t-out {
  color: #b91c1c;
  background: #fdeeee;
  border-color: #f3c4c4;
}

.t-latent {
  color: #1e40af;
  background: #eff3ff;
  border-color: #c7d4fb;
}

.t-other {
  color: #57534e;
  background: #f5f5f4;
  border-color: #e2ded8;
}

.ttl {
  font-size: 12px;
  color: #7a7061;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.res {
  margin-left: auto;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 5px;
  border: 1px solid;
  max-width: 46%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rk-model {
  color: #4338ca;
  background: #eef2ff;
  border-color: #c7d0fb;
}

.rk-vae {
  color: #be185d;
  background: #fdf2f8;
  border-color: #f6c9de;
}

.rk-lora {
  color: #7a3fb0;
  background: #f5ecff;
  border-color: #d9bff5;
}

.rk-clip {
  color: #0f766e;
  background: #eefaf7;
  border-color: #b8e6dc;
}

.rk-cn {
  color: #b45309;
  background: #fef6e7;
  border-color: #f6d9a4;
}

.rk-up {
  color: #1e40af;
  background: #eff3ff;
  border-color: #c7d4fb;
}

.rk-other {
  color: #57534e;
  background: #f5f5f4;
  border-color: #e2ded8;
}

.body {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding: 7px 10px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
  line-height: 16px;
  padding: 1px 6px;
  border-radius: 5px;
  background: #f6f3ea;
  border: 1px solid #ebe4d6;
  color: #57534e;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.chip b {
  font-weight: 400;
  color: #a89c88;
}

.chip b::after {
  content: '';
}

.c-res {
  background: #f2f0ff;
  border-color: #d9d2fb;
  color: #4338ca;
}

.c-res b {
  color: #8b83c9;
}

.c-seed {
  background: #fff6e8;
  border-color: #f6d9a4;
  color: #b45309;
  font-weight: 600;
}

.c-seed b {
  color: #c99a5c;
}

.c-dim {
  background: #eefaf7;
  border-color: #b8e6dc;
  color: #0f766e;
  font-weight: 600;
}

.c-dim b {
  color: #79b9ad;
}

.c-sampler {
  background: #fdf1e6;
  border-color: #f3cfae;
  color: #9a4b09;
}

.c-sampler b {
  color: #c2926a;
}

.c-val {
  background: #eef2ff;
  border-color: #c7d4fb;
  color: #1e40af;
  font-weight: 600;
}

.c-val b {
  color: #8493d4;
}

.c-link {
  background: #f5f5f4;
  border-color: #e2ded8;
  color: #78716c;
}

.lnk {
  font-style: normal;
  color: #8b83c9;
  font-weight: 600;
}

.c-text {
  background: #f3f7f2;
  border-color: #d8e6d6;
  color: #4a6b45;
  max-width: 100%;
}

.c-text b {
  color: #8aa886;
}

.empty {
  color: #b8ae9c;
}
</style>
