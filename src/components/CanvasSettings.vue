<template>
  <section class="canvas-settings">
    <div class="setting-list">
      <div class="setting-row"><label>背景</label><div class="setting-control"><input :value="canvas.background" type="color" class="mini-color" @input="emit('update-canvas', { background: $event.target.value })"><span class="hex-value">{{ canvas.background.toUpperCase() }}</span></div></div>
      <div class="setting-row"><label>透明背景</label><kit-switch :model-value="canvas.transparent" @update:model-value="emit('update-canvas', { transparent: $event })"></kit-switch></div>
      <div class="setting-row"><label>选中边框</label><div class="setting-control"><input :value="canvas.borderColor" type="color" class="mini-color" @input="emit('update-canvas', { borderColor: $event.target.value })"><span class="hex-value">{{ canvas.borderColor.toUpperCase() }}</span></div></div>
      <div class="stacked-setting"><label>选中边框粗细</label><kit-slider :model-value="canvas.borderWidth" min="0" max="24" @update:model-value="emit('update-canvas', { borderWidth: $event })"></kit-slider></div>
      <div class="grid-block" :class="{ 'is-off': !grid.smallVisible }">
        <div class="grid-block-head"><span class="grid-name">小网格</span><span class="grid-sub">每 1 像素</span><kit-switch :model-value="grid.smallVisible" @update:model-value="emit('update-grid', { smallVisible: $event })"></kit-switch></div>
        <div class="stacked-setting"><label class="stacked-label">颜色</label><div class="setting-control"><input :value="grid.smallColor" type="color" class="mini-color" @input="emit('update-grid', { smallColor: $event.target.value })"><span class="hex-value">{{ grid.smallColor.toUpperCase() }}</span></div></div>
        <div class="stacked-setting"><label class="stacked-label">不透明度</label><kit-slider class="grid-opacity" :model-value="gridPercent(grid.smallOpacity)" min="0" max="100" @update:model-value="emit('update-grid', { smallOpacity: $event / 100 })"></kit-slider><span class="grid-percent">{{ gridPercent(grid.smallOpacity) }}%</span></div>
      </div>
      <div class="grid-block" :class="{ 'is-off': !grid.largeVisible }">
        <div class="grid-block-head"><span class="grid-name">大网格</span><label class="grid-every">每 <input class="grid-number" type="number" min="1" max="64" :value="grid.largeEvery" @change="updateGridEvery"> px</label><kit-switch :model-value="grid.largeVisible" @update:model-value="emit('update-grid', { largeVisible: $event })"></kit-switch></div>
        <div class="stacked-setting"><label class="stacked-label">颜色</label><div class="setting-control"><input :value="grid.largeColor" type="color" class="mini-color" @input="emit('update-grid', { largeColor: $event.target.value })"><span class="hex-value">{{ grid.largeColor.toUpperCase() }}</span></div></div>
        <div class="stacked-setting"><label class="stacked-label">不透明度</label><kit-slider class="grid-opacity" :model-value="gridPercent(grid.largeOpacity)" min="0" max="100" @update:model-value="emit('update-grid', { largeOpacity: $event / 100 })"></kit-slider><span class="grid-percent">{{ gridPercent(grid.largeOpacity) }}%</span></div>
      </div>
    </div>
  </section>
</template>

<script setup>
const props = defineProps({ canvas: { type: Object, required: true }, grid: { type: Object, required: true } })
const emit = defineEmits(['update-canvas', 'update-grid'])
const gridPercent = value => Math.round((Number(value) || 0) * 100)
const updateGridEvery = event => emit('update-grid', { largeEvery: Math.max(1, Math.min(64, Number(event.target.value) || 1)) })
</script>

<style scoped>
.setting-list{display:flex;flex-direction:column}.setting-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:32px;font-size:10px;color:#5f635f;border-bottom:1px dashed #e6e1d6}.setting-control{display:flex;align-items:center;gap:7px}.stacked-setting{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:32px;border-top:1px dashed #e6e1d6}.stacked-setting label,.stacked-label{font-size:10px;font-weight:500;color:#5f635f}.grid-block{padding:5px 0 7px;border-top:1px dashed #e6e1d6}.grid-block-head{display:flex;align-items:center;gap:6px;min-height:26px}.grid-name{font-size:10px;font-weight:500;color:#5f635f}.grid-sub{font-size:8px;color:#a8a297;flex:1}.grid-every{display:flex;align-items:center;gap:3px;flex:1;font-size:8px;color:#a8a297}.grid-number{width:34px;height:18px;padding:0 2px;border-radius:3px;border:1px solid #ddd7cb;background:#fff;font:8px var(--font-mono);color:#5f635f;text-align:center}.grid-opacity{flex:1;min-width:0;margin-left:8px}.grid-percent{width:27px;text-align:right;font:8px var(--font-mono);color:#777267}.grid-block.is-off .stacked-setting{opacity:.38;pointer-events:none}
</style>
