<template>
  <section class="cleanup-export">
    <div class="export-head">
      <span>下载与放大</span>
      <small>{{ width }} × {{ height }} px</small>
    </div>

    <button type="button" class="download-original" :disabled="!width || !height" @click="emit('download', { width, height, background: background })">
      <span class="material-symbols-outlined">download</span>
      下载原始图片
      <span class="btn-size">{{ originalFileSizeText }}</span>
    </button>

    <div class="export-section">
      <div class="export-label"><b>输出背景</b><span>导出时的底色</span></div>
      <div class="bg-row">
        <button type="button" :class="{ active: !backgroundEnabled }" @click="backgroundEnabled = false">透明</button>
        <button type="button" :class="{ active: backgroundEnabled }" @click="backgroundEnabled = true">纯色</button>
        <label class="bg-color" :class="{ 'is-off': !backgroundEnabled }" title="选择导出背景色">
          <input v-model="backgroundColor" type="color" :disabled="!backgroundEnabled">
          <span :style="{ background: backgroundColor }"></span>
        </label>
        <em>{{ backgroundEnabled ? backgroundColor.toUpperCase() : '无底色' }}</em>
      </div>
    </div>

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

    <button type="button" class="download-scaled" :disabled="!validSize || isSameSize" @click="emit('download', { width: exportWidth, height: exportHeight, background: background })">
      <span class="material-symbols-outlined">open_in_new</span>
      {{ isSameSize ? '选择倍率或尺寸后下载' : `下载 ${exportWidth} × ${exportHeight}` }}
      <span v-if="!isSameSize" class="btn-size">{{ fileSizeText }}</span>
    </button>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { decodeDataUrl } from '../hooks/useImageUtils'
import { MAX_SIDE, clampSide, dataUrlByteSize, fitSize, formatBytes, renderExport, scaleSize } from '../hooks/cleanExport'

const BASE_MULTIPLIERS = [2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128]

const props = defineProps({
  width: { type: Number, default: 0 },
  height: { type: Number, default: 0 },
  source: { type: String, default: '' },
  revision: { type: Number, default: 0 }
})

const emit = defineEmits(['download'])
const exportWidth = ref(props.width)
const exportHeight = ref(props.height)
const fileSize = ref(0)
const measuring = ref(false)
const backgroundEnabled = ref(false)
const backgroundColor = ref('#ffffff')
let sizeTimer = 0
let sizeToken = 0

const validSize = computed(() => exportWidth.value > 0 && exportHeight.value > 0)
const isSameSize = computed(() => exportWidth.value === props.width && exportHeight.value === props.height)
const maxMultiplier = computed(() => {
  if (!props.width || !props.height) return 0
  return Math.floor(MAX_SIDE / Math.max(props.width, props.height))
})
const multipliers = computed(() => BASE_MULTIPLIERS.filter(value => value <= maxMultiplier.value))
const originalFileSize = computed(() => dataUrlByteSize(props.source))
const originalFileSizeText = computed(() => {
  if (!props.width || !props.height || !props.source) return ''
  return originalFileSize.value ? formatBytes(originalFileSize.value) : '—'
})
const fileSizeText = computed(() => {
  if (!validSize.value) return ''
  if (measuring.value) return '计算中…'
  return fileSize.value ? formatBytes(fileSize.value) : '—'
})
const background = computed(() => (backgroundEnabled.value ? backgroundColor.value : null))

watch(() => [props.width, props.height], ([width, height]) => {
  exportWidth.value = width
  exportHeight.value = height
})
watch([() => props.source, () => props.revision, exportWidth, exportHeight, background], scheduleMeasure, { immediate: true })

const applyMultiplier = value => {
  const next = scaleSize(props.width, props.height, value)
  if (!next.valid) return
  exportWidth.value = next.width
  exportHeight.value = next.height
}
const isActiveMultiplier = value => {
  const next = scaleSize(props.width, props.height, value)
  return next.valid && exportWidth.value === next.width && exportHeight.value === next.height
}
const setWidth = value => {
  const next = fitSize(props.width, props.height, clampSide(value), 'width')
  exportWidth.value = next.width
  exportHeight.value = next.height
}
const setHeight = value => {
  const next = fitSize(props.width, props.height, clampSide(value), 'height')
  exportWidth.value = next.width
  exportHeight.value = next.height
}
const measureFileSize = async token => {
  if (!validSize.value) {
    fileSize.value = 0
    measuring.value = false
    return
  }
  measuring.value = true
  try {
    if (exportWidth.value === props.width && exportHeight.value === props.height && !background.value && props.source.startsWith('data:')) {
      fileSize.value = dataUrlByteSize(props.source)
      return
    }
    const source = await decodeDataUrl(props.source)
    if (token !== sizeToken) return
    const canvas = renderExport(source, { width: exportWidth.value, height: exportHeight.value, background: background.value })
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (token === sizeToken) fileSize.value = blob?.size || 0
  } catch {
    if (token === sizeToken) fileSize.value = 0
  } finally {
    if (token === sizeToken) measuring.value = false
  }
}
function scheduleMeasure() {
  clearTimeout(sizeTimer)
  const token = ++sizeToken
  measuring.value = true
  sizeTimer = setTimeout(() => measureFileSize(token), 220)
}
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
.btn-size{font-family:var(--font-mono);font-size:8px;font-weight:500;color:#8d877a}
.download-scaled .btn-size{color:#657c28}
.bg-row{display:flex;align-items:center;gap:5px}
.bg-row button{height:23px;padding:0 9px;border-radius:3px;border:1px solid #ddd7cb;background:#fff;color:#6f736f;font-size:9px}
.bg-row button:hover{border-color:#cfc7b7;background:#f6f2e9}
.bg-row button.active{border-color:rgba(143,195,39,.7);background:#f2fbdf;color:#42520f}
.bg-color{position:relative;width:23px;height:23px;flex-shrink:0;border-radius:3px;border:1px solid #ddd7cb;overflow:hidden;cursor:pointer}
.bg-color.is-off{opacity:.4;cursor:not-allowed}
.bg-color input{position:absolute;inset:0;width:100%;height:100%;padding:0;border:0;opacity:0;cursor:pointer}
.bg-color input:disabled{cursor:not-allowed}
.bg-color span{display:block;width:100%;height:100%}
.bg-row em{font-family:var(--font-mono);font-size:8px;font-style:normal;color:#a29b8e}
.export-empty{margin:0;padding:5px 7px;border-radius:4px;background:#f3f0e9;font-size:8px;color:#9f988b}
</style>
