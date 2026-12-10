<template>
  <div class="stage-lite" :class="{ 'is-picker': editor.editing != null && editor.brush.mode === 'picker' }">
    <canvas ref="stageRef" class="lite-stage"></canvas>

    <div
      v-if="editor.editing != null && editor.brushCursor.visible"
      class="brush-ring"
      :class="ringClass"
      :style="ringStyle"
    >
      <svg v-if="editor.brush.mode === 'picker'" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20.71 5.63a2.38 2.38 0 0 0 0-3.36 2.38 2.38 0 0 0-3.36 0l-2.59 2.59-1.41-1.42-2.12 2.12 1.41 1.42-7.35 7.34V18H8.7l7.34-7.35 1.42 1.41 2.12-2.12-1.41-1.41 2.54-2.9Z"/>
      </svg>
    </div>

    <div class="lite-hud">
      <span><b>{{ editor.brush.size }}</b>px</span>
      <i></i>
      <span>{{ Math.round(editor.camera.scale * 100) }}%</span>
      <button type="button" title="适应窗口（R）" @click="fitView">适应</button>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { decodeDataUrl } from '../hooks/useImageUtils'
import { usePixelEditor } from '../hooks/usePixelEditor'

const props = defineProps({
  src: { type: String, required: true },
  interactive: { type: Boolean, default: true },
  brushSize: { type: Number, default: 1 },
  brushColor: { type: String, default: '#ffffff' },
  mode: { type: String, default: 'paint' },
  wandTolerance: { type: Number, default: 32 },
  canvasSettings: { type: Object, default: null },
  gridSettings: { type: Object, default: null },
  overlaySrc: { type: String, default: '' },
  overlayOpacity: { type: Number, default: 1 }
})

const emit = defineEmits(['update:brushSize', 'pick-color', 'history', 'selection-change', 'content-change'])

const editor = usePixelEditor({
  canvasMode: true,
  onPickColor: color => emit('pick-color', color)
})
const stageRef = ref(null)
let loadToken = 0
let overlayToken = 0
let overlayBitmap = null
let bound = false

const ringClass = computed(() => ({
  'is-erase': editor.brush.mode === 'erase',
  'is-wand': editor.brush.mode === 'select-wand',
  'is-select': editor.brush.mode === 'select-rect',
  'is-picker': editor.brush.mode === 'picker'
}))

const ringStyle = computed(() => {
  const mode = editor.brush.mode
  const side = mode === 'select-rect' ? 16 : mode === 'select-wand' ? 22 : Math.max(5, Number(editor.brush.size || 1) * Number(editor.camera.scale || 1))
  return { left: `${editor.brushCursor.x}px`, top: `${editor.brushCursor.y}px`, width: `${side}px`, height: `${side}px` }
})

const emitHistory = () => emit('history', { canUndo: editor.canUndo, canRedo: editor.canRedo })

const fitView = () => {
  if (editor.objects.length) editor.fitAllContent()
}

const focusWorldRect = rect => {
  if (rect) editor.fitRectWorld(rect)
}
const focusSelected = () => editor.focusSelected()

const loadSource = async () => {
  const token = ++loadToken
  return loadSourceFromUrl(props.src, token)
}

const loadSourceFromUrl = async (source, token, options = {}) => {
  if (!source || !stageRef.value) return
  const previousCamera = options.preserveView ? { ...editor.state.camera } : null
  const previousSelection = options.preserveSelection ? editor.selection : null
  editor.state.objects.splice(0)
  editor.state.selectedIds.splice(0)
  editor.state.selected = null
  editor.state.editing = null
  editor.state.history.splice(0)
  editor.state.future.splice(0)
  editor.clearSelection()
  try {
    const bitmap = await decodeDataUrl(source)
    if (token !== loadToken || !stageRef.value) return
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    context.imageSmoothingEnabled = false
    context.drawImage(bitmap, 0, 0)
    editor.addObject({
      name: '清理图层',
      dataUrl: canvas.toDataURL('image/png'),
      width: bitmap.width,
      height: bitmap.height,
      bitmap
    }, { x: bitmap.width / 2, y: bitmap.height / 2 })
    const object = editor.objects[0]
    if (object) {
      editor.enterEdit(object.id)
      if (previousSelection?.mask && previousSelection.width === object.width && previousSelection.height === object.height) {
        editor.state.selection = previousSelection
      }
      if (previousCamera) {
        Object.assign(editor.state.camera, previousCamera)
        editor.render(false)
      } else {
        requestAnimationFrame(() => requestAnimationFrame(fitView))
      }
    }
    emitHistory()
  } catch {
    editor.objects.length = 0
  }
}

watch(() => props.src, loadSource)
watch(() => props.brushSize, value => editor.applyBrushSize(value))
watch(() => props.brushColor, value => editor.applyBrushColor(value))
watch(() => props.mode, value => editor.setBrushMode(value), { immediate: true })
watch(() => props.wandTolerance, value => editor.applyWandTolerance(value))
watch(() => props.canvasSettings, value => value && editor.updateCanvas(value), { deep: true, immediate: true })
watch(() => props.gridSettings, value => value && editor.updateGridSettings(value), { deep: true, immediate: true })
watch(() => props.canvasSettings, () => editor.render(false), { deep: true })
watch(() => props.overlayOpacity, value => editor.setOverlay(overlayBitmap, value))
watch(() => props.overlaySrc, async source => {
  const token = ++overlayToken
  if (!source) {
    overlayBitmap = null
    editor.clearOverlay()
    return
  }
  try {
    const bitmap = await decodeDataUrl(source)
    if (token !== overlayToken) return
    overlayBitmap = bitmap
    editor.setOverlay(bitmap, props.overlayOpacity)
  } catch {
    if (token === overlayToken) {
      overlayBitmap = null
      editor.clearOverlay()
    }
  }
}, { immediate: true })
watch(() => [editor.canUndo, editor.canRedo], emitHistory)
watch(() => editor.editing, () => emitHistory())
watch(() => editor.selection, () => emit('selection-change'))
watch(() => editor.objects[0]?.dataUrl, () => emit('content-change'))

onMounted(() => {
  if (stageRef.value && !bound) {
    editor.bindStage(stageRef.value)
    bound = true
  }
  loadSource()
})

onBeforeUnmount(() => {
  editor.unbindStage()
  bound = false
})

const undo = () => editor.undo()
const redo = () => editor.redo()
const reset = () => loadSource()
const replaceSource = value => loadSourceFromUrl(value, ++loadToken, { preserveView: true, preserveSelection: true })
const exportDataUrl = () => {
  editor.exitEdit()
  return editor.objects[0]?.dataUrl || ''
}
const getDataUrl = () => editor.objects[0]?.dataUrl || ''
const getContentRect = () => editor.contentRect || null
const getContentSize = () => {
  const rect = editor.contentRect
  return rect ? { width: Math.max(0, Math.round(rect.w)), height: Math.max(0, Math.round(rect.h)) } : { width: 0, height: 0 }
}
const getSelectionMask = () => {
  const selection = editor.selection
  if (!selection?.mask?.length) return null
  return {
    mask: new Uint8Array(selection.mask),
    width: selection.width,
    height: selection.height
  }
}
const deleteSelection = () => editor.deleteSelectionPixels()
const fillSelection = () => editor.fillSelection(props.brushColor)
const clearSelection = () => editor.clearSelection()
const invertSelection = () => editor.invertSelection()
const copySelection = () => editor.copySelected()
const pasteSelection = () => editor.pasteOrClipboardImage()
const cancelFloating = () => editor.cancelFloating()
const confirmFloating = () => editor.confirmFloating()

defineExpose({
  undo,
  redo,
  reset,
  replaceSource,
  fitView,
  focusSelected,
  focusWorldRect,
  exportDataUrl,
  getDataUrl,
  getContentRect,
  getContentSize,
  getSelectionMask,
  deleteSelection,
  fillSelection,
  clearSelection,
  invertSelection,
  copySelection,
  pasteSelection,
  cancelFloating,
  confirmFloating,
  get hoverColor() { return editor.hoverColor },
  get selectionCount() { return editor.selectionCount }
})
</script>

<style scoped>
.stage-lite{
  position:relative;flex:1;min-width:0;min-height:0;
  overflow:hidden;
  border-radius:8px;
  border:1px solid #d9d3c6;
  background-color:#f7f5ef;
  background-image:
    linear-gradient(45deg,#e9e5dc 25%,transparent 25%),
    linear-gradient(-45deg,#e9e5dc 25%,transparent 25%),
    linear-gradient(45deg,transparent 75%,#e9e5dc 75%),
    linear-gradient(-45deg,transparent 75%,#e9e5dc 75%);
  background-size:18px 18px;
  background-position:0 0,0 9px,9px -9px,-9px 0;
  touch-action:none;
  user-select:none;
}
.stage-lite.is-picker{cursor:none}
.stage-lite.is-picker .lite-stage{cursor:none}
.lite-stage{position:absolute;inset:0;display:block;width:100%;height:100%;image-rendering:pixelated;cursor:crosshair}
.brush-ring{
  position:absolute;z-index:4;
  transform:translate(-50%,-50%);
  border:2px solid rgba(255,255,255,.95);
  box-shadow:0 0 0 1px rgba(10,12,14,.88),0 0 0 4px rgba(201,247,90,.24);
  pointer-events:none;
}
.brush-ring.is-erase{border-style:dashed;border-color:#ff8b6a;box-shadow:0 0 0 1px rgba(60,14,6,.9),0 0 0 4px rgba(255,96,64,.2)}
.brush-ring.is-wand{border-width:1px;border-style:dashed;border-color:#5aa9ff;border-radius:50%;box-shadow:0 0 0 1px rgba(8,26,52,.85),0 0 0 4px rgba(90,169,255,.22)}
.brush-ring.is-select{border-width:1px;border-style:dashed;border-color:#5aa9ff;border-radius:2px;box-shadow:0 0 0 1px rgba(8,26,52,.85),0 0 0 4px rgba(90,169,255,.22)}
.brush-ring.is-picker{width:26px;height:26px;transform:translate(-8px,-8px);border:0;background:none;box-shadow:none;color:#409cff;filter:drop-shadow(0 1px 2px rgba(8,26,52,.55))}
.brush-ring.is-picker svg{width:24px;height:24px;display:block;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.lite-hud{
  position:absolute;right:10px;bottom:10px;z-index:6;
  display:flex;align-items:center;gap:4px;
  height:24px;padding:0 4px 0 8px;
  border-radius:5px;border:1px solid #ddd7cb;
  background:rgba(255,254,250,.94);
  color:#7d776b;font-size:9px;
  box-shadow:0 6px 18px rgba(50,45,34,.08);
}
.lite-hud b{font-family:var(--font-mono);font-size:9px;font-weight:600;color:#3f423c}
.lite-hud i{width:1px;height:12px;background:#e1dbcf}
.lite-hud button{height:18px;padding:0 6px;border-radius:3px;font-size:9px;color:#6d716d}
.lite-hud button:hover{background:#f0ece2;color:var(--primary,#15171a)}
</style>
