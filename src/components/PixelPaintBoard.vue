<template>
  <div
    ref="hostEl"
    class="paint-board"
    :class="{ 'is-panning': panning, 'is-drawing': drawing, 'is-picker': mode === 'picker' }"
    @wheel.prevent="onWheel"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @pointerleave="onPointerLeave"
    @contextmenu.prevent
  >
    <div class="board-view" :style="viewStyle">
      <canvas ref="canvasEl" class="board-canvas" :style="pixelStyle"></canvas>
      <canvas ref="overlayEl" class="board-select" :style="pixelStyle"></canvas>
    </div>

    <div v-if="cursor.visible && loaded" class="brush-cursor" :class="{ 'is-erase': mode === 'erase', 'is-wand': mode === 'select-wand', 'is-select': isMarquee, 'is-picker': mode === 'picker' }" :style="cursorStyle">
      <svg v-if="mode === 'picker'" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.71 5.63a2.38 2.38 0 0 0 0-3.36 2.38 2.38 0 0 0-3.36 0l-2.59 2.59-1.41-1.42-2.12 2.12 1.41 1.42-7.35 7.34V18H8.7l7.34-7.35 1.42 1.41 2.12-2.12-1.41-1.41 2.54-2.9Z"/></svg>
    </div>

    <div class="board-hud" @pointerdown.stop>
      <span class="hud-size">{{ size.width }} × {{ size.height }}</span>
      <span class="hud-sep"></span>
      <button type="button" title="缩小（滚轮）" @click="zoomBy(1 / 1.2)">−</button>
      <b>{{ Math.round(view.scale * 100) }}%</b>
      <button type="button" title="放大（滚轮）" @click="zoomBy(1.2)">+</button>
      <button type="button" class="hud-fit" title="适应窗口" @click="fitView">适应</button>
    </div>

    <div class="board-hint">Q 图形 · W 魔棒 · E 擦除 · 右键 / 空格 平移 · 滚轮缩放 · Ctrl / Alt + 滚轮调画笔 · <b>R</b> 复位</div>

    <div v-if="selectionCount" class="board-selbar" @pointerdown.stop>
      <span class="selbar-count">{{ selectionCount }} px 选区</span>
      <button type="button" title="用画笔颜色填充选区（Alt + Backspace）" @click="fillSelection">填充</button>
      <button type="button" title="删除选区内的像素（Delete）" @click="deleteSelection">删除</button>
      <button type="button" title="取消选区（Ctrl + D）" @click="clearSelection">取消</button>
    </div>

    <div v-if="!loaded" class="board-busy">
      <span class="spinner"></span>
      <span>载入像素图…</span>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { clamp, decodeDataUrl } from '../hooks/useImageUtils'
import { buildSelection, clearMaskedPixels, combineSelection, createSelection, fillMaskedPixels, hexToRgb, rectMask, rgbToHex, wandMask } from '../hooks/pixelSelection'

const props = defineProps({
  src: { type: String, required: true },
  brushSize: { type: Number, default: 1 },
  brushColor: { type: String, default: '#ffffff' },
  mode: { type: String, default: 'paint' },
  wandTolerance: { type: Number, default: 32 }
})

const emit = defineEmits(['update:brushSize', 'change', 'history', 'pick-color'])

const hostEl = ref(null)
const canvasEl = ref(null)
const overlayEl = ref(null)
const loaded = ref(false)
const panning = ref(false)
const drawing = ref(false)
const selectionCount = ref(0)
const spaceDown = ref(false)
const view = reactive({ x: 0, y: 0, scale: 1 })
const size = reactive({ width: 1, height: 1 })
const cursor = reactive({ x: 0, y: 0, visible: false })
const hoverColor = ref(null)

let ctx = null
let initialData = null
let undoStack = []
let redoStack = []
let strokeSnapshot = null
let strokeLast = null
let strokeChanged = false
let panStart = null
let loadToken = 0
let viewTouched = false
let resizeObserver = null
let fitTimer = 0
let selection = createSelection()
let dragSelect = null
let wandSelect = null
let sourceCanvas = null

const viewStyle = computed(() => ({
  transform: `translate3d(${view.x}px, ${view.y}px, 0)`
}))

const pixelStyle = computed(() => ({
  width: `${Math.max(1, size.width * view.scale)}px`,
  height: `${Math.max(1, size.height * view.scale)}px`
}))

const cursorStyle = computed(() => {
  const side = isMarquee.value ? 16 : props.mode === 'select-wand' ? 20 : Math.max(5, Number(props.brushSize || 1) * view.scale)
  return {
    left: `${cursor.x}px`,
    top: `${cursor.y}px`,
    width: `${side}px`,
    height: `${side}px`
  }
})

const isMarquee = computed(() => props.mode === 'select-rect')
const isSelectMode = computed(() => isMarquee.value || props.mode === 'select-wand')

const emitHistory = () => {
  emit('history', { canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 })
}

const currentPixels = () => ctx.getImageData(0, 0, size.width, size.height)

const renderBoard = () => {
  const canvas = canvasEl.value
  if (!canvas || !sourceCanvas || !loaded.value) return
  const ratio = Math.max(1, window.devicePixelRatio || 1)
  const cssWidth = Math.max(1, size.width * view.scale)
  const cssHeight = Math.max(1, size.height * view.scale)
  const deviceWidth = Math.max(1, Math.round(cssWidth * ratio))
  const deviceHeight = Math.max(1, Math.round(cssHeight * ratio))
  if (canvas.width !== deviceWidth || canvas.height !== deviceHeight) {
    canvas.width = deviceWidth
    canvas.height = deviceHeight
  }
  const target = canvas.getContext('2d')
  target.setTransform(1, 0, 0, 1, 0, 0)
  target.clearRect(0, 0, deviceWidth, deviceHeight)
  target.imageSmoothingEnabled = false
  target.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, 0, 0)
  target.drawImage(sourceCanvas, 0, 0)
}

const contentBounds = () => {
  if (!ctx || !size.width || !size.height) return null
  const data = ctx.getImageData(0, 0, size.width, size.height).data
  let minX = size.width
  let minY = size.height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < size.height; y += 1) {
    for (let x = 0; x < size.width; x += 1) {
      if (data[(y * size.width + x) * 4 + 3] < 9) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) return null
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

const fitView = () => {
  const host = hostEl.value
  if (!host || !size.width || !size.height) return
  const bounds = contentBounds()
  const boxWidth = bounds?.w || size.width
  const boxHeight = bounds?.h || size.height
  const viewWidth = Math.max(1, host.clientWidth)
  const viewHeight = Math.max(1, host.clientHeight)
  const width = Math.max(1, viewWidth - 48)
  const height = Math.max(1, viewHeight - 48)
  const next = clamp(Math.min(width / boxWidth, height / boxHeight), .25, 50)
  const centerX = bounds ? bounds.x + bounds.w / 2 : size.width / 2
  const centerY = bounds ? bounds.y + bounds.h / 2 : size.height / 2
  view.scale = next
  view.x = viewWidth / 2 - centerX * next
  view.y = viewHeight / 2 - centerY * next
  viewTouched = false
}

const loadSource = async () => {
  const token = ++loadToken
  if (!props.src || !canvasEl.value) return
  loaded.value = false
  try {
    const image = await decodeDataUrl(props.src)
    if (token !== loadToken) return
    const width = Math.max(1, image.width || image.naturalWidth || 1)
    const height = Math.max(1, image.height || image.naturalHeight || 1)
    sourceCanvas = document.createElement('canvas')
    sourceCanvas.width = width
    sourceCanvas.height = height
    ctx = sourceCanvas.getContext('2d', { willReadFrequently: true })
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(image, 0, 0)
    size.width = width
    size.height = height
    const overlay = overlayEl.value
    if (overlay) {
      overlay.width = width
      overlay.height = height
    }
    selection = createSelection()
    syncSelection()
    initialData = currentPixels()
    undoStack = []
    redoStack = []
    strokeSnapshot = null
    loaded.value = true
    emitHistory()
    await nextTick()
    fitView()
    renderBoard()
    drawSelectionOverlay()
    requestAnimationFrame(() => { if (!viewTouched) fitView() })
    clearTimeout(fitTimer)
    fitTimer = setTimeout(() => { if (!viewTouched) fitView() }, 280)
  } catch {
    loaded.value = false
  }
}

const toPixel = event => {
  const rect = canvasEl.value.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left) / view.scale,
    y: (event.clientY - rect.top) / view.scale
  }
}

const stamp = (x, y) => {
  if (!ctx) return
  const side = Math.max(1, Math.round(Number(props.brushSize) || 1))
  const left = Math.round(x) - Math.floor(side / 2)
  const top = Math.round(y) - Math.floor(side / 2)
  if (props.mode === 'erase') {
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillStyle = '#000'
    ctx.fillRect(left, top, side, side)
    ctx.restore()
    renderBoard()
    return
  }
  ctx.fillStyle = props.brushColor
  ctx.fillRect(left, top, side, side)
  renderBoard()
}

const stampLine = (from, to) => {
  const distance = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))
  const steps = Math.max(1, Math.ceil(distance))
  for (let index = 1; index <= steps; index += 1) {
    stamp(from.x + ((to.x - from.x) * index) / steps, from.y + ((to.y - from.y) * index) / steps)
  }
}

const syncSelection = () => {
  selectionCount.value = selection.count
}

const drawSelectionOverlay = () => {
  const overlay = overlayEl.value
  if (!overlay || !overlay.width) return
  const target = overlay.getContext('2d')
  const ratio = Math.max(1, window.devicePixelRatio || 1)
  overlay.width = Math.max(1, Math.round(size.width * view.scale * ratio))
  overlay.height = Math.max(1, Math.round(size.height * view.scale * ratio))
  target.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, 0, 0)
  target.clearRect(0, 0, overlay.width, overlay.height)
  const scale = Math.max(0.01, view.scale)
  const strokeSegments = segments => {
    if (!segments.length) return
    const path = new Path2D()
    for (let index = 0; index < segments.length; index += 4) {
      path.moveTo(segments[index], segments[index + 1])
      path.lineTo(segments[index + 2], segments[index + 3])
    }
    target.save()
    target.lineWidth = 2 / scale
    target.strokeStyle = 'rgba(0,0,0,.9)'
    target.stroke(path)
    target.setLineDash([4 / scale, 4 / scale])
    target.strokeStyle = 'rgba(255,255,255,.98)'
    target.stroke(path)
    target.restore()
  }
  if (selection.count) {
    target.save()
    target.fillStyle = 'rgba(93,171,255,.3)'
    for (let y = 0; y < selection.height; y += 1) {
      let start = -1
      for (let x = 0; x <= selection.width; x += 1) {
        const active = x < selection.width && selection.mask[y * selection.width + x]
        if (active && start < 0) start = x
        else if (!active && start >= 0) {
          target.fillRect(start, y, x - start, 1)
          start = -1
        }
      }
    }
    target.restore()
    strokeSegments(selection.segments)
  }
  const isDrawingTool = props.mode === 'paint' || props.mode === 'erase'
  if (isDrawingTool && cursor.visible) {
    const side = Math.max(1, Math.round(Number(props.brushSize) || 1))
    const left = Math.round(cursor.x / view.scale) - Math.floor(side / 2)
    const top = Math.round(cursor.y / view.scale) - Math.floor(side / 2)
    target.save()
    target.globalAlpha = .26
    target.fillStyle = props.mode === 'erase' ? 'rgba(255,96,64,.65)' : 'rgba(143,195,39,.65)'
    target.fillRect(left, top, side, side)
    target.restore()
    target.save()
    target.lineWidth = 1 / scale
    target.strokeStyle = props.mode === 'erase' ? 'rgba(214,58,30,.95)' : 'rgba(97,136,20,.95)'
    target.strokeRect(left + .5 / scale, top + .5 / scale, side, side)
    target.restore()
  }
  if (dragSelect) {
    const left = Math.min(dragSelect.from.x, dragSelect.to.x)
    const top = Math.min(dragSelect.from.y, dragSelect.to.y)
    const width = Math.abs(dragSelect.to.x - dragSelect.from.x) + 1
    const height = Math.abs(dragSelect.to.y - dragSelect.from.y) + 1
    target.save()
    target.lineWidth = 1 / scale
    target.setLineDash([4 / scale, 3 / scale])
    target.strokeStyle = 'rgba(64,156,255,.98)'
    target.fillStyle = 'rgba(93,171,255,.18)'
    target.fillRect(left, top, width, height)
    target.strokeRect(left, top, width, height)
    target.restore()
  }
}

const selectionOp = event => (event.shiftKey ? 'add' : (event.ctrlKey || event.metaKey) ? 'subtract' : 'replace')

const applySelectionMask = (mask, op) => {
  if (!mask) return
  selection = combineSelection(selection, mask, op, size.width, size.height)
  syncSelection()
  drawSelectionOverlay()
}

const clearSelection = () => {
  if (!selection.count) return false
  selection = createSelection()
  syncSelection()
  drawSelectionOverlay()
  return true
}
const invertSelection = () => {
  if (!ctx) return false
  const bounds = contentBounds()
  if (!bounds) {
    selection = createSelection()
    syncSelection()
    drawSelectionOverlay()
    return true
  }
  const current = selection
  const sameSize = current?.mask && current.width === size.width && current.height === size.height
  const mask = new Uint8Array(size.width * size.height)
  const left = Math.max(0, bounds.x)
  const top = Math.max(0, bounds.y)
  const right = Math.min(size.width, bounds.x + bounds.w)
  const bottom = Math.min(size.height, bounds.y + bounds.h)
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const index = y * size.width + x
      mask[index] = sameSize && current.mask[index] ? 0 : 1
    }
  }
  selection = buildSelection(mask, size.width, size.height)
  syncSelection()
  drawSelectionOverlay()
  return true
}

const commitPixels = before => {
  undoStack.push(before)
  if (undoStack.length > 40) undoStack.shift()
  redoStack = []
  emitHistory()
  emit('change', sourceCanvas.toDataURL('image/png'))
  renderBoard()
  drawSelectionOverlay()
}

const deleteSelection = () => {
  if (!selection.count || !ctx) return false
  const before = currentPixels()
  clearMaskedPixels(ctx, selection.mask, size.width, size.height)
  commitPixels(before)
  return true
}

const fillSelection = () => {
  if (!selection.count || !ctx) return false
  const before = currentPixels()
  fillMaskedPixels(ctx, selection.mask, size.width, size.height, hexToRgb(props.brushColor))
  commitPixels(before)
  return true
}

const updateCursor = event => {
  const host = hostEl.value
  if (!host) return
  const rect = host.getBoundingClientRect()
  cursor.x = event.clientX - rect.left
  cursor.y = event.clientY - rect.top
  cursor.visible = true
  const point = toPixel(event)
  const x = Math.floor(point.x)
  const y = Math.floor(point.y)
  if (x < 0 || y < 0 || x >= size.width || y >= size.height || !ctx) {
    hoverColor.value = null
    drawSelectionOverlay()
    return
  }
  const pixel = ctx.getImageData(x, y, 1, 1).data
  hoverColor.value = pixel[3] > 0 ? rgbToHex(pixel[0], pixel[1], pixel[2]) : null
  requestAnimationFrame(drawSelectionOverlay)
  drawSelectionOverlay()
  drawSelectionOverlay()
}

const onPointerDown = event => {
  if (!loaded.value || !ctx) return
  if (event.target?.closest?.('.board-hud, .board-hint')) return
  updateCursor(event)
  const wantsPan = event.button === 2 || event.button === 1 || (event.button === 0 && spaceDown.value)
  if (wantsPan) {
    event.preventDefault()
    viewTouched = true
    panning.value = true
    panStart = {
      clientX: event.clientX,
      clientY: event.clientY,
      x: view.x,
      y: view.y
    }
    hostEl.value?.setPointerCapture?.(event.pointerId)
    return
  }
  if (event.button !== 0) return
  const point = toPixel(event)
  if (props.mode === 'picker') {
    const x = Math.floor(point.x)
    const y = Math.floor(point.y)
    if (x < 0 || y < 0 || x >= size.width || y >= size.height) return
    const pixel = ctx.getImageData(x, y, 1, 1).data
    if (pixel[3] > 0) emit('pick-color', rgbToHex(pixel[0], pixel[1], pixel[2]))
    return
  }
  if (isSelectMode.value) {
    const op = selectionOp(event)
    const x = Math.floor(point.x)
    const y = Math.floor(point.y)
    const inside = x >= 0 && y >= 0 && x < size.width && y < size.height
    if (props.mode === 'select-wand') {
      if (!inside) {
        if (op === 'replace') clearSelection()
        return
      }
      const image = ctx.getImageData(0, 0, size.width, size.height)
      const mask = wandMask(image, size.width, size.height, x, y, props.wandTolerance)
      if (!mask) {
        if (op === 'replace') clearSelection()
        return
      }
      applySelectionMask(mask, op)
      wandSelect = { op, last: { x, y }, time: performance.now() }
      hostEl.value?.setPointerCapture?.(event.pointerId)
      return
    }
    dragSelect = {
      from: { x: clamp(x, 0, size.width - 1), y: clamp(y, 0, size.height - 1) },
      to: { x: clamp(x, 0, size.width - 1), y: clamp(y, 0, size.height - 1) },
      op
    }
    hostEl.value?.setPointerCapture?.(event.pointerId)
    drawSelectionOverlay()
    return
  }
  strokeSnapshot = currentPixels()
  strokeChanged = false
  strokeLast = point
  drawing.value = true
  stamp(point.x, point.y)
  strokeChanged = true
  hostEl.value?.setPointerCapture?.(event.pointerId)
}

const onPointerMove = event => {
  updateCursor(event)
  if (panning.value && panStart) {
    view.x = panStart.x + (event.clientX - panStart.clientX)
    view.y = panStart.y + (event.clientY - panStart.clientY)
    return
  }
  if (wandSelect) {
    const point = toPixel(event)
    const x = Math.floor(point.x)
    const y = Math.floor(point.y)
    if (x < 0 || y < 0 || x >= size.width || y >= size.height) return
    if (x === wandSelect.last.x && y === wandSelect.last.y) return
    const now = performance.now()
    if (now - wandSelect.time < 45) return
    wandSelect.last = { x, y }
    wandSelect.time = now
    const image = ctx.getImageData(0, 0, size.width, size.height)
    const mask = wandMask(image, size.width, size.height, x, y, props.wandTolerance)
    if (mask) applySelectionMask(mask, wandSelect.op)
    return
  }
  if (dragSelect) {
    const point = toPixel(event)
    dragSelect.to = {
      x: clamp(Math.floor(point.x), 0, size.width - 1),
      y: clamp(Math.floor(point.y), 0, size.height - 1)
    }
    drawSelectionOverlay()
    return
  }
  if (!drawing.value || !strokeLast) return
  const point = toPixel(event)
  stampLine(strokeLast, point)
  strokeLast = point
  strokeChanged = true
}

const onPointerUp = () => {
  if (wandSelect) {
    wandSelect = null
    return
  }
  if (dragSelect) {
    const mask = rectMask(size.width, size.height, dragSelect.from, dragSelect.to)
    const op = dragSelect.op
    dragSelect = null
    applySelectionMask(mask, op)
    return
  }
  if (drawing.value) {
    drawing.value = false
    strokeLast = null
    if (strokeSnapshot && strokeChanged) {
      undoStack.push(strokeSnapshot)
      if (undoStack.length > 40) undoStack.shift()
      redoStack = []
      strokeSnapshot = null
      emitHistory()
      emit('change', sourceCanvas.toDataURL('image/png'))
    }
  }
  panning.value = false
  panStart = null
}

const onPointerLeave = () => {
  cursor.visible = false
  hoverColor.value = null
  drawSelectionOverlay()
}

const zoomAt = (event, factor) => {
  const host = hostEl.value
  if (!host) return
  const rect = host.getBoundingClientRect()
  const px = event.clientX - rect.left
  const py = event.clientY - rect.top
  const worldX = (px - view.x) / view.scale
  const worldY = (py - view.y) / view.scale
  const next = clamp(view.scale * factor, .25, 50)
  view.x = px - worldX * next
  view.y = py - worldY * next
  view.scale = next
  viewTouched = true
}

const zoomBy = factor => {
  view.scale = clamp(view.scale * factor, .25, 50)
  viewTouched = true
}

const onWheel = event => {
  if (!loaded.value) return
  if (event.ctrlKey || event.metaKey || event.altKey) {
    const step = event.deltaY < 0 ? 1 : -1
    emit('update:brushSize', clamp(Math.round(Number(props.brushSize) || 1) + step, 1, 64))
    return
  }
  zoomAt(event, event.deltaY < 0 ? 1.12 : 1 / 1.12)
}

const undo = () => {
  if (!undoStack.length || !ctx) return
  redoStack.push(currentPixels())
  ctx.putImageData(undoStack.pop(), 0, 0)
  renderBoard()
  emitHistory()
  emit('change', sourceCanvas.toDataURL('image/png'))
}

const redo = () => {
  if (!redoStack.length || !ctx) return
  undoStack.push(currentPixels())
  ctx.putImageData(redoStack.pop(), 0, 0)
  renderBoard()
  emitHistory()
  emit('change', sourceCanvas.toDataURL('image/png'))
}

const reset = () => {
  if (!initialData || !ctx) return
  undoStack.push(currentPixels())
  if (undoStack.length > 40) undoStack.shift()
  redoStack = []
  ctx.putImageData(initialData, 0, 0)
  renderBoard()
  emitHistory()
  emit('change', sourceCanvas.toDataURL('image/png'))
}

const exportDataUrl = () => sourceCanvas?.toDataURL('image/png') || ''


const onKeyDown = event => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')) return
  if (event.altKey && event.key === 'Backspace') {
    event.preventDefault()
    fillSelection()
    return
  }
  if ((event.key === 'Delete' || event.key === 'Backspace') && selectionCount.value) {
    event.preventDefault()
    deleteSelection()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'i') {
    event.preventDefault()
    invertSelection()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd' && selectionCount.value) {
    event.preventDefault()
    clearSelection()
    return
  }
  if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'r') {
    event.preventDefault()
    fitView()
    return
  }
  if (event.code === 'Space') {
    spaceDown.value = true
    event.preventDefault()
  }
}
const onKeyUp = event => {
  if (event.code === 'Space') spaceDown.value = false
}
const onBlur = () => { spaceDown.value = false }

watch(() => props.src, loadSource)
watch(() => view.scale, () => {
  renderBoard()
  drawSelectionOverlay()
})

onMounted(() => {
  loadSource()
  resizeObserver = new ResizeObserver(() => {
    if (loaded.value && !viewTouched) fitView()
  })
  resizeObserver.observe(hostEl.value)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  clearTimeout(fitTimer)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', onBlur)
})

defineExpose({ undo, redo, reset, fitView, exportDataUrl, deleteSelection, fillSelection, clearSelection, invertSelection, hoverColor })
</script>

<style scoped>
.paint-board{
  position:relative;
  width:100%;height:100%;min-height:0;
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
  cursor:crosshair;
  touch-action:none;
  user-select:none;
}
.paint-board.is-picker{cursor:none}
.paint-board.is-panning{cursor:grabbing}
.board-view{
  position:absolute;left:0;top:0;
  transform-origin:0 0;
  will-change:transform;
}
.board-canvas{
  display:block;
  max-width:none;max-height:none;
  box-shadow:0 8px 30px rgba(45,40,30,.11);
  pointer-events:none;
}
.board-select{
  position:absolute;left:0;top:0;
  pointer-events:none;
}
.brush-cursor{
  position:absolute;z-index:6;
  transform:translate(-50%,-50%);
  border:2px solid rgba(255,255,255,.95);
  box-shadow:0 0 0 1px rgba(15,18,12,.92),0 0 0 4px rgba(201,247,90,.24);
  pointer-events:none;
}
.brush-cursor.is-erase{
  border-style:dashed;
  border-color:#ff8b6a;
  box-shadow:0 0 0 1px rgba(60,14,6,.9),0 0 0 4px rgba(255,96,64,.2);
}
.brush-cursor.is-wand{
  border-width:1px;
  border-style:dashed;
  border-color:#5aa9ff;
  border-radius:50%;
  box-shadow:0 0 0 1px rgba(8,26,52,.85),0 0 0 4px rgba(90,169,255,.22);
}
.brush-cursor.is-select{
  border-width:1px;
  border-style:dashed;
  border-color:#5aa9ff;
  border-radius:2px;
  box-shadow:0 0 0 1px rgba(8,26,52,.85),0 0 0 4px rgba(90,169,255,.22);
}
.brush-cursor.is-picker{
  width:26px!important;
  height:26px!important;
  transform:translate(-8px,-8px);
  border:0;
  background:none;
  box-shadow:none;
  color:#409cff;
  filter:drop-shadow(0 1px 2px rgba(8,26,52,.55));
}
.brush-cursor.is-picker svg{width:24px;height:24px;display:block;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.board-hud{
  position:absolute;right:10px;bottom:10px;z-index:7;
  display:flex;align-items:center;gap:3px;
  height:26px;padding:0 4px 0 8px;
  border-radius:5px;
  border:1px solid #ddd7cb;
  background:rgba(255,254,250,.94);
  color:#7d776b;
  font-size:9px;
  box-shadow:0 6px 18px rgba(50,45,34,.08);
  backdrop-filter:blur(10px);
}
.hud-size{font-family:var(--font-mono);font-size:8px;color:#8d877a}
.hud-sep{width:1px;height:12px;background:#e1dbcf;margin:0 2px}
.board-hud button{
  width:20px;height:20px;border-radius:3px;
  display:grid;place-items:center;
  color:#716b5f;font-size:12px;
}
.board-hud button:hover{background:#f0ece2;color:var(--primary,#15171a)}
.board-hud b{min-width:38px;text-align:center;font-family:var(--font-mono);font-size:9px;font-weight:500;color:#3f423c}
.hud-fit{width:auto!important;padding:0 6px;font-size:9px!important}
.board-hint{
  position:absolute;left:10px;bottom:10px;z-index:7;
  padding:4px 7px;border-radius:4px;
  background:rgba(255,254,250,.9);
  border:1px solid #e1dbcf;
  color:#989184;font-size:8px;
  pointer-events:none;
}
.board-hint b{font-family:var(--font-mono);font-weight:600;color:#5d5a50}
.board-selbar{
  position:absolute;left:50%;bottom:10px;transform:translateX(-50%);z-index:7;
  display:flex;align-items:center;gap:4px;
  height:26px;padding:0 4px 0 9px;
  border-radius:5px;
  border:1px solid #c6dcf4;
  background:rgba(252,254,255,.96);
  color:#33618f;
  font-size:9px;
  box-shadow:0 6px 18px rgba(30,48,68,.1);
}
.selbar-count{font-family:var(--font-mono);font-size:8px;margin-right:2px;white-space:nowrap}
.board-selbar button{
  height:20px;padding:0 6px;border-radius:3px;
  border:1px solid #c6dcf4;background:#fff;
  font-size:9px;color:#33618f;
}
.board-selbar button:hover{background:#e4f0ff;color:#1e4d85}
.board-busy{
  position:absolute;inset:0;z-index:8;
  display:flex;align-items:center;justify-content:center;gap:8px;
  background:rgba(255,254,250,.62);
  color:#6f736f;font-size:10px;
  backdrop-filter:blur(2px);
}
.spinner{width:14px;height:14px;border-radius:50%;border:2px solid #ddd8cd;border-top-color:var(--primary,#15171a);animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
</style>
