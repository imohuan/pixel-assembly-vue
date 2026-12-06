<template>
  <main class="stage-workspace" :class="{ 'is-focus': focusMode, 'is-frame-hidden': focusMode && !editor.frameVisible, 'is-picker': editor.editing != null && editor.brush.mode === 'picker' }" @dragover.prevent @drop.prevent="handleAssetDrop">
    <div class="stage-shell">
      <canvas ref="stageRef" class="stage"></canvas>

      <div
        v-if="editor.editing != null && editor.brushCursor.visible"
        class="brush-ring"
        :class="{ 'is-erase': editor.brush.mode === 'erase', 'is-wand': editor.brush.mode === 'select-wand', 'is-select': isMarquee, 'is-picker': editor.brush.mode === 'picker' }"
        :style="brushRingStyle"
      >
        <svg v-if="editor.brush.mode === 'picker'" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.71 5.63a2.38 2.38 0 0 0 0-3.36 2.38 2.38 0 0 0-3.36 0l-2.59 2.59-1.41-1.42-2.12 2.12 1.41 1.42-7.35 7.34V18H8.7l7.34-7.35 1.42 1.41 2.12-2.12-1.41-1.41 2.54-2.9Z"/></svg>
      </div>

      <div v-if="!editor.objects.length && editor.editing == null" class="canvas-empty">
        <div class="empty-panel">
          <div class="empty-symbol"><span class="material-symbols-outlined">texture_add</span></div>
          <span class="empty-kicker">START HERE</span>
          <h2>把像素素材放到画布上</h2>
          <p>上传一张图片，或从左侧素材库拖入画布。也可以直接按 Ctrl + V 从剪贴板粘贴。</p>
          <div class="empty-actions">
            <kit-button size="md" icon="add_photo_alternate" @click="$emit('open-upload')">上传图片</kit-button>
            <kit-button size="md" variant="outlined" icon="person" @click="$emit('load-samples')">加载示例</kit-button>
          </div>
          <div class="empty-shortcuts">
            <span><kbd>Q</kbd> 编辑图层</span>
            <span><kbd>F</kbd> 聚焦选中</span>
            <span><kbd>R</kbd> 查看全部</span>
          </div>
        </div>
      </div>

      <div class="stage-hud stage-hud--left">
        <span><b>{{ editor.objects.length }}</b> 图层</span>
        <span class="hud-dot"></span>
        <span>{{ Math.round(editor.camera.scale * 100) }}%</span>
        <span class="hud-dot"></span>
        <span>吸附 {{ editor.snapMove ? `${editor.gridStep}px` : '关' }}</span>
      </div>
      <div class="stage-hud stage-hud--right">
        <template v-if="editor.editing != null">
          <span>{{ toolLabel }} · 右键平移</span>
          <span class="hud-divider"></span>
          <span><kbd>D</kbd> 吸管</span>
          <span><kbd>E</kbd> 擦除</span>
          <span><kbd>M</kbd> 矩形</span>
          <span><kbd>W</kbd> 矩形/魔棒</span>
          <span><kbd>Ctrl</kbd> / <kbd>Alt</kbd> + 滚轮调大小</span>
        </template>
        <template v-else>
          <span><kbd>Shift</kbd> 框选</span>
          <span><kbd>F</kbd> 聚焦</span>
          <span><kbd>R</kbd> 全部</span>
          <span class="hud-divider"></span>
          <span><kbd>Q</kbd> 编辑</span>
          <span><kbd>Tab</kbd> 左栏</span>
        </template>
      </div>
    </div>
  </main>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  editor: { type: Object, required: true },
  focusMode: Boolean
})

defineEmits(['exit-edit', 'focus-selected', 'toggle-edit', 'fit-all', 'open-upload', 'load-samples'])

const stageRef = ref(null)
const isMarquee = computed(() => props.editor.brush.mode === 'select-rect')
const toolLabel = computed(() => {
  const mode = props.editor.brush.mode
  if (mode === 'erase') return `擦除 · ${props.editor.brush.size} px`
  if (mode === 'select-rect') return '矩形选区 · Shift 加选 / Ctrl 减选'
  if (mode === 'select-wand') return `魔棒 · 容差 ${props.editor.brush.tolerance}`
  if (mode === 'picker') return '吸管 · 点击取色后切回绘制'
  return `绘制 · ${props.editor.brush.size} px`
})

const brushRingStyle = computed(() => {
  const mode = props.editor.brush.mode
  const side = mode === 'select-rect'
    ? 16
    : mode === 'select-wand'
      ? 22
      : Math.max(5, Number(props.editor.brush.size || 1) * Number(props.editor.camera.scale || 1))
  return {
    left: `${props.editor.brushCursor.x}px`,
    top: `${props.editor.brushCursor.y}px`,
    width: `${side}px`,
    height: `${side}px`
  }
})

const handleAssetDrop = event => {
  const id = Number(event.dataTransfer?.getData('application/hxsg-asset-id'))
  const asset = props.editor.assets.find(item => item.id === id)
  if (!asset) return
  const rect = stageRef.value?.getBoundingClientRect()
  const scale = Number(props.editor.camera.scale) || 1
  const point = rect
    ? {
        x: (event.clientX - rect.left - rect.width / 2) / scale + props.editor.camera.x,
        y: (event.clientY - rect.top - rect.height / 2) / scale + props.editor.camera.y
      }
    : null
  props.editor.addObject(asset, point)
}

onMounted(() => {
  if (stageRef.value) props.editor.bindStage(stageRef.value)
})
onBeforeUnmount(() => props.editor.unbindStage())
</script>

<style scoped>
.stage-workspace{
  flex:1;min-width:0;min-height:0;position:relative;
  padding:8px;
  background-color:#e6e2d9;
  background-image:radial-gradient(circle at 1px 1px,rgba(73,68,57,.16) 1px,transparent 0);
  background-size:18px 18px;
  overflow:hidden;
}
.stage-workspace.is-focus{padding:0;background:var(--canvas)}

.stage-shell{
  position:relative;width:100%;height:100%;overflow:hidden;
  border-radius:16px;
  border:1px solid rgba(255,255,255,.09);
  background:
    radial-gradient(900px 520px at 24% 0%,rgba(201,247,90,.07),transparent 62%),
    radial-gradient(700px 480px at 90% 100%,rgba(105,137,255,.05),transparent 60%),
    #0a0b0d;
  box-shadow:0 26px 70px rgba(29,26,20,.22);
}
.stage-workspace.is-focus .stage-shell{border:1px solid rgba(21,23,26,.32);border-radius:0;box-shadow:none}
.stage-workspace.is-focus.is-frame-hidden .stage-shell{border-color:transparent}
.stage{position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:none;image-rendering:pixelated;cursor:crosshair;z-index:0}
.brush-ring{
  position:absolute;z-index:4;
  transform:translate(-50%,-50%);
  border:2px solid rgba(255,255,255,.95);
  box-shadow:0 0 0 1px rgba(10,12,14,.88),0 0 0 4px rgba(201,247,90,.24);
  pointer-events:none;
}
.brush-ring.is-erase{
  border-style:dashed;
  border-color:#ff8b6a;
  box-shadow:0 0 0 1px rgba(60,14,6,.9),0 0 0 4px rgba(255,96,64,.2);
}
.brush-ring.is-wand{
  border-width:1px;
  border-style:dashed;
  border-color:#5aa9ff;
  border-radius:50%;
  box-shadow:0 0 0 1px rgba(8,26,52,.85),0 0 0 4px rgba(90,169,255,.22);
}
.brush-ring.is-select{
  border-width:1px;
  border-style:dashed;
  border-color:#5aa9ff;
  border-radius:2px;
  box-shadow:0 0 0 1px rgba(8,26,52,.85),0 0 0 4px rgba(90,169,255,.22);
}
.brush-ring.is-picker{
  width:26px;
  height:26px;
  transform:translate(-8px,-8px);
  border:0;
  background:none;
  box-shadow:none;
  color:#409cff;
  filter:drop-shadow(0 1px 2px rgba(8,26,52,.55));
}
.brush-ring.is-picker svg{width:24px;height:24px;display:block;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.stage-workspace.is-picker .stage{cursor:none}

/* ===== empty ===== */
.canvas-empty{position:absolute;inset:0;z-index:5;display:flex;align-items:center;justify-content:center;padding:32px;pointer-events:none}
.empty-panel{
  pointer-events:auto;
  width:min(500px,92%);
  display:flex;flex-direction:column;align-items:center;text-align:center;
  padding:36px 42px 30px;
  border-radius:22px;
  border:1px solid rgba(255,255,255,.1);
  background:linear-gradient(180deg,rgba(30,33,39,.84),rgba(16,18,22,.9));
  box-shadow:0 30px 80px rgba(0,0,0,.38),0 1px 0 rgba(255,255,255,.08) inset;
  backdrop-filter:blur(18px);
  animation:soft-pop .4s cubic-bezier(.2,.7,.3,1) both;
}
.empty-symbol{
  width:58px;height:58px;border-radius:17px;
  display:grid;place-items:center;
  margin-bottom:16px;
  color:var(--accent);
  background:rgba(201,247,90,.1);
  border:1px solid rgba(201,247,90,.24);
  box-shadow:0 0 0 6px rgba(201,247,90,.04);
}
.empty-symbol .material-symbols-outlined{font-size:28px}
.empty-kicker{font-family:var(--font-mono);font-size:8px;letter-spacing:.2em;color:#7d848d;margin-bottom:8px}
.canvas-empty h2{margin:0;font-size:24px;font-weight:600;letter-spacing:-.03em;color:#fff}
.canvas-empty p{margin:10px 0 22px;max-width:370px;color:#969da6;font-size:12px;line-height:1.7}
.empty-actions{display:flex;align-items:center;gap:8px}
.canvas-empty :deep(.kit-btn--filled){background:var(--accent);color:var(--accent-ink);border:0;box-shadow:0 8px 22px rgba(201,247,90,.14)}
.canvas-empty :deep(.kit-btn--filled:hover){background:#d7ff7a}
.canvas-empty :deep(.kit-btn--outlined){background:rgba(255,255,255,.06);color:#e9ecef;border-color:rgba(255,255,255,.14);box-shadow:none}
.canvas-empty :deep(.kit-btn--outlined:hover){background:rgba(255,255,255,.1)}
.empty-shortcuts{display:flex;align-items:center;gap:16px;margin-top:22px;padding-top:16px;border-top:1px solid rgba(255,255,255,.07);color:#727982;font-size:9px}
.empty-shortcuts span{display:inline-flex;align-items:center;gap:5px}
.empty-shortcuts kbd{
  display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;
  border-radius:5px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.055);
  font-family:var(--font-mono);font-size:8px;color:#b9c0c8;
}

/* ===== hud ===== */
.stage-hud{
  position:absolute;bottom:13px;z-index:11;
  display:flex;align-items:center;gap:9px;
  height:26px;padding:0 9px;
  border-radius:6px;
  border:1px solid #ddd7cb;
  background:rgba(255,254,250,.9);
  color:#8a8478;
  font-size:8px;line-height:1;
  box-shadow:0 8px 24px rgba(50,45,34,.08);
  backdrop-filter:blur(12px);
  pointer-events:none;
  white-space:nowrap;
}
.stage-hud--left{left:14px}
.stage-hud--right{right:14px}
.stage-hud b{color:var(--primary);font-weight:600}
.hud-dot{width:3px;height:3px;border-radius:50%;background:#b9b2a4}
.hud-divider{width:1px;height:12px;background:#e1dbcf}
.stage-hud kbd{
  display:inline-grid;place-items:center;min-width:17px;height:17px;padding:0 4px;
  border-radius:4px;border:1px solid #ddd7cb;background:#fff;
  font-family:var(--font-mono);font-size:8px;color:#777163;
}

@media (max-width:1180px){
  .stage-hud--right{display:none}
}
@media (max-width:760px){
  .stage-hud--left{display:none}
}
@media (prefers-reduced-motion:reduce){
  .empty-panel{animation:none}
}
</style>
