<template>
  <div ref="listRef" class="sortable-list" :class="{ 'is-sorting': dragIndex !== -1 }">
    <div
      v-for="(item, index) in items"
      :key="keyOf(item)"
      class="sortable-item"
      :class="{ 'is-active': dragIndex === index, 'is-shifted': shiftFor(index) !== 0 }"
      :style="itemStyle(index)"
      @pointerdown="onPointerDown($event, index)"
    >
      <slot :item="item" :index="index" :dragging="dragIndex === index"></slot>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, ref } from 'vue'

const props = defineProps({
  items: { type: Array, required: true },
  itemKey: { type: [String, Function], default: 'id' },
  handle: { type: String, default: '.drag-handle' },
  disabled: Boolean
})

const emit = defineEmits(['reorder'])
const listRef = ref(null)
const dragIndex = ref(-1)
const targetIndex = ref(-1)
const dragY = ref(0)
const rects = ref([])
let startY = 0
let dragging = false

const keyOf = item => typeof props.itemKey === 'function' ? props.itemKey(item) : item?.[props.itemKey]

const shiftFor = index => {
  if (dragIndex.value < 0 || targetIndex.value < 0 || index === dragIndex.value) return 0
  const active = rects.value[dragIndex.value]
  if (!active) return 0
  const next = rects.value[dragIndex.value + 1]
  const gap = next ? Math.max(0, next.top - active.bottom) : 3
  const amount = active.height + gap
  if (dragIndex.value < targetIndex.value && index > dragIndex.value && index <= targetIndex.value) return -amount
  if (dragIndex.value > targetIndex.value && index >= targetIndex.value && index < dragIndex.value) return amount
  return 0
}

const itemStyle = index => {
  if (dragIndex.value === index) {
    return {
      transform: `translate3d(0, ${dragY.value}px, 0)`,
      transition: 'none',
      zIndex: 20
    }
  }
  const shift = shiftFor(index)
  return {
    transform: shift ? `translate3d(0, ${shift}px, 0)` : 'translate3d(0, 0, 0)',
    transition: 'transform 190ms cubic-bezier(.2,.8,.2,1)',
    zIndex: shift ? 2 : 1
  }
}

const onPointerMove = event => {
  if (!dragging) return
  dragY.value = event.clientY - startY
  const active = rects.value[dragIndex.value]
  if (!active) return
  const center = active.top + active.height / 2 + dragY.value
  let target = dragIndex.value
  if (dragY.value > 0) {
    for (let index = dragIndex.value + 1; index < rects.value.length; index += 1) {
      const rect = rects.value[index]
      if (center > rect.top + rect.height / 2) target = index
    }
  } else if (dragY.value < 0) {
    for (let index = dragIndex.value - 1; index >= 0; index -= 1) {
      const rect = rects.value[index]
      if (center < rect.top + rect.height / 2) target = index
    }
  }
  targetIndex.value = target
}

const suppressNextClick = () => {
  const suppress = event => {
    event.stopPropagation()
    event.preventDefault()
  }
  document.addEventListener('click', suppress, true)
  setTimeout(() => document.removeEventListener('click', suppress, true), 0)
}

const cleanup = () => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
  document.body.classList.remove('is-sort-dragging')
}

const onPointerUp = () => {
  if (!dragging) return
  dragging = false
  const from = dragIndex.value
  const to = targetIndex.value
  if (from >= 0 && to >= 0 && from !== to) {
    emit('reorder', {
      from,
      to,
      fromItem: props.items[from],
      toItem: props.items[to]
    })
    suppressNextClick()
  }
  dragIndex.value = -1
  targetIndex.value = -1
  dragY.value = 0
  rects.value = []
  cleanup()
}

const onPointerDown = (event, index) => {
  if (props.disabled || dragging || event.button !== 0) return
  const target = event.target instanceof Element ? event.target : null
  if (!target || !target.closest(props.handle)) return
  if (target.closest('button,input,select,textarea')) return
  const list = listRef.value
  if (!list) return
  dragging = true
  dragIndex.value = index
  targetIndex.value = index
  dragY.value = 0
  startY = event.clientY
  rects.value = [...list.children].map(element => {
    const rect = element.getBoundingClientRect()
    return { top: rect.top, bottom: rect.bottom, height: rect.height }
  })
  document.body.classList.add('is-sort-dragging')
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
  event.preventDefault()
}

onBeforeUnmount(cleanup)
</script>

<style scoped>
.sortable-list{display:flex;flex-direction:column;gap:3px}
.sortable-item{position:relative;will-change:transform;transform-origin:center top;touch-action:pan-y}
.sortable-list.is-sorting .sortable-item{transition:transform 190ms cubic-bezier(.2,.8,.2,1)}
.sortable-list.is-sorting .sortable-item.is-active{transition:none}
.sortable-item :deep(.drag-handle){touch-action:none}
</style>
