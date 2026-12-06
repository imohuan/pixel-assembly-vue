<template>
  <div class="modal" @click.self="$emit('close')">
    <div class="dialog">
      <div class="head"><strong>截图与裁剪</strong><button class="icon" @click="$emit('close')">×</button></div>
      <div class="body">
        <canvas ref="cropCanvas" class="crop"></canvas>
      </div>
      <div class="foot">
        <button @click="$emit('close')">取消</button>
        <button class="primary" @click="exportImage">导出截图</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
const props = defineProps({ editor: { type: Object, required: true } })
defineEmits(['close'])
const cropCanvas = ref(null)
const rect = ref(null)
onMounted(() => {
  rect.value = props.editor.selectionBounds(props.editor.selectedObjects())
  renderCrop()
})
const renderCrop = () => {
  if (!cropCanvas.value || !rect.value) return
  cropCanvas.value.width = cropCanvas.value.clientWidth
  cropCanvas.value.height = cropCanvas.value.clientHeight
  const context = cropCanvas.value.getContext('2d')
  context.clearRect(0, 0, cropCanvas.value.width, cropCanvas.value.height)
  context.fillStyle = '#070a0e'
  context.fillRect(0, 0, cropCanvas.value.width, cropCanvas.value.height)
  const scale = Math.min(cropCanvas.value.width / rect.value.w, cropCanvas.value.height / rect.value.h)
  const ox = (cropCanvas.value.width - rect.value.w * scale) / 2
  const oy = (cropCanvas.value.height - rect.value.h * scale) / 2
  for (const object of props.editor.selectedObjects()) {
    const image = new Image()
    image.onload = () => context.drawImage(image, ox + object.x * scale, oy + object.y * scale, object.width * scale, object.height * scale)
    image.src = object.dataUrl
  }
  context.strokeStyle = '#fff'
  context.lineWidth = 2
  context.strokeRect(ox, oy, rect.value.w * scale, rect.value.h * scale)
}
const exportImage = () => {
  if (!rect.value) return
  const output = document.createElement('canvas')
  output.width = Math.max(1, Math.round(rect.value.w))
  output.height = Math.max(1, Math.round(rect.value.h))
  const context = output.getContext('2d')
  context.imageSmoothingEnabled = false
  for (const object of props.editor.selectedObjects()) {
    const image = new Image()
    image.onload = () => context.drawImage(image, object.x - rect.value.x, object.y - rect.value.y, object.width, object.height)
    image.src = object.dataUrl
  }
  setTimeout(() => {
    const link = document.createElement('a')
    link.download = 'pixel-crop.png'
    link.href = output.toDataURL('image/png')
    link.click()
  }, 120)
}
</script>

<style scoped>
.modal{position:fixed;inset:0;background:rgba(0,0,0,.74);display:flex;align-items:center;justify-content:center;padding:20px;z-index:20}
.dialog{width:min(1040px,96vw);height:min(780px,94vh);background:#141b23;border:1px solid #3a4757;border-radius:10px;display:grid;grid-template-rows:auto minmax(0,1fr) auto}
.head,.foot{padding:12px 15px;display:flex;align-items:center;justify-content:space-between}
.head{border-bottom:1px solid var(--line)}
.foot{border-top:1px solid var(--line);justify-content:flex-end}
.body{min-height:0;background:#070a0e;position:relative}
.crop{width:100%;height:100%;display:block;touch-action:none}
</style>
