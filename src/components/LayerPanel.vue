<template>
  <aside class="side-panel layer-panel">
    <div class="panel-head">
      <div class="panel-title-wrap">
        <span class="panel-eyebrow">INSPECTOR</span>
        <div class="panel-title-line">
          <h2>图层</h2>
          <span class="panel-count">{{ objects.length }}</span>
        </div>
      </div>
      <div class="head-actions">
        <kit-icon-button icon="vertical_align_top" title="选中图层置顶" @click="$emit('move-front')"></kit-icon-button>
        <kit-icon-button icon="vertical_align_bottom" title="选中图层置底" @click="$emit('move-back')"></kit-icon-button>
      </div>
    </div>

    <div class="panel-scroll">
      <section class="panel-block layer-block">
        <div class="block-head">
          <span class="block-title">图层顺序</span>
          <span class="block-hint">拖拽调整</span>
        </div>
        <kit-empty v-if="!objects.length" icon="layers_clear" title="暂无图层" desc="把素材拖进画布后显示"></kit-empty>
        <SortableList v-else :items="sortedObjects" item-key="id" handle=".drag-handle" @reorder="handleReorder">
          <template #default="{ item: object }">
            <div
              class="layer-row"
              :class="{ active: selectedIds.includes(object.id), editing: editing === object.id }"
              @click="$emit('select-object', object.id, { toggle: $event.shiftKey })"
              @dblclick="$emit('edit-object', object.id)"
            >
              <span class="drag-handle material-symbols-outlined" title="拖拽调整图层顺序">drag_indicator</span>
              <div class="layer-thumb-wrap">
                <img :src="object.dataUrl" :alt="object.name" draggable="false">
              </div>
              <div class="layer-copy">
                <strong>{{ object.name }}</strong>
                <span>{{ object.width }} × {{ object.height }}</span>
              </div>
              <span v-if="editing === object.id" class="editing-badge">编辑中</span>
              <span v-else class="layer-z">#{{ String(object.z).padStart(2, '0') }}</span>
              <kit-icon-button icon="edit" size="sm" title="进入图层编辑（Q）" @click.stop="$emit('edit-object', object.id)"></kit-icon-button>
            </div>
          </template>
        </SortableList>
      </section>

      <section v-if="editing != null" class="panel-block paint-block">
        <div class="block-head">
          <span class="block-title">画笔</span>
          <span class="paint-state">{{ paintStateLabel }}</span>
        </div>
        <div class="brush-editor">
          <div class="hover-color-row">
            <span class="hover-swatch" :style="{ background: hoverColor || 'transparent' }"></span>
            <div class="hover-copy">
              <span class="mini-label">当前像素</span>
              <b>{{ hoverColor ? hoverColor.toUpperCase() : '无像素' }}</b>
            </div>
          </div>
          <div class="brush-color-row">
            <div class="brush-sample-wrap">
              <span
                class="brush-sample"
                :class="{ 'is-erase': brush.mode === 'erase', 'is-wand': isSelection }"
                :style="{ width: `${isSelection ? 22 : Math.min(30, 7 + brush.size * 3)}px`, height: `${isSelection ? 22 : Math.min(30, 7 + brush.size * 3)}px`, background: brush.mode === 'paint' ? brush.color : undefined }"
              ></span>
            </div>
            <div class="brush-color-copy">
              <span class="mini-label">画笔颜色</span>
              <div class="brush-color-control">
                <input v-model="brush.color" type="color" class="mini-color" @input="$emit('apply-brush-color', brush.color)" title="画笔颜色">
                <span class="hex-value">{{ brush.color.toUpperCase() }}</span>
              </div>
            </div>
          </div>
          <kit-field v-if="brush.mode === 'paint' || brush.mode === 'erase'" label="画笔大小">
            <kit-slider :model-value="brush.size" min="1" max="32" @update:model-value="$emit('apply-brush-size', $event)"></kit-slider>
          </kit-field>
          <kit-field v-else-if="brush.mode === 'select-wand'" label="魔棒容差">
            <kit-slider :model-value="brush.tolerance" min="0" max="128" @update:model-value="$emit('apply-wand-tolerance', $event)"></kit-slider>
          </kit-field>
          <div v-else class="selection-count-row">
            <span>已建立选区</span>
            <b>{{ selectionCount }} px</b>
          </div>
          <div class="segmented segmented--two">
            <button :class="{ active: brush.mode === 'paint' }" title="绘制模式" @click="$emit('set-brush-mode', 'paint')">
              <span class="material-symbols-outlined">brush</span>绘制
            </button>
            <button :class="{ active: brush.mode === 'erase' }" title="擦除模式（E 切换）" @click="$emit('set-brush-mode', 'erase')">
              <span class="material-symbols-outlined">ink_eraser</span>擦除<span class="seg-key">E</span>
            </button>
          </div>
          <div class="seg-title">选区工具 · <span>Shift 加选 / Ctrl 减选</span></div>
          <div class="segmented segmented--two">
            <button :class="{ active: brush.mode === 'select-rect' }" title="矩形选区（M）· W 切换魔棒" @click="$emit('set-brush-mode', 'select-rect')">
              <span class="material-symbols-outlined">select</span>矩形<span class="seg-key">M</span>
            </button>
            <button :class="{ active: brush.mode === 'select-wand' }" title="魔棒选区（W 切换矩形/魔棒）· 可拖拽" @click="$emit('set-brush-mode', 'select-wand')">
              <span class="material-symbols-outlined">auto_fix_high</span>魔棒<span class="seg-key">W</span>
            </button>
          </div>
          <div class="selection-actions">
            <button type="button" :disabled="!selectionCount" title="用画笔颜色填充选区（Alt + Backspace）" @click="$emit('fill-selection', brush.color)">
              <span class="material-symbols-outlined">format_color_fill</span>填充
            </button>
            <button type="button" :disabled="!selectionCount" title="删除选区内的像素（Delete）" @click="$emit('delete-selection')">
              <span class="material-symbols-outlined">delete_forever</span>删除
            </button>
            <button type="button" :disabled="!selectionCount" title="取消选区（Ctrl + D）" @click="$emit('clear-selection')">
              <span class="material-symbols-outlined">deselect</span>取消
            </button>
          </div>
          <kit-button class="clear-layer-btn" size="sm" variant="outlined" icon="delete_sweep" title="清空当前图层" @click="$emit('clear-layer')">清空当前图层</kit-button>
        </div>
      </section>

      <section class="panel-block">
        <div class="block-head">
          <span class="block-title">像素颜色</span>
          <button class="text-action" title="重新解析当前图层像素" @click="$emit('refresh-palette')">
            <span class="material-symbols-outlined">refresh</span>刷新
          </button>
        </div>
        <kit-empty v-if="!palette.length" icon="palette" title="暂无颜色" desc="选中并解析图层后显示"></kit-empty>
        <div v-else class="palette">
          <button
            v-for="color in palette"
            :key="color.color"
            class="swatch"
            :class="{ active: brush.color.toLowerCase() === color.color.toLowerCase() }"
            :style="{ '--swatch': color.color }"
            :title="`${color.color} · ${color.count} 像素`"
            @click="$emit('set-brush-color', color.color)"
          >
            <span class="swatch-count">{{ color.count }}</span>
            <span class="swatch-kill material-symbols-outlined" title="从图层删除此颜色" @click.stop="$emit('remove-color', color.color)">close</span>
          </button>
        </div>
      </section>

      <section class="panel-block">
        <div class="block-head"><span class="block-title">画布设置</span></div>
        <div class="setting-list">
          <div class="setting-row">
            <label>背景</label>
            <div class="setting-control">
              <input :value="canvas.background" type="color" class="mini-color" @input="$emit('update-canvas', { background: $event.target.value })">
              <span class="hex-value">{{ canvas.background.toUpperCase() }}</span>
            </div>
          </div>
          <div class="setting-row">
            <label>透明背景</label>
            <kit-switch :model-value="canvas.transparent" @update:model-value="$emit('update-canvas', { transparent: $event })"></kit-switch>
          </div>
          <div class="setting-row">
            <label>选中边框</label>
            <div class="setting-control">
              <input :value="canvas.borderColor" type="color" class="mini-color" @input="$emit('update-canvas', { borderColor: $event.target.value })">
              <span class="hex-value">{{ canvas.borderColor.toUpperCase() }}</span>
            </div>
          </div>
          <div class="stacked-setting">
            <label>选中边框粗细</label>
            <kit-slider :model-value="canvas.borderWidth" min="0" max="24" @update:model-value="$emit('update-canvas', { borderWidth: $event })"></kit-slider>
          </div>

          <div class="grid-block" :class="{ 'is-off': !grid.smallVisible }">
            <div class="grid-block-head">
              <span class="grid-name">小网格</span>
              <span class="grid-sub">每 1 像素</span>
              <kit-switch :model-value="grid.smallVisible" @update:model-value="$emit('update-grid', { smallVisible: $event })"></kit-switch>
            </div>
            <div class="stacked-setting">
              <label class="stacked-label">颜色</label>
              <div class="setting-control">
                <input :value="grid.smallColor" type="color" class="mini-color" @input="$emit('update-grid', { smallColor: $event.target.value })">
                <span class="hex-value">{{ grid.smallColor.toUpperCase() }}</span>
              </div>
            </div>
            <div class="stacked-setting">
              <label class="stacked-label">不透明度</label>
              <kit-slider class="grid-opacity" :model-value="gridPercent(grid.smallOpacity)" min="0" max="100" @update:model-value="$emit('update-grid', { smallOpacity: $event / 100 })"></kit-slider>
              <span class="grid-percent">{{ gridPercent(grid.smallOpacity) }}%</span>
            </div>
          </div>

          <div class="grid-block" :class="{ 'is-off': !grid.largeVisible }">
            <div class="grid-block-head">
              <span class="grid-name">大网格</span>
              <label class="grid-every">每 <input class="grid-number" type="number" min="1" max="64" :value="grid.largeEvery" @change="updateGridEvery"> px</label>
              <kit-switch :model-value="grid.largeVisible" @update:model-value="$emit('update-grid', { largeVisible: $event })"></kit-switch>
            </div>
            <div class="stacked-setting">
              <label class="stacked-label">颜色</label>
              <div class="setting-control">
                <input :value="grid.largeColor" type="color" class="mini-color" @input="$emit('update-grid', { largeColor: $event.target.value })">
                <span class="hex-value">{{ grid.largeColor.toUpperCase() }}</span>
              </div>
            </div>
            <div class="stacked-setting">
              <label class="stacked-label">不透明度</label>
              <kit-slider class="grid-opacity" :model-value="gridPercent(grid.largeOpacity)" min="0" max="100" @update:model-value="$emit('update-grid', { largeOpacity: $event / 100 })"></kit-slider>
              <span class="grid-percent">{{ gridPercent(grid.largeOpacity) }}%</span>
            </div>
          </div>
        </div>
      </section>

      <section class="panel-block action-block">
        <div class="action-grid">
          <kit-button size="sm" variant="tonal" icon="content_copy" :disabled="!selectedIds.length" @click="$emit('duplicate')">复制</kit-button>
          <kit-button size="sm" variant="tonal" icon="delete" :disabled="!selectedIds.length" @click="$emit('remove-selected')">删除</kit-button>
        </div>
        <button class="clear-canvas" type="button" @click="$emit('clear-canvas')">
          <span class="material-symbols-outlined">clear_all</span>清空整个画布
        </button>
      </section>
    </div>

    <div class="panel-foot">
      <span class="save-dot"></span>
      <span>本地自动保存</span>
      <span class="foot-spacer"></span>
      <span class="foot-hint">双击 / Q 编辑</span>
    </div>
  </aside>
</template>

<script setup>
import { computed } from 'vue'
import SortableList from './SortableList.vue'

const props = defineProps({
  objects: { type: Array, required: true },
  selectedIds: { type: Array, required: true },
  selected: Number,
  editing: Number,
  brush: { type: Object, required: true },
  hoverColor: { type: String, default: null },
  selectionCount: { type: Number, default: 0 },
  palette: { type: Array, required: true },
  canvas: { type: Object, required: true },
  grid: { type: Object, required: true }
})

const emit = defineEmits([
  'select-object', 'edit-object', 'toggle-edit', 'exit-edit', 'apply-brush-color', 'apply-brush-size',
  'toggle-erase', 'set-brush-mode', 'apply-wand-tolerance', 'fill-selection', 'delete-selection', 'clear-selection',
  'clear-layer', 'refresh-palette', 'set-brush-color', 'remove-color', 'move-front',
  'move-back', 'reorder-objects', 'duplicate', 'remove-selected', 'update-canvas', 'update-grid', 'clear-canvas'
])

const sortedObjects = computed(() => [...props.objects].sort((a, b) => b.z - a.z))
const isSelection = computed(() => ['select-rect', 'select-wand'].includes(props.brush.mode))
const paintStateLabel = computed(() => {
  const mode = props.brush.mode
  if (mode === 'erase') return '擦除模式'
  if (mode === 'select-rect') return '矩形选区'
  if (mode === 'select-wand') return '魔棒选区'
  return '绘制模式'
})

const handleReorder = ({ fromItem, toItem }) => {
  if (!fromItem || !toItem) return
  emit('reorder-objects', fromItem, toItem)
}
const gridPercent = value => Math.round((Number(value) || 0) * 100)
const updateGridEvery = event => {
  const value = Math.max(1, Math.min(64, Math.round(Number(event.target.value) || 8)))
  emit('update-grid', { largeEvery: value })
  event.target.value = value
}
</script>

<style scoped>
.layer-panel{
  width:288px;flex-shrink:0;display:flex;flex-direction:column;min-height:0;
  background:var(--paper);
  border-left:1px solid #ded9cf;
}
.panel-head{
  height:52px;padding:8px 8px 7px 12px;
  display:flex;align-items:center;justify-content:space-between;
  border-bottom:1px solid #e7e2d8;
  flex-shrink:0;
  background:linear-gradient(180deg,#fffefa 0%,#fbf9f4 100%);
}
.panel-eyebrow{font-family:var(--font-mono);font-size:7px;letter-spacing:.18em;color:#a29c90}
.panel-title-line{display:flex;align-items:center;gap:6px;margin-top:2px}
.panel-title-line h2{margin:0;font-size:14px;font-weight:600;letter-spacing:-.02em;color:var(--primary)}
.panel-count{
  min-width:18px;height:18px;padding:0 5px;
  border-radius:4px;display:grid;place-items:center;
  background:#e8e4da;color:#777267;
  font-family:var(--font-mono);font-size:8px;
}
.head-actions{display:flex;align-items:center;gap:1px}
.panel-scroll{flex:1;min-height:0;overflow-y:auto}
.panel-block{padding:9px 12px;border-bottom:1px solid #ebe6dc}
.block-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:7px}
.block-title{font-size:9px;font-weight:600;letter-spacing:.06em;color:#777267}
.block-hint{font-size:8px;color:#a8a297}

.layer-row{
  position:relative;
  display:flex;align-items:center;gap:7px;
  min-height:48px;padding:4px 5px;
  border-radius:6px;
  border:1px solid transparent;
  outline:none;cursor:default;
  transition:background var(--transition-fast),border-color var(--transition-fast),box-shadow var(--transition-fast);
}
.layer-row:hover{background:#f3f0e9;border-color:#e8e3d9}
.layer-row.active{background:#fffefa;border-color:#ddd7cb;box-shadow:0 5px 16px rgba(48,44,35,.06)}
.layer-row.active::before{content:'';position:absolute;left:-1px;top:11px;bottom:11px;width:3px;border-radius:0 4px 4px 0;background:var(--accent-strong)}
.layer-row.editing{border-color:var(--accent-line);background:linear-gradient(90deg,#f8ffe9,#fffefa 70%)}
.drag-handle{font-size:16px;color:#c3bdb0;flex-shrink:0;cursor:grab}
.drag-handle:active{cursor:grabbing}
:deep(.sortable-item.is-active .layer-row){background:#fffefa;border-color:#c9c1b2;box-shadow:0 18px 40px rgba(35,31,24,.18);cursor:grabbing}
:deep(.sortable-item.is-active .drag-handle){color:#8b8477;cursor:grabbing}
.layer-thumb-wrap{
  width:34px;height:34px;border-radius:4px;
  border:1px solid #ddd7cb;
  background:repeating-conic-gradient(#efebe3 25%,#fff 0 50%) 0 0/9px 9px;
  display:grid;place-items:center;overflow:hidden;flex-shrink:0;
}
.layer-thumb-wrap img{width:100%;height:100%;object-fit:contain;image-rendering:pixelated}
.layer-copy{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.layer-copy strong{font-size:10px;font-weight:600;color:var(--primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.layer-copy span{font-family:var(--font-mono);font-size:7px;color:#a29c90}
.layer-z{font-family:var(--font-mono);font-size:8px;color:#b0aa9e;flex-shrink:0}
.editing-badge{
  flex-shrink:0;padding:3px 6px;border-radius:5px;
  background:var(--accent);color:var(--accent-ink);
  font-size:8px;font-weight:600;
}

.paint-block{
  margin:8px 10px;
  padding:9px 10px 10px;
  border:1px solid var(--accent-line);
  border-radius:8px;
  background:linear-gradient(180deg,#f8ffe9 0%,#f1ffd4 100%);
}
.paint-state{font-family:var(--font-mono);font-size:8px;color:#6e7d3d}
.brush-editor{display:flex;flex-direction:column;gap:8px}
.hover-color-row{display:flex;align-items:center;gap:7px;padding:4px 6px;border-radius:5px;border:1px solid var(--outline-variant,#ddd8cd);background:var(--surface-container-lowest,#fffefa)}
.hover-swatch{width:18px;height:18px;flex-shrink:0;border-radius:4px;border:1px solid rgba(0,0,0,.18);box-shadow:inset 0 0 0 1px rgba(255,255,255,.5)}
.hover-copy{display:flex;flex-direction:column;gap:1px;min-width:0}
.hover-copy b{font-family:var(--font-mono);font-size:10px;font-weight:500;color:#3f423c}
.brush-color-row{display:flex;align-items:center;gap:8px}
.brush-sample-wrap{
  width:38px;height:38px;border-radius:7px;
  display:grid;place-items:center;
  background:repeating-conic-gradient(#e9e5db 25%,#fff 0 50%) 0 0/8px 8px;
  border:1px solid #dcd6c9;
  flex-shrink:0;
}
.brush-sample{display:block;border-radius:50%;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:width .1s,height .1s,background .1s}
.brush-sample.is-erase{
  background:
    linear-gradient(135deg,transparent 42%,#d46a5c 42% 58%,transparent 58%),
    repeating-conic-gradient(#e9e5db 25%,#fff 0 50%) 0 0/8px 8px!important;
  border:1px dashed #c9c2b5;
}
.brush-sample.is-wand{
  background:transparent!important;
  border:1px dashed #5aa9ff;
  border-radius:50%;
  box-shadow:0 0 0 3px rgba(90,169,255,.22);
}
.brush-color-copy{display:flex;flex-direction:column;gap:5px;flex:1}
.mini-label{font-size:9px;color:#6f746a}
.brush-color-control{display:flex;align-items:center;gap:7px}
.segmented{display:grid;grid-template-columns:1fr 1fr;gap:2px;padding:2px;border-radius:5px;background:rgba(82,90,49,.08)}
.segmented--three{grid-template-columns:1fr 1fr 1fr}
.segmented button{
  height:22px;display:flex;align-items:center;justify-content:center;gap:4px;
  border-radius:3px;font-size:9px;font-weight:600;color:#707860;
  transition:background var(--transition-fast),color var(--transition-fast),box-shadow var(--transition-fast);
}
.segmented button .material-symbols-outlined{font-size:13px}
.segmented button.active{background:#fffefa;color:var(--primary);box-shadow:0 1px 4px rgba(70,66,50,.12)}
.seg-key{font-family:var(--font-mono);font-size:7px;padding:1px 3px;border-radius:3px;background:rgba(0,0,0,.06);color:#7b8264}
.seg-title{margin:7px 0 4px;display:flex;align-items:center;justify-content:space-between;font-size:8px;color:#8a8478}
.seg-title span{font-family:var(--font-mono);font-size:7px;color:#a39d90}
.selection-count-row{display:flex;align-items:center;justify-content:space-between;padding:5px 7px;border-radius:4px;background:rgba(90,169,255,.1);font-size:9px;color:#2c6ba8}
.selection-count-row b{font-family:var(--font-mono);font-weight:600}
.selection-actions{display:grid;grid-template-columns:1fr 1fr 1fr;gap:3px}
.selection-actions button{height:24px;display:flex;align-items:center;justify-content:center;gap:3px;border-radius:4px;border:1px solid #e2ddd2;background:#fff;font-size:9px;color:#5f5a50}
.selection-actions button:disabled{opacity:.4;cursor:not-allowed}
.selection-actions .material-symbols-outlined{font-size:12px}
.clear-layer-btn{width:100%;justify-content:center;background:rgba(255,255,255,.7)!important}

.palette{display:grid;grid-template-columns:repeat(auto-fill,minmax(34px,1fr));gap:4px;max-height:160px;overflow-y:auto;padding:1px}
.swatch{
  position:relative;height:34px;border:1px solid rgba(0,0,0,.13);border-radius:5px;
  background:var(--swatch);cursor:pointer;overflow:hidden;
  transition:transform var(--transition-fast),box-shadow var(--transition-fast);
}
.swatch::after{content:'';position:absolute;left:0;right:0;bottom:0;height:52%;background:linear-gradient(transparent,rgba(0,0,0,.3));pointer-events:none}
.swatch:hover{transform:translateY(-1px)}
.swatch.active{box-shadow:0 0 0 2px #fff,0 0 0 4px var(--accent-strong)}
.swatch-count{position:absolute;left:5px;bottom:4px;z-index:1;color:#fff;font-family:var(--font-mono);font-size:8px;text-shadow:0 1px 2px rgba(0,0,0,.55);pointer-events:none}
.swatch-kill{
  position:absolute;right:3px;top:3px;z-index:2;
  width:16px;height:16px;display:grid;place-items:center;border-radius:50%;
  background:rgba(255,255,255,.94);color:var(--primary);font-size:11px;
  opacity:0;transform:scale(.9);transition:opacity var(--transition-fast),transform var(--transition-fast);
}
.swatch:hover .swatch-kill{opacity:1;transform:scale(1)}

.setting-list{display:flex;flex-direction:column}
.setting-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:32px;font-size:10px;color:#5f635f;border-bottom:1px dashed #e6e1d6}
.setting-control{display:flex;align-items:center;gap:7px}
.stacked-setting{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:32px;padding:0;border-top:1px dashed #e6e1d6}
.stacked-setting label,.stacked-label{font-size:10px;font-weight:500;color:#5f635f;line-height:1}
.stacked-setting .grid-opacity{flex:1;min-width:0;margin-left:8px}
.stacked-setting .grid-opacity + .grid-percent{width:27px}
.grid-block{padding:5px 0 7px;border-top:1px dashed #e6e1d6}
.grid-block-head{display:flex;align-items:center;gap:6px;min-height:26px}
.grid-name{font-size:10px;font-weight:500;color:#5f635f;flex-shrink:0}
.grid-sub{font-size:8px;color:#a8a297;flex:1}
.grid-every{display:flex;align-items:center;gap:3px;flex:1;font-size:8px;color:#a8a297}
.grid-number{width:34px;height:18px;padding:0 2px;border-radius:3px;border:1px solid #ddd7cb;background:#fff;font-family:var(--font-mono);font-size:8px;color:#5f635f;text-align:center}
.grid-number:focus{outline:1px solid var(--accent-strong);border-color:var(--accent-strong)}
.grid-opts{display:flex;align-items:center;gap:6px;margin-top:2px;transition:opacity .15s}
.grid-block.is-off .grid-opts{opacity:.38;pointer-events:none}
.grid-color{display:flex;align-items:center;gap:4px;flex-shrink:0}
.grid-color .mini-color{width:18px;height:18px}
.grid-hex{font-family:var(--font-mono);font-size:7px;color:#8c877d;width:43px}
.grid-opacity{flex:1;min-width:0}
.grid-opacity :deep(.kit-slider-value){display:none}
.grid-percent{width:27px;text-align:right;font-family:var(--font-mono);font-size:8px;color:#777267}

.action-block{padding-bottom:12px;border-bottom:0}
.action-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.action-grid :deep(.kit-btn){height:24px;justify-content:center}
.clear-canvas{
  width:100%;height:24px;margin-top:6px;
  display:flex;align-items:center;justify-content:center;gap:5px;
  border-radius:4px;border:1px solid #e2d7d2;
  background:#fffaf9;color:#a84b3d;
  font-size:9px;font-weight:600;
  transition:background var(--transition-fast),border-color var(--transition-fast);
}
.clear-canvas:hover{background:#ffefeb;border-color:#e8c3bb}
.clear-canvas .material-symbols-outlined{font-size:13px}

.panel-foot{
  height:32px;padding:0 12px;flex-shrink:0;
  border-top:1px solid #e7e2d8;
  display:flex;align-items:center;gap:6px;
  font-size:8px;color:#9b9589;
  background:#faf8f3;
}
.save-dot{width:6px;height:6px;border-radius:50%;background:#72a864;box-shadow:0 0 0 3px rgba(114,168,100,.12)}
.foot-spacer{flex:1}
.foot-hint{font-size:8px;color:#ada79b;white-space:nowrap}

:deep(.kit-empty){padding:26px 8px}
:deep(.kit-empty .material-symbols-outlined){font-size:27px}
:deep(.kit-field){gap:6px}
</style>
