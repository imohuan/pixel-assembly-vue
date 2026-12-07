<template>
  <section class="cleanup-export">
    <div class="export-head">
      <span>下载与放大</span>
      <small>{{ width }} × {{ height }} px</small>
    </div>

    <button type="button" class="download-original" :disabled="!width || !height" @click="emit('download', { width, height })">
      <span class="material-symbols-outlined">download</span>
      下载原始图片
    </button>

    <div class="export-section">
      <div class="export-label"><b>倍数放大</b><span>上限 {{ MAX_SIDE }} px</span></div>
      <div v-if="multipliers.length" class="multiplier-grid">
        <button v-for="value in multipliers" :key="value" type="button" :class="{ active: isActiveMultiplier(value) }" @click="applyMultiplier(value)">{{ value }}×</button>
      </div>
      <p v-else class="export-empty">图片接近最大尺寸，暂无可用倍率</p>
    </div>

    <div class="export-section">
      <div class="export-label"><b>指定尺寸</b><span>输入一边，另一边自动适配</span></div>
      <div class="size-row">
        <label>宽 <input :value="exportWidth" type="number" min="1" :max="MAX_SIDE" @change="setWidth($event.target.value)"></label>
        <span>×</span>
        <label>高 <input :value="exportHeight" type="number" min="1" :max="MAX_SIDE" @change="setHeight($event.target.value)"></label>
        <em>px</em>
      </div>
    </div>

    <button type="button" class="download-scaled" :disabled="!validSize || isSameSize" @click="emit('download', { width: exportWidth, height: exportHeight })">
      <span class="material-symbols-outlined">open_in_new</span>
      {{ isSameSize ? '选择倍率或尺寸后下载' : `下载 ${exportWidth} × ${exportHeight}` }}
    </button>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

const MAX_SIDE = 4080
const BASE_MULTIPLIERS = [2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128]

const props = defineProps({
  width: { type: Number, default: 0 },
  height: { type: Number, default: 0 }
})

const emit = defineEmits(['download'])
const exportWidth = ref(props.width)
const exportHeight = ref(props.height)

const validSize = computed(() => exportWidth.value > 0 && exportHeight.value > 0)
const isSameSize = computed(() => exportWidth.value === props.width && exportHeight.value === props.height)
const maxMultiplier = computed(() => {
  if (!props.width || !props.height) return 0
  return Math.floor(MAX_SIDE / Math.max(props.width, props.height))
})
const multipliers = computed(() => BASE_MULTIPLIERS.filter(value => value <= maxMultiplier.value))

watch(() => [props.width, props.height], ([width, height]) => {
  exportWidth.value = width
  exportHeight.value = height
})

const normalize = value => Math.max(1, Math.min(MAX_SIDE, Math.round(Number(value) || 1)))
const applyMultiplier = value => {
  const nextWidth = normalize(props.width * value)
  const nextHeight = normalize(props.height * value)
  if (Math.max(nextWidth, nextHeight) > MAX_SIDE) return
  exportWidth.value = nextWidth
  exportHeight.value = nextHeight
}
const isActiveMultiplier = value => exportWidth.value === Math.round(props.width * value) && exportHeight.value === Math.round(props.height * value)
const fitWidth = value => {
  const ratio = props.width / props.height
  let nextWidth = normalize(value)
  let nextHeight = normalize(nextWidth / ratio)
  if (Math.max(nextWidth, nextHeight) > MAX_SIDE) {
    nextHeight = MAX_SIDE
    nextWidth = normalize(nextHeight * ratio)
  }
  exportWidth.value = nextWidth
  exportHeight.value = nextHeight
}
const fitHeight = value => {
  const ratio = props.width / props.height
  let nextHeight = normalize(value)
  let nextWidth = normalize(nextHeight * ratio)
  if (Math.max(nextWidth, nextHeight) > MAX_SIDE) {
    nextWidth = MAX_SIDE
    nextHeight = normalize(nextWidth / ratio)
  }
  exportWidth.value = nextWidth
  exportHeight.value = nextHeight
}
const setWidth = value => fitWidth(value)
const setHeight = value => fitHeight(value)
</script>

<style scoped>
.cleanup-export{display:flex;flex-direction:column;gap:7px}
.export-head{display:flex;align-items:center;justify-content:space-between;font-size:10px;font-weight:600;color:#5f635f}
.export-head small{font-family:var(--font-mono);font-size:8px;font-weight:400;color:#a29b8e}
.download-original,.download-scaled{height:28px;display:flex;align-items:center;justify-content:center;gap:5px;border-radius:4px;border:1px solid #ddd7cb;background:#fffefa;color:#5f635f;font-size:9px;font-weight:600}
.download-original:hover,.download-scaled:hover{border-color:#cfc7b7;background:#f6f2e9}
.download-original .material-symbols-outlined,.download-scaled .material-symbols-outlined{font-size:13px}
.download-original:disabled,.download-scaled:disabled{opacity:.4;cursor:not-allowed}
.download-scaled{border-color:rgba(143,195,39,.55);background:#f2fbdf;color:#42520f}
.download-scaled:hover{border-color:rgba(143,195,39,.75);background:#e9f8cd}
.export-section{display:flex;flex-direction:column;gap:5px;padding-top:6px;border-top:1px dashed #e6e1d6}
.export-label{display:flex;align-items:center;justify-content:space-between;font-size:9px;color:#6f736f}
.export-label b{font-weight:600;color:#5f635f}
.export-label span{font-size:8px;color:#a29b8e}
.multiplier-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
.multiplier-grid button{height:23px;border-radius:3px;border:1px solid #ddd7cb;background:#fff;color:#6f736f;font:9px var(--font-mono)}
.multiplier-grid button:hover{border-color:#cfc7b7;background:#f6f2e9}
.multiplier-grid button.active{border-color:rgba(143,195,39,.7);background:#f2fbdf;color:#42520f}
.size-row{display:flex;align-items:center;gap:5px}
.size-row label{display:flex;align-items:center;gap:4px;flex:1;font-size:9px;color:#8d877a}
.size-row input{width:100%;height:23px;padding:0 5px;border-radius:3px;border:1px solid #ddd7cb;background:#fff;font:9px var(--font-mono);color:#3f423c;text-align:center}
.size-row input:focus{outline:1px solid var(--accent-strong);border-color:var(--accent-strong)}
.size-row span,.size-row em{font-size:9px;font-style:normal;color:#a29b8e}
.size-row em{flex-shrink:0}
.export-empty{margin:0;padding:5px 7px;border-radius:4px;background:#f3f0e9;font-size:8px;color:#9f988b}
</style>
