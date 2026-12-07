<template>
  <canvas ref="canvasRef" class="island-overlay"></canvas>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { decodeDataUrl } from '../hooks/useImageUtils'

const props = defineProps({
  src: { type: String, required: true },
  seed: { type: Number, default: 0 },
  opacity: { type: Number, default: 1 },
  connectivity: { type: Number, default: 8 },
  minArea: { type: Number, default: 0 },
  visible: { type: Boolean, default: true }
})

const canvasRef = ref(null)
let sourceImage = null
let disposed = false

const tints = [
  [255, 118, 92],
  [95, 172, 255],
  [188, 255, 92],
  [255, 198, 74],
  [197, 130, 255],
  [82, 226, 190]
]

const render = () => {
  const canvas = canvasRef.value
  if (!canvas || !sourceImage) return
  console.log('[island-overlay] render', { size: [sourceImage.width, sourceImage.height], seed: props.seed, opacity: props.opacity, visible: props.visible })
  canvas.width = sourceImage.width
  canvas.height = sourceImage.height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.clearRect(0, 0, canvas.width, canvas.height)
  if (!props.visible) return
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  const data = image.data
  const width = canvas.width
  const height = canvas.height
  const total = width * height
  const seen = new Uint8Array(total)
  const components = []
  const steps = props.connectivity === 4
    ? [[-1, 0], [1, 0], [0, -1], [0, 1]]
    : [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]
  for (let start = 0; start < total; start += 1) {
    if (data[start * 4 + 3] < 16 || seen[start]) continue
    const queue = [start]
    seen[start] = 1
    const pixels = []
    for (let head = 0; head < queue.length; head += 1) {
      const pixel = queue[head]
      pixels.push(pixel)
      const x = pixel % width
      const y = Math.floor(pixel / width)
      for (const [dx, dy] of steps) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const next = ny * width + nx
        if (data[next * 4 + 3] >= 16 && !seen[next]) {
          seen[next] = 1
          queue.push(next)
        }
      }
    }
    components.push(pixels)
  }
  let random = Math.max(1, Math.floor(Number(props.seed) || 1)) * 9301 + 49297
  const randomIndex = () => {
    random = random * 16807 % 2147483647
    return Math.floor(random / 2147483647 * components.length)
  }
  const colors = components.map((_, index) => index)
  for (let index = colors.length - 1; index > 0; index -= 1) {
    const swap = randomIndex()
    const temp = colors[index]
    colors[index] = colors[swap]
    colors[swap] = temp
  }
  const minArea = Number(props.minArea) || 0
  components.forEach((pixels, index) => {
    if (pixels.length < minArea) return
    const tint = tints[colors[index] % tints.length]
    const mix = props.opacity
    for (const pixel of pixels) {
      const offset = pixel * 4
      data[offset] = Math.round(data[offset] * (1 - mix) + tint[0] * mix)
      data[offset + 1] = Math.round(data[offset + 1] * (1 - mix) + tint[1] * mix)
      data[offset + 2] = Math.round(data[offset + 2] * (1 - mix) + tint[2] * mix)
    }
  })
  context.putImageData(image, 0, 0)
}

const loadSource = async () => {
  if (!props.src) {
    sourceImage = null
    render()
    return
  }
  try {
    const image = await decodeDataUrl(props.src)
    const canvas = document.createElement('canvas')
    canvas.width = image.width || image.naturalWidth || 1
    canvas.height = image.height || image.naturalHeight || 1
    canvas.getContext('2d').drawImage(image, 0, 0)
    sourceImage = canvas
    if (disposed) return
    render()
  } catch {
    sourceImage = null
  }
}

watch(() => props.src, loadSource)
watch(() => [props.seed, props.opacity, props.visible, props.connectivity, props.minArea], render)

onMounted(loadSource)
onBeforeUnmount(() => { disposed = true })
</script>
