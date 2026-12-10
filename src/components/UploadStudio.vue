<template>
  <div class="studio-host" @click.self="$emit('close')">
    <section class="studio" role="dialog" aria-modal="true" aria-label="图片处理工作室">
      <header class="studio-head">
        <div class="studio-id">
          <span class="studio-eyebrow">IMAGE PIPELINE</span>
          <div class="studio-title-line">
            <h2>图片处理工作室</h2>
            <span v-if="images.length > 1" class="file-chip">{{ images.length }} 张 · 预览第一张</span>
          </div>
          <p>{{ firstImageName }}</p>
        </div>

        <nav class="step-switch" aria-label="处理步骤">
          <button type="button" :class="{ active: step === 1 }" @click="goStep(1)">
            <b>01</b><span>像素化</span>
          </button>
          <span class="step-arrow material-symbols-outlined">arrow_forward</span>
          <button type="button" :class="{ active: step === 2 }" :disabled="!pixelResult || busy" @click="goStep(2)">
            <b>02</b><span>手动清理</span>
          </button>
          <span class="step-arrow material-symbols-outlined">arrow_forward</span>
          <button type="button" :class="{ active: step === 3 }" :disabled="!pixelResult || busy" @click="goStep(3)">
            <b>03</b><span>部件分割</span>
          </button>
        </nav>

        <button class="close-btn" type="button" title="关闭（Esc）" @click="$emit('close')">
          <span class="material-symbols-outlined">close</span>
        </button>
      </header>

      <div class="studio-body">
        <main class="studio-stage">
          <div v-if="step === 1" class="compare">
            <figure class="pane">
              <figcaption class="pane-head">
                <span class="pane-title"><i class="pane-dot"></i>原图</span>
                <span class="pane-zoom">{{ zoomLabel }}</span>
              </figcaption>
              <div class="pane-canvas" @wheel.prevent="zoom" @pointerdown="startPan" @pointermove="pan" @pointerup="endPan" @pointercancel="endPan">
                <div class="view" :style="viewStyle"><img class="pixelated" :src="sourceUrl" alt="原图" draggable="false"></div>
                <span class="pane-hint">拖拽平移 · 滚轮缩放</span>
              </div>
            </figure>

            <figure class="pane">
              <figcaption class="pane-head">
                <span class="pane-title"><i class="pane-dot is-accent"></i>像素预览</span>
                <span class="pane-zoom">{{ zoomLabel }}</span>
              </figcaption>
              <div class="pane-canvas" @wheel.prevent="zoom" @pointerdown="startPan" @pointermove="pan" @pointerup="endPan" @pointercancel="endPan">
                <div class="view" :style="viewStyle">
                  <img v-if="pixelResult" class="pixelated" :src="pixelResult.previewUrl" alt="像素预览" draggable="false">
                </div>
                <span class="pane-hint">同步缩放与位置</span>
                <div v-if="pixelPending" class="pane-busy"><span class="spinner"></span><span>正在生成像素预览…</span></div>
              </div>
            </figure>
          </div>

          <div v-else-if="step === 2" class="clean-stage">
            <CanvasStageLite
              ref="paintRef"
              :key="cleanKey"
              :src="cleanSource"
              :brush-size="cleanBrush.size"
              :brush-color="cleanBrush.color"
              :mode="cleanBrush.mode"
              :wand-tolerance="cleanBrush.tolerance"
              :canvas-settings="cleanupMode === 'island' ? islandCanvas : cleanCanvas"
              :grid-settings="cleanupMode === 'island' ? islandGrid : cleanGrid"
              :overlay-src="cleanupMode === 'island' ? islandPreview : ''"
              :overlay-opacity="1"
              @update:brush-size="cleanBrush.size = $event"
              @pick-color="color => { cleanBrush.color = color; cleanBrush.mode = 'paint' }"
              @history="handleCleanHistory"
              @selection-change="handleCleanSelectionChange"
              @content-change="handleCleanContentChange"
            />
            <div class="hover-color-panel">
              <span class="hover-swatch" :style="{ background: paintRef?.hoverColor || 'transparent' }"></span>
              <div class="hover-copy">
                <span>当前像素</span>
                <b>{{ paintRef?.hoverColor ? paintRef.hoverColor.toUpperCase() : '无像素' }}</b>
              </div>
            </div>
          </div>

          <div v-else class="preview-single">
            <figure class="pane preview-pane">
              <figcaption class="pane-head">
                <span class="pane-title"><i class="pane-dot is-accent"></i>分割预览</span>
                <span class="pane-badge">{{ parts.length }} 个部件</span>
                <span class="pane-zoom">{{ Number.isFinite(zoomPercent) ? `${zoomPercent}%` : '100%' }}</span>
              </figcaption>
              <div ref="previewPaneRef" class="pane-canvas" @wheel.prevent="zoom" @pointerdown="startPanePointer" @pointermove="movePanePointer" @pointerup="endPanePointer" @pointercancel="endPanePointer" @contextmenu.prevent>
                <canvas ref="previewCanvasRef" class="preview-canvas"></canvas>
                <span class="pane-hint">点击右侧部件卡片可居中放大</span>
                <div v-if="splitPending" class="pane-busy"><span class="spinner"></span><span>正在分割部件…</span></div>
              </div>
            </figure>
          </div>

          <div v-if="error" class="error-banner">
            <span class="material-symbols-outlined">error</span>
            <span>{{ error }}</span>
          </div>
        </main>

        <aside class="config-rail">
          <div class="rail-head">
            <span class="rail-eyebrow">{{ step === 1 ? 'PIXELIZE' : step === 2 ? 'MANUAL CLEANUP' : 'PART SPLIT' }}</span>
            <h3>{{ step === 1 ? '像素化参数' : step === 2 ? '手动清理' : '部件分割参数' }}</h3>
            <button type="button" title="恢复默认参数" @click="step === 1 ? resetPixelConfig() : step === 2 ? resetClean() : resetSplitConfig()">
              <span class="material-symbols-outlined">restart_alt</span>
            </button>
          </div>

          <div class="rail-scroll">
            <template v-if="step === 1">
              <div v-if="pixelResult" class="result-card">
                <div class="result-row">
                  <div class="result-stat"><b>{{ pixelResult.sourceWidth }} × {{ pixelResult.sourceHeight }}</b><span>原图尺寸</span></div>
                  <span class="result-arrow material-symbols-outlined">arrow_forward</span>
                  <div class="result-stat"><b>{{ pixelResult.width }} × {{ pixelResult.height }}</b><span>像素图尺寸</span></div>
                </div>
                <div class="result-meta">
                  <span><em>{{ pixelResult.colorCount }}</em> 种颜色</span>
                  <span><em>{{ pixelResult.visiblePixels.toLocaleString() }}</em> 个可见像素</span>
                </div>
                <div class="palette-strip" :title="`${pixelResult.colorCount} 种颜色`">
                  <i v-for="color in palettePreview" :key="color.color" :style="{ background: color.color }" :title="color.color"></i>
                  <span v-if="pixelResult.colorCount > palettePreview.length">+{{ pixelResult.colorCount - palettePreview.length }}</span>
                </div>
              </div>

              <section class="config-group">
                <div class="cfg-field algorithm-row">
                  <span>算法</span>
                  <kit-select
                    v-model="pixelConfig.algorithm"
                    class="pixel-select"
                    size="sm"
                    :options="algorithmOptions"
                  ></kit-select>
                </div>
                <p v-if="pixelConfig.algorithm === 'perfect' || pixelConfig.algorithm === 'perfectPython'" class="algorithm-note">
                  Perfect Pixel 适合已经是像素风格的图片；网格数和输出宽度设为 0 表示自动识别。
                </p>
                <p v-else-if="pixelConfig.algorithm === 'none'" class="algorithm-note">
                  保持素材原始像素，不缩放、不采样、不量化，直接进入下一步。
                </p>
              </section>

              <section v-if="pixelConfig.algorithm === 'standard'" class="config-group">
                <div class="group-title">尺寸与采样</div>
                <div class="field-grid">
                  <label class="cfg-field"><span>宽度</span><input v-model.number="pixelConfig.width" type="number" min="1" max="2048"></label>
                  <label class="cfg-field"><span>高度 <i>0=自动</i></span><input v-model.number="pixelConfig.height" type="number" min="0" max="2048"></label>
                  <label class="cfg-field"><span>最大边长</span><input v-model.number="pixelConfig.maxSide" type="number" min="1" max="4096"></label>
                  <label class="cfg-field"><span>宽高比 <i>0=原图</i></span><input v-model.number="pixelConfig.aspect" type="number" min="0" max="10" step="0.01"></label>
                </div>
                <div class="cfg-field is-wide">
                  <span>缩小采样</span>
                  <kit-select
                    v-model="pixelConfig.downsample"
                    class="pixel-select"
                    size="sm"
                    :options="downsampleOptions"
                  ></kit-select>
                </div>
                <div class="cfg-field is-wide">
                  <span>放大采样</span>
                  <kit-select
                    v-model="pixelConfig.upsample"
                    class="pixel-select"
                    size="sm"
                    :options="upsampleOptions"
                  ></kit-select>
                </div>
              </section>

              <section v-else-if="pixelConfig.algorithm === 'perfect' || pixelConfig.algorithm === 'perfectPython'" class="config-group">
                <div class="group-title">Perfect Pixel 参数</div>
                <div class="cfg-field is-wide">
                  <span>采样方式</span>
                  <kit-select
                    v-model="pixelConfig.perfectSampleMethod"
                    class="pixel-select"
                    size="sm"
                    :options="perfectSampleOptions"
                  ></kit-select>
                </div>
                <div class="field-grid">
                  <label class="cfg-field"><span>输出宽度 <i>0=自动</i></span><input v-model.number="pixelConfig.perfectOutputWidth" type="number" min="0" max="4096"></label>
                  <label class="cfg-field"><span>网格宽 <i>0=自动</i></span><input v-model.number="pixelConfig.perfectGridWidth" type="number" min="0" max="4096"></label>
                  <label class="cfg-field"><span>网格高 <i>0=自动</i></span><input v-model.number="pixelConfig.perfectGridHeight" type="number" min="0" max="4096"></label>
                  <label class="cfg-field"><span>精修强度</span><input v-model.number="pixelConfig.perfectRefineIntensity" type="number" min="0" max="0.5" step="0.01"></label>
                </div>
                <div class="switch-row">
                  <div><b>近方形修正</b><small>宽高只差 1 时自动对齐正方形</small></div>
                  <kit-switch :model-value="pixelConfig.perfectFixSquare" @update:model-value="pixelConfig.perfectFixSquare = $event"></kit-switch>
                </div>
              </section>

              <section v-if="pixelConfig.algorithm !== 'none'" class="config-group">
                <div class="group-title">颜色</div>
                <div class="field-grid">
                  <label class="cfg-field"><span>颜色数 <i>0=不限</i></span><input v-model.number="pixelConfig.colors" type="number" min="0" max="4096"></label>
                  <label class="cfg-field"><span>RGB 分级</span><input v-model.number="pixelConfig.levels" type="number" min="2" max="64"></label>
                  <label class="cfg-field"><span>量化强度</span><input v-model.number="pixelConfig.quantize" type="number" min="0" max="1" step="0.01"></label>
                  <label class="cfg-field"><span>Gamma</span><input v-model.number="pixelConfig.gamma" type="number" min="0.2" max="3" step="0.01"></label>
                  <label class="cfg-field"><span>饱和度 %</span><input v-model.number="pixelConfig.saturation" type="number" min="0" max="300"></label>
                  <label class="cfg-field"><span>对比度 %</span><input v-model.number="pixelConfig.contrast" type="number" min="0" max="300"></label>
                  <label class="cfg-field"><span>亮度 %</span><input v-model.number="pixelConfig.brightness" type="number" min="0" max="300"></label>
                </div>
                <div class="cfg-field is-wide">
                  <span>调色板</span>
                  <kit-select
                    v-model="pixelConfig.palette"
                    class="pixel-select"
                    size="sm"
                    :options="paletteOptions"
                  ></kit-select>
                </div>
              </section>

              <section v-if="pixelConfig.algorithm !== 'none'" class="config-group">
                <div class="group-title">透明与清理</div>
                <div class="field-grid">
                  <label class="cfg-field"><span>透明阈值</span><input v-model.number="pixelConfig.alphaKeep" type="number" min="0" max="255"></label>
                  <label class="cfg-field"><span>硬边阈值</span><input v-model.number="pixelConfig.alphaCut" type="number" min="0" max="255"></label>
                  <label class="cfg-field"><span>噪点合并</span><input v-model.number="pixelConfig.despeckle" type="number" min="0" max="8"></label>
                  <label class="cfg-field"><span>Logo 右 %</span><input v-model.number="pixelConfig.logoX" type="number" min="0" max="100"></label>
                  <label class="cfg-field"><span>Logo 下 %</span><input v-model.number="pixelConfig.logoY" type="number" min="0" max="100"></label>
                </div>
              </section>

              <section v-if="pixelConfig.algorithm !== 'none'" class="config-group">
                <div class="group-title">开关</div>
                <div class="switch-row">
                  <div><b>裁掉四周空白</b><small>只裁透明边，不删内部像素</small></div>
                  <kit-switch :model-value="pixelConfig.trim" @update:model-value="pixelConfig.trim = $event"></kit-switch>
                </div>
                <div class="switch-row">
                  <div><b>裁剪保留 1px 透明边</b><small>方便后续拼图对齐</small></div>
                  <kit-switch :model-value="pixelConfig.trimPadding" @update:model-value="pixelConfig.trimPadding = $event"></kit-switch>
                </div>
                <div class="switch-row">
                  <div><b>保留透明区 RGB</b><small>避免部分软件把透明区变黑</small></div>
                  <kit-switch :model-value="pixelConfig.keepAlphaColor" @update:model-value="pixelConfig.keepAlphaColor = $event"></kit-switch>
                </div>
                <div class="switch-row">
                  <div><b>Bayer 抖动</b><small>颜色少时画面更稳，会有网点</small></div>
                  <kit-switch :model-value="pixelConfig.dither" @update:model-value="pixelConfig.dither = $event"></kit-switch>
                </div>
              </section>

            </template>

            <template v-else-if="step === 2">
              <section class="config-group">
                <div class="clean-head">
                  <div>
                    <b>{{ modeBadgeText }}</b>
                    <span :class="{ 'is-notice': cleanNotice }">{{ cleanNotice || (cleanDirty ? '已修改' : '未修改') }}</span>
                  </div>
                  <span class="clean-count">{{ cleanSize.width }} × {{ cleanSize.height }}</span>
                </div>
                <div class="clean-mode-switch">
                  <button type="button" :class="{ active: cleanupMode === 'edit' }" @click="cleanupMode = 'edit'">
                    <i class="material-symbols-outlined">edit</i><span>编辑</span>
                  </button>
                  <button type="button" :class="{ active: cleanupMode === 'island' }" @click="cleanupMode = 'island'">
                    <i class="material-symbols-outlined">grid_view</i><span>孤岛剔除</span><kbd>~</kbd>
                  </button>
                </div>

                <div class="tool-grid">
                  <button type="button" :class="{ active: cleanBrush.mode === 'paint' }" title="绘制（Q）" @click="cleanBrush.mode = 'paint'"><i class="material-symbols-outlined">brush</i><span>绘制</span><kbd>Q</kbd></button>
                  <button type="button" :class="{ active: cleanBrush.mode === 'erase' }" title="擦除（E）" @click="cleanBrush.mode = 'erase'"><i class="material-symbols-outlined">ink_eraser</i><span>擦除</span><kbd>E</kbd></button>
                  <button type="button" :class="{ active: cleanBrush.mode === 'select-rect' }" title="矩形选区（M）" @click="cleanBrush.mode = 'select-rect'"><i class="material-symbols-outlined">select</i><span>矩形</span><kbd>M</kbd></button>
                  <button type="button" :class="{ active: cleanBrush.mode === 'select-wand' }" title="魔棒选区（W）" @click="cleanBrush.mode = 'select-wand'"><i class="material-symbols-outlined">auto_fix_high</i><span>魔棒</span><kbd>W</kbd></button>
                  <button type="button" :class="{ active: cleanBrush.mode === 'picker' }" title="吸管（D）" @click="cleanBrush.mode = cleanBrush.mode === 'picker' ? 'paint' : 'picker'"><i class="material-symbols-outlined">colorize</i><span>吸管</span><kbd>D</kbd></button>
                </div>
                <p class="tool-note">Shift 加选 · Ctrl 减选 · 右键 / 空格平移</p>

                <div v-if="cleanBrush.mode === 'paint' || cleanBrush.mode === 'erase'" class="clean-slider">
                  <label><span>画笔大小</span><b>{{ cleanBrush.size }}px</b></label>
                  <kit-slider :model-value="cleanBrush.size" min="1" max="64" step="1" @update:model-value="cleanBrush.size = $event"></kit-slider>
                </div>
                <div v-else-if="cleanBrush.mode === 'select-wand'" class="clean-slider">
                  <label><span>魔棒容差</span><b>{{ cleanBrush.tolerance }}</b></label>
                  <kit-slider :model-value="cleanBrush.tolerance" min="0" max="128" step="1" @update:model-value="cleanBrush.tolerance = $event"></kit-slider>
                </div>

                <div class="clean-color-card" :class="{ 'is-disabled': cleanBrush.mode === 'erase' }">
                  <label class="clean-color" title="选择颜色">
                    <input v-model="cleanBrush.color" type="color">
                    <span :style="{ background: cleanBrush.color }"></span>
                  </label>
                  <div class="color-info">
                    <b>{{ cleanBrush.color.toUpperCase() }}</b>
                    <span>{{ cleanBrush.mode === 'erase' ? '擦除不使用颜色' : '点击色块快速取色' }}</span>
                  </div>
                  <div class="palette-picks">
                    <button v-for="color in palettePreview" :key="color.color" type="button" :style="{ background: color.color }" :title="color.color" @click="cleanBrush.color = color.color; cleanBrush.mode = 'paint'"></button>
                  </div>
                </div>
              </section>

              <section class="config-group clean-footer">
                <div class="clean-actions">
                  <button type="button" :disabled="!cleanHistory.canUndo" title="撤销（Ctrl+Z）" @click="paintRef?.undo()"><i class="material-symbols-outlined">undo</i></button>
                  <button type="button" :disabled="!cleanHistory.canRedo" title="重做（Ctrl+Shift+Z）" @click="paintRef?.redo()"><i class="material-symbols-outlined">redo</i></button>
                  <button type="button" title="还原初始像素" @click="resetClean"><span>还原</span></button>
                  <button type="button" title="适应窗口（R）" @click="paintRef?.fitView()"><span>适应</span></button>
                </div>
              </section>
              <div v-if="cleanupMode === 'island'" class="island-config-panel">
                <div class="island-panel-head">
                  <div class="island-panel-copy">
                    <b>孤岛剔除</b>
                    <span>按 ~ 返回编辑</span>
                  </div>
                  <div class="island-panel-actions">
                    <button type="button" class="primary-btn" :disabled="islandBusy" @click="applyIsland">{{ islandBusy ? '处理中…' : '应用' }}</button>
                    <button type="button" class="ghost-btn" @click="discardIsland">放弃</button>
                  </div>
                </div>
                <section class="config-group island-section">
                  <div class="group-title">孤岛分色</div>
                  <div class="island-color-row">
                    <div class="island-color-head">
                      <span>叠加透明度</span>
                      <i>{{ Math.round(islandOpacity * 100) }}%</i>
                    </div>
                    <kit-slider class="island-opacity-slider" :model-value="islandOpacity" min="0" max="1" step=".01" @update:model-value="islandOpacity = $event"></kit-slider>
                    <button type="button" class="island-refresh-btn" title="重新随机孤岛颜色" @click="islandSeed += 1">
                      <span class="material-symbols-outlined">refresh</span>
                      <span>刷新颜色</span>
                    </button>
                  </div>
                </section>

                <section class="config-group island-section">
                  <div class="group-title">背景剔除</div>
                  <div class="segmented segmented--four">
                    <button type="button" :class="{ active: islandSplit.removeBg === 'auto' }" @click="islandSplit.removeBg = 'auto'">自动</button>
                    <button type="button" :class="{ active: islandSplit.removeBg === 'edge' }" @click="islandSplit.removeBg = 'edge'">边缘</button>
                    <button type="button" :class="{ active: islandSplit.removeBg === 'smart' }" @click="islandSplit.removeBg = 'smart'">智能边缘</button>
                    <button type="button" :class="{ active: islandSplit.removeBg === 'none' }" @click="islandSplit.removeBg = 'none'">不处理</button>
                  </div>
                  <div v-if="islandSplit.removeBg !== 'none'" class="cfg-field is-wide stacked">
                    <span>容差 <i>{{ islandSplit.tolerance }}</i></span>
                    <kit-slider :model-value="islandSplit.tolerance" min="0" max="255" step="1" @update:model-value="islandSplit.tolerance = $event"></kit-slider>
                  </div>
                  <div v-if="islandSplit.removeBg !== 'none'" class="cfg-field is-wide stacked">
                    <span>背景透明度 <i>{{ Math.round(islandSplit.bgOpacity * 100) }}%</i></span>
                    <kit-slider :model-value="islandSplit.bgOpacity" min="0" max="1" step=".01" @update:model-value="islandSplit.bgOpacity = $event"></kit-slider>
                  </div>
                  <p v-if="islandSplit.removeBg !== 'none'" class="island-note">100% 保留背景，0% 完全透明删除</p>
                  <button type="button" class="primary-btn" :disabled="islandBusy" @click="applyIslandCleanup">{{ islandBusy ? '处理中…' : '执行背景剔除' }}</button>
                  <p v-if="islandNotice" class="island-success">{{ islandNotice }}</p>
                </section>

                <section class="config-group island-section">
                  <div class="group-title">连接与过滤</div>
                  <div class="segmented segmented--two">
                    <button type="button" :class="{ active: islandSplit.connectivity === 4 }" @click="islandSplit.connectivity = 4">4 邻接</button>
                    <button type="button" :class="{ active: islandSplit.connectivity === 8 }" @click="islandSplit.connectivity = 8">8 邻接</button>
                  </div>
                  <div class="cfg-field is-wide stacked">
                    <span>过滤零散像素 <i>{{ islandSplit.minArea }}</i></span>
                    <kit-slider :model-value="islandSplit.minArea" min="0" max="50" step="1" @update:model-value="islandSplit.minArea = $event"></kit-slider>
                  </div>
                </section>

                <section class="config-group island-section">
                  <div class="group-title">画布设置</div>
                  <CanvasSettings :canvas="islandCanvas" :grid="islandGrid" @update-canvas="updateIslandCanvas" @update-grid="updateIslandGrid" />
                </section>
              </div>

              <section v-else class="config-group">
                <div class="group-title">画布设置</div>
                <CanvasSettings :canvas="cleanCanvas" :grid="cleanGrid" @update-canvas="updateCleanCanvas" @update-grid="updateCleanGrid" />
              </section>
              <section v-if="cleanupMode === 'edit'" class="config-group">
                <CleanupExport :width="cleanSize.width" :height="cleanSize.height" :source="cleanExportSource" :revision="cleanRevision" @download="downloadCleanImage" />
              </section>
            </template>

            <template v-else>
              <div class="parts-overview">
                <span>分割结果</span>
                <b>{{ parts.length }}</b>
                <span v-if="splitResult?.autoEdge" class="auto-chip">边缘去底</span>
              </div>

              <section class="config-group">
                <div class="group-title">背景移除</div>
                <div class="segmented segmented--four">
                  <button type="button" :class="{ active: splitConfig.removeBg === 'auto' }" @click="splitConfig.removeBg = 'auto'">自动</button>
                  <button type="button" :class="{ active: splitConfig.removeBg === 'edge' }" @click="splitConfig.removeBg = 'edge'">边缘</button>
                  <button type="button" :class="{ active: splitConfig.removeBg === 'smart' }" @click="splitConfig.removeBg = 'smart'">智能边缘</button>
                  <button type="button" :class="{ active: splitConfig.removeBg === 'none' }" @click="splitConfig.removeBg = 'none'">不处理</button>
                </div>
                <p v-if="splitConfig.removeBg === 'smart'" class="split-note">只清除与画布边缘连通的低复杂度背景，保护人物内部细节。</p>
                <div v-if="splitConfig.removeBg !== 'none'" class="cfg-field is-wide stacked">
                  <span>容差 <i>{{ splitConfig.tolerance }}</i></span>
                  <kit-slider :model-value="splitConfig.tolerance" min="0" max="255" step="1" @update:model-value="splitConfig.tolerance = $event"></kit-slider>
                </div>
                <div class="island-color-row">
                  <div class="island-color-head">
                    <span>叠加透明度</span>
                    <i>{{ Math.round(islandOpacity * 100) }}%</i>
                  </div>
                  <kit-slider class="island-opacity-slider" :model-value="islandOpacity" min="0" max="1" step=".01" @update:model-value="islandOpacity = $event"></kit-slider>
                  <button type="button" class="island-refresh-btn" title="重新随机孤岛颜色" :disabled="splitPending" @click="islandSeed += 1">
                    <span class="material-symbols-outlined">refresh</span>
                    <span>刷新颜色</span>
                  </button>
                </div>
              </section>

              <section class="config-group">
                <div class="group-title">连接与过滤</div>
                <div class="segmented segmented--two">
                  <button type="button" :class="{ active: splitConfig.connectivity === 4 }" @click="splitConfig.connectivity = 4">4 邻接</button>
                  <button type="button" :class="{ active: splitConfig.connectivity === 8 }" @click="splitConfig.connectivity = 8">8 邻接</button>
                </div>
                <div class="cfg-field is-wide stacked">
                  <span>过滤零散像素 <i>{{ splitConfig.minArea }}</i></span>
                  <kit-slider :model-value="splitConfig.minArea" min="0" max="50" step="1" @update:model-value="splitConfig.minArea = $event"></kit-slider>
                </div>
                <div class="switch-row">
                  <div><b>分离孤岛</b><small>关闭后整张图作为 1 个部件</small></div>
                  <kit-switch :model-value="splitConfig.splitIslands" @update:model-value="splitConfig.splitIslands = $event"></kit-switch>
                </div>
              </section>

              <section class="config-group">
                <div class="group-title">选中边框</div>
                <div class="setting-row">
                  <label>边框颜色</label>
                  <div class="setting-control">
                    <input :value="partFrame.color" type="color" class="mini-color" @input="partFrame.color = $event.target.value">
                    <span class="hex-value">{{ partFrame.color.toUpperCase() }}</span>
                  </div>
                </div>
                <div class="cfg-field is-wide stacked">
                  <span>边框粗细 <i>{{ partFrame.width }} px</i></span>
                  <kit-slider :model-value="partFrame.width" min="0" max="24" step="1" @update:model-value="partFrame.width = $event"></kit-slider>
                </div>
              </section>

              <div class="parts-head">
                <span>部件列表</span>
                <small>点击卡片居中预览</small>
              </div>
              <div class="parts-grid">
                <button
                  v-for="(part, index) in parts"
                  :key="part.id"
                  class="part-card"
                  :class="{ active: activePartId === part.id, selected: selectedPartIds.includes(part.id) }"
                  :data-part-id="part.id"
                  type="button"
                  @click="selectPart(part, true)"
                >
                  <span class="part-thumb"><img :src="part.dataUrl" :alt="`部件 ${index + 1}`" draggable="false"></span>
                  <span class="part-meta">
                    <b>#{{ String(index + 1).padStart(2, '0') }}</b>
                    <small>{{ part.width }} × {{ part.height }}</small>
                    <em>{{ part.area }} px</em>
                  </span>
                </button>
              </div>
            </template>
          </div>
        </aside>
      </div>

      <footer class="studio-foot">
        <div class="foot-info">
          <span class="foot-step">第 {{ step }} 步 / 共 3 步</span>
          <span>{{ step === 1 ? '左右预览同步缩放 · 参数自动刷新' : step === 2 ? '清理后的像素图会进入部件分割' : `已分割 ${parts.length} 个部件` }}</span>
        </div>
        <div class="foot-actions">
          <button class="ghost-btn" type="button" @click="$emit('close')">取消</button>
          <button v-if="step === 1" class="primary-btn" type="button" :disabled="busy || !pixelResult" @click="goStep(2)">
            下一步 · 手动清理
            <span class="material-symbols-outlined">arrow_forward</span>
          </button>
          <template v-else-if="step === 2">
            <button class="ghost-btn" type="button" @click="goStep(1)">返回上一步</button>
            <button class="primary-btn" type="button" :disabled="busy || !pixelResult" @click="goStep(3)">
            下一步 · 部件分割
            <span class="material-symbols-outlined">arrow_forward</span>
          </button>
          </template>
          <template v-else>
            <button class="ghost-btn" type="button" @click="goStep(2)">返回上一步</button>
            <button class="primary-btn" type="button" :disabled="busy || !parts.length" @click="confirm">
              导入 {{ parts.length }} 个部件
              <span class="material-symbols-outlined">check</span>
            </button>
          </template>
        </div>
      </footer>
    </section>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import CanvasStageLite from './CanvasStageLite.vue'
import CanvasSettings from './CanvasSettings.vue'
import CleanupExport from './CleanupExport.vue'
import { clamp, decodeDataUrl } from '../hooks/useImageUtils'
import { cropToContent, renderExport } from '../hooks/cleanExport'
import { PERFECT_PIXEL_PYTHON_DEFAULTS, PIXEL_DEFAULTS, SPLIT_DEFAULTS, convertPixels, splitPixels, tintedDataUrl } from '../hooks/usePixelProcessing'

const props = defineProps({ images: { type: Array, required: true } })
const emit = defineEmits(['close', 'assets'])

const step = ref(1)
const islandSeed = ref(1)
const islandOpacity = ref(1)
const islandNotice = ref('')
const cleanNotice = ref('')
const islandBusy = ref(false)
const cleanupMode = ref('edit')
const islandSplit = reactive({ ...SPLIT_DEFAULTS, bgOpacity: 0 })
const pixelConfig = reactive({
  ...PIXEL_DEFAULTS,
  ...PERFECT_PIXEL_PYTHON_DEFAULTS,
  ...(props.images[0]?.fromLibrary ? { algorithm: 'none' } : {})
})
const splitConfig = reactive({ ...SPLIT_DEFAULTS })
const pixelResult = ref(null)
const splitResult = ref(null)
const pixelPending = ref(false)
const splitPending = ref(false)
const error = ref('')
const view = ref({ x: 0, y: 0, scale: 1 })
const panning = ref(false)
const panStart = ref({ x: 0, y: 0, viewX: 0, viewY: 0 })
const previewPaneRef = ref(null)
const previewCanvasRef = ref(null)
const activePartId = ref(null)
const selectedPartIds = ref([])
const marquee = ref(null)
const spaceDown = ref(false)
let marqueeStart = null
const paintRef = ref(null)
const cleanBaseUrl = ref('')
const cleanedUrl = ref('')
const cleanKey = ref(0)
const cleanBrush = reactive({ size: 3, color: '#ffffff', mode: 'paint', tolerance: 32 })
const cleanCanvas = reactive({ background: '#ffffff', transparent: true, borderColor: '#c9f75a', borderWidth: 2 })
const cleanGrid = reactive({ smallVisible: false, smallColor: '#5b6470', smallOpacity: .12, largeVisible: false, largeColor: '#5b6470', largeOpacity: .26, largeEvery: 8 })
const islandCanvas = reactive({ background: '#000000', transparent: true, borderColor: '#c9f75a', borderWidth: 2 })
const islandGrid = reactive({ smallVisible: false, smallColor: '#5b6470', smallOpacity: .12, largeVisible: false, largeColor: '#5b6470', largeOpacity: .26, largeEvery: 8 })
const cleanHistory = reactive({ canUndo: false, canRedo: false })
const cleanRevision = ref(0)
const partFrame = reactive({ width: 2, color: '#c9f75a' })
const downsampleOptions = [
  { label: '最近邻（最硬边）', value: 'nearest' },
  { label: '区域平均', value: 'area' },
  { label: '双线性', value: 'bilinear' },
  { label: '双三次', value: 'bicubic' }
]
const upsampleOptions = [
  { label: '最近邻', value: 'nearest' },
  { label: '双线性', value: 'bilinear' }
]
const paletteOptions = [
  { label: '自适应（保留主要颜色）', value: 'adaptive' },
  { label: '固定 RGB 分级', value: 'fixed' },
  { label: '灰度', value: 'grayscale' }
]
const algorithmOptions = [
  { label: '不处理（保持原样）', value: 'none' },
  { label: '标准像素化', value: 'standard' },
  { label: 'Perfect Pixel 网格检测', value: 'perfect' },
  { label: 'Perfect Pixel V2', value: 'perfectPython' }
]
const perfectSampleOptions = [
  { label: '中心采样', value: 'center' },
  { label: '中位数采样', value: 'median' },
  { label: '多数色采样', value: 'majority' }
]

const sourceUrl = computed(() => props.images[0]?.dataUrl || '')
const firstImageName = computed(() => props.images[0]?.name || '未命名图片')
const parts = computed(() => splitResult.value?.parts || [])
const busy = computed(() => pixelPending.value || splitPending.value)
const cleanSource = computed(() => cleanBaseUrl.value || pixelResult.value?.dataUrl || '')
const islandPreview = ref('')
let islandTimer = 0
let islandToken = 0
const currentProtectionMask = () => {
  const selection = paintRef.value?.getSelectionMask?.()
  return selection?.mask?.length ? selection.mask : null
}
const updateIslandSource = async () => {
  if (cleanupMode.value !== 'island') return
  const token = ++islandToken
  try {
    const source = cleanExportSource.value
    if (!source) return
    const result = await tintedDataUrl(source, { ...islandSplit, seed: islandSeed.value, opacity: islandOpacity.value, protectMask: currentProtectionMask() })
    if (token === islandToken) islandPreview.value = result
  } catch {
    if (token === islandToken) islandPreview.value = ''
  }
}
const scheduleIslandPreview = () => {
  window.clearTimeout(islandTimer)
  islandTimer = window.setTimeout(updateIslandSource, 160)
}
const handleCleanHistory = event => {
  Object.assign(cleanHistory, event)
  cleanRevision.value += 1
  measureCleanSize()
}
const handleCleanSelectionChange = () => {
  if (cleanupMode.value === 'island') scheduleIslandPreview()
}
const handleCleanContentChange = () => {
  measureCleanSize()
  if (cleanupMode.value === 'island') scheduleIslandPreview()
}
watch(cleanupMode, value => {
  if (value === 'island') scheduleIslandPreview()
  else islandPreview.value = ''
})
watch([islandSeed, islandOpacity, islandSplit], scheduleIslandPreview, { deep: true })
watch(cleanRevision, () => {
  if (cleanupMode.value === 'island') scheduleIslandPreview()
})
const cleanExportSource = computed(() => paintRef.value?.getDataUrl() || cleanSource.value)
const cleanSize = ref({ width: 0, height: 0 })
const measureCleanSize = () => {
  const size = paintRef.value?.getContentSize?.()
  if (size?.width && size?.height) {
    cleanSize.value = { width: size.width, height: size.height }
    return
  }
  cleanSize.value = { width: pixelResult.value?.width || 0, height: pixelResult.value?.height || 0 }
}
const cleanDirty = computed(() => cleanHistory.canUndo || cleanHistory.canRedo)
const zoomLabel = computed(() => `${Math.round(view.value.scale * 100)}%`)
const zoomPercent = computed(() => Math.round(Number(view.value?.scale || 1) * 100))
const viewStyle = computed(() => ({
  transform: `translate(${Number(view.value?.x) || 0}px, ${Number(view.value?.y) || 0}px) scale(${Number(view.value?.scale) || 1})`
}))
const palettePreview = computed(() => (pixelResult.value?.palette || []).slice(0, 24))
const focusedPart = computed(() => {
  const part = parts.value.find(item => item.id === activePartId.value)
  if (!part || !splitResult.value) return null
  if (![part.x, part.y, part.width, part.height].every(value => Number.isFinite(value))) return null
  const scale = Number(view.value?.scale) || 1
  const offsetX = Number(view.value?.x) || 0
  const offsetY = Number(view.value?.y) || 0
  return {
    left: offsetX + Number(part.x) * scale,
    top: offsetY + Number(part.y) * scale,
    width: Number(part.width) * scale,
    height: Number(part.height) * scale,
    borderWidth: Math.max(0, Number(partFrame.width) || 0),
    part
  }
})
const partScreenRect = part => {
  const scale = Number(view.value?.scale) || 1
  return {
    left: (Number(view.value?.x) || 0) + Number(part.x) * scale,
    top: (Number(view.value?.y) || 0) + Number(part.y) * scale,
    width: Number(part.width) * scale,
    height: Number(part.height) * scale
  }
}
const hitPart = point => {
  const scale = Number(view.value?.scale) || 1
  const worldX = (point.x - (Number(view.value?.x) || 0)) / scale
  const worldY = (point.y - (Number(view.value?.y) || 0)) / scale
  let hit = null
  for (const part of parts.value) {
    if (worldX < part.x || worldX > part.x + part.width) continue
    if (worldY < part.y || worldY > part.y + part.height) continue
    if (!hit || part.area < hit.area) hit = part
  }
  return hit
}
const selectPart = (part, focus = false) => {
  activePartId.value = part.id
  selectedPartIds.value = [part.id]
  if (focus) focusPart(part)
}
const scrollPartIntoView = id => {
  const card = document.querySelector(`[data-part-id="${id}"]`)
  card?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
const isSelectionMode = computed(() => cleanBrush.mode.startsWith('select-'))
const modeBadgeText = computed(() => {
  const prefix = cleanupMode.value === 'island' ? '孤岛 · ' : ''
  if (cleanBrush.mode === 'erase') return `${prefix}擦除`
  if (cleanBrush.mode === 'select-rect') return `${prefix}矩形选区`
  if (cleanBrush.mode === 'select-wand') return `${prefix}魔棒选区`
  if (cleanBrush.mode === 'picker') return `${prefix}吸管`
  return `${prefix}绘制`
})
const brushTipText = computed(() => {
  if (cleanBrush.mode === 'select-rect') return '拖拽框选 · Shift 加选 / Ctrl 减选'
  if (cleanBrush.mode === 'select-wand') return `拖拽连续选中同色区域 · 容差 ${cleanBrush.tolerance}`
  if (cleanBrush.mode === 'picker') return '点击吸取颜色 · 自动切回绘制'
  if (cleanBrush.mode === 'erase') return `擦除 · ${cleanBrush.size} px`
  return `绘制 · ${cleanBrush.size} px`
})

let pixelTimer = 0
let pixelToken = 0
let splitToken = 0
let fitNextPixelRender = true
let previewImage = null
let previewImageUrl = ''
let previewObserver = null

const drawPreview = () => {
  const pane = previewPaneRef.value
  const canvas = previewCanvasRef.value
  if (!pane || !canvas) return
  const dpr = window.devicePixelRatio || 1
  const width = Math.max(1, Math.round(pane.clientWidth))
  const height = Math.max(1, Math.round(pane.clientHeight))
  const pixelWidth = Math.max(1, Math.round(width * dpr))
  const pixelHeight = Math.max(1, Math.round(height * dpr))
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }
  const context = canvas.getContext('2d')
  if (!context) return
  context.setTransform(dpr, 0, 0, dpr, 0, 0)
  context.clearRect(0, 0, width, height)
  if (previewImage?.naturalWidth) {
    const scale = Number(view.value?.scale) || 1
    context.imageSmoothingEnabled = false
    context.drawImage(
      previewImage,
      Number(view.value?.x) || 0,
      Number(view.value?.y) || 0,
      previewImage.naturalWidth * scale,
      previewImage.naturalHeight * scale
    )
  }
  const borderWidth = Math.max(0, Number(partFrame.width) || 0)
  if (borderWidth > 0) {
    const ids = new Set(selectedPartIds.value)
    const selected = ids.size
      ? parts.value.filter(part => ids.has(part.id))
      : (focusedPart.value ? [focusedPart.value.part] : [])
    const half = borderWidth / 2
    context.strokeStyle = partFrame.color
    context.lineWidth = borderWidth
    for (const part of selected) {
      const rect = partScreenRect(part)
      context.strokeRect(rect.left - half, rect.top - half, rect.width + borderWidth, rect.height + borderWidth)
    }
  }
  if (marquee.value) {
    const box = marquee.value
    context.save()
    context.fillStyle = 'rgba(201,247,90,.12)'
    context.strokeStyle = '#c9f75a'
    context.lineWidth = 1
    context.setLineDash([4, 3])
    context.fillRect(box.x, box.y, box.width, box.height)
    context.strokeRect(box.x, box.y, box.width, box.height)
    context.restore()
  }
}

const loadPreviewImage = () => {
  const url = splitResult.value?.previewUrl || ''
  if (!url) {
    previewImage = null
    previewImageUrl = ''
    drawPreview()
    return
  }
  if (url === previewImageUrl) return
  previewImageUrl = url
  const image = new Image()
  image.onload = () => {
    if (previewImageUrl !== url) return
    previewImage = image
    drawPreview()
  }
  image.src = url
}

const observePreviewPane = () => {
  previewObserver?.disconnect()
  previewObserver = null
  const pane = previewPaneRef.value
  if (!pane || typeof ResizeObserver === 'undefined') return
  previewObserver = new ResizeObserver(() => drawPreview())
  previewObserver.observe(pane)
}

const renderPixels = async () => {
  if (!sourceUrl.value) return
  const token = ++pixelToken
  const shouldFit = fitNextPixelRender
  fitNextPixelRender = false
  pixelPending.value = true
  error.value = ''
  try {
    const result = await convertPixels(sourceUrl.value, { ...pixelConfig })
    if (token !== pixelToken) return
    pixelResult.value = result
    splitResult.value = null
    activePartId.value = null
    selectedPartIds.value = []
    cleanedUrl.value = ''
    cleanBaseUrl.value = ''
    cleanHistory.canUndo = false
    cleanHistory.canRedo = false
    if (shouldFit) view.value = { x: 0, y: 0, scale: 1 }
    if (step.value === 1) {
      if (shouldFit) await fitImage()
    } else if (step.value === 3) {
      await renderSplit()
      if (shouldFit) await fitImage()
    }
  } catch (reason) {
    if (token !== pixelToken) return
    if (shouldFit) fitNextPixelRender = true
    pixelResult.value = null
    splitResult.value = null
    error.value = reason?.message || '像素化失败'
  } finally {
    if (token === pixelToken) pixelPending.value = false
  }
}

const renderSplit = async () => {
  const pixel = pixelResult.value
  if (!pixel) return
  const token = ++splitToken
  splitPending.value = true
  error.value = ''
  try {
      const result = await splitPixels(cleanedUrl.value || pixel.dataUrl, {
        ...splitConfig,
        seed: islandSeed.value,
        opacity: islandOpacity.value
      })
    if (token !== splitToken) return
    splitResult.value = result
    activePartId.value = result.parts[0]?.id || null
    selectedPartIds.value = activePartId.value ? [activePartId.value] : []
  } catch (reason) {
    if (token !== splitToken) return
    splitResult.value = null
    error.value = reason?.message || '部件分割失败'
  } finally {
    if (token === splitToken) splitPending.value = false
  }
}

const schedulePixels = () => {
  clearTimeout(pixelTimer)
  pixelTimer = setTimeout(renderPixels, 220)
}

const scheduleSplit = () => {
  clearTimeout(pixelTimer)
  pixelTimer = setTimeout(renderSplit, 220)
}

watch(sourceUrl, () => {
  step.value = 1
  view.value = { x: 0, y: 0, scale: 1 }
  fitNextPixelRender = true
  activePartId.value = null
  selectedPartIds.value = []
  cleanedUrl.value = ''
  cleanBaseUrl.value = ''
  cleanHistory.canUndo = false
  cleanHistory.canRedo = false
  schedulePixels()
}, { immediate: true })

watch(pixelConfig, schedulePixels, { deep: true })
watch([splitConfig, islandSeed, islandOpacity], () => {
  if (step.value === 3) scheduleSplit()
}, { deep: true })
watch(splitResult, () => {
  loadPreviewImage()
  drawPreview()
}, { flush: 'post' })
watch(view, drawPreview, { deep: true, flush: 'post' })
watch(partFrame, drawPreview, { deep: true, flush: 'post' })
watch(activePartId, drawPreview, { flush: 'post' })
watch(selectedPartIds, drawPreview, { deep: true, flush: 'post' })
watch(marquee, drawPreview, { deep: true, flush: 'post' })
watch(step, async () => {
  await nextTick()
  if (step.value !== 3) return
  observePreviewPane()
  drawPreview()
})

const resetPixelConfig = () => {
  Object.assign(pixelConfig, PIXEL_DEFAULTS)
}

const resetSplitConfig = () => {
  Object.assign(splitConfig, SPLIT_DEFAULTS)
}

const resetClean = () => {
  paintRef.value?.reset()
  window.setTimeout(measureCleanSize, 0)
}
const updateCleanCanvas = patch => Object.assign(cleanCanvas, patch)
const updateCleanGrid = patch => Object.assign(cleanGrid, patch)
const updateIslandCanvas = patch => Object.assign(islandCanvas, patch)
const updateIslandGrid = patch => Object.assign(islandGrid, patch)
const applyIslandCleanup = async () => {
  const source = paintRef.value?.getDataUrl() || cleanSource.value
  if (!source) return
  islandBusy.value = true
  try {
    const result = await splitPixels(source, { ...islandSplit, splitIslands: false, seed: islandSeed.value, opacity: 1, protectMask: currentProtectionMask() })
    await paintRef.value?.replaceSource(result.dataUrl)
    await nextTick()
    measureCleanSize()
    scheduleIslandPreview()
    islandNotice.value = '背景已处理，点击右上角“应用”保存'
  } catch (reason) {
    error.value = reason?.message || '背景剔除失败'
  } finally {
    islandBusy.value = false
  }
}
const applyIsland = () => {
  const dataUrl = paintRef.value?.getDataUrl()
  if (!dataUrl) return
  cleanBaseUrl.value = dataUrl
  islandNotice.value = ''
  cleanNotice.value = '已应用到画布'
  window.setTimeout(() => { cleanNotice.value = '' }, 2200)
  cleanupMode.value = 'edit'
  window.setTimeout(measureCleanSize, 0)
}
const discardIsland = () => {
  paintRef.value?.reset()
  cleanupMode.value = 'edit'
}
const downloadCleanImage = async ({ width, height, background = null }) => {
  const sourceWidth = Number(cleanSize.value?.width) || 0
  const sourceHeight = Number(cleanSize.value?.height) || 0
  if (!sourceWidth || !sourceHeight || !width || !height) return
  const dataUrl = paintRef.value?.getDataUrl() || cleanSource.value
  if (!dataUrl) return
  const baseName = (props.images[0]?.name || 'pixel').replace(/\.[^.]+$/, '')
  const sameSize = width === sourceWidth && height === sourceHeight
  const fileName = sameSize && !background
    ? `${baseName}-pixel.png`
    : `${baseName}-pixel-${width}x${height}.png`
  const source = await decodeDataUrl(dataUrl)
  const rect = paintRef.value?.getContentRect?.()
  const cropped = rect
    ? cropToContent(source, { bounds: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) } })
    : cropToContent(source)
  if (!cropped) return
  const canvas = renderExport(cropped, { width, height, background })
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) return
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const goStep = async nextStep => {
  if (nextStep === 1) {
    step.value = 1
    view.value = { x: 0, y: 0, scale: 1 }
    await fitImage()
    return
  }
  if (!pixelResult.value || busy.value) return
  if (nextStep === 2) {
    if (step.value === 3 && cleanedUrl.value) cleanBaseUrl.value = cleanedUrl.value
    else if (step.value === 1) cleanBaseUrl.value = pixelResult.value.dataUrl
    if (!cleanBaseUrl.value) cleanBaseUrl.value = pixelResult.value.dataUrl
    step.value = 2
    cleanKey.value += 1
    cleanHistory.canUndo = false
    cleanHistory.canRedo = false
    view.value = { x: 0, y: 0, scale: 1 }
    await nextTick()
    window.setTimeout(measureCleanSize, 0)
    return
  }
  if (nextStep === 3) {
    const exported = paintRef.value?.exportDataUrl()
    if (exported) cleanedUrl.value = exported
    if (!cleanedUrl.value) cleanedUrl.value = pixelResult.value.dataUrl
    step.value = 3
    view.value = { x: 0, y: 0, scale: 1 }
    await renderSplit()
    activePartId.value = parts.value[0]?.id || null
    selectedPartIds.value = activePartId.value ? [activePartId.value] : []
    await fitImage()
  }
}

const startPan = event => {
  if (event.button !== 0) return
  panning.value = true
  panStart.value = { x: event.clientX, y: event.clientY, viewX: view.value.x, viewY: view.value.y }
  event.currentTarget.setPointerCapture?.(event.pointerId)
}

const pan = event => {
  if (!panning.value) return
  view.value = { ...view.value, x: panStart.value.viewX + event.clientX - panStart.value.x, y: panStart.value.viewY + event.clientY - panStart.value.y }
}

const endPan = () => { panning.value = false }

const panePoint = event => {
  const rect = previewPaneRef.value?.getBoundingClientRect()
  if (!rect) return { x: 0, y: 0 }
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

const startPanePointer = event => {
  const pane = previewPaneRef.value
  if (!pane) return
  const point = panePoint(event)
  if (event.button === 1 || event.button === 2 || spaceDown.value) {
    panning.value = true
    panStart.value = { x: event.clientX, y: event.clientY, viewX: view.value.x, viewY: view.value.y }
    pane.setPointerCapture?.(event.pointerId)
    event.preventDefault()
    return
  }
  if (event.button !== 0) return
  marqueeStart = { ...point, clientX: event.clientX, clientY: event.clientY }
  marquee.value = { x: point.x, y: point.y, width: 0, height: 0, moved: false }
  pane.setPointerCapture?.(event.pointerId)
  event.preventDefault()
}

const movePanePointer = event => {
  if (panning.value) {
    view.value = { ...view.value, x: panStart.value.viewX + event.clientX - panStart.value.x, y: panStart.value.viewY + event.clientY - panStart.value.y }
    return
  }
  if (!marquee.value || !marqueeStart) return
  const point = panePoint(event)
  const dx = point.x - marqueeStart.x
  const dy = point.y - marqueeStart.y
  marquee.value = {
    x: Math.min(marqueeStart.x, point.x),
    y: Math.min(marqueeStart.y, point.y),
    width: Math.abs(dx),
    height: Math.abs(dy),
    moved: marquee.value.moved || Math.abs(dx) + Math.abs(dy) > 3
  }
}

const endPanePointer = event => {
  const pane = previewPaneRef.value
  if (pane?.hasPointerCapture?.(event.pointerId)) pane.releasePointerCapture(event.pointerId)
  if (panning.value) {
    panning.value = false
    return
  }
  const box = marquee.value
  const start = marqueeStart
  marquee.value = null
  marqueeStart = null
  if (!box || !start) return
  if (!box.moved) {
    const hit = hitPart(panePoint(event))
    activePartId.value = hit?.id || null
    selectedPartIds.value = hit ? [hit.id] : []
    if (hit) nextTick(() => scrollPartIntoView(hit.id))
    return
  }
  const hits = parts.value.filter(part => {
    const rect = partScreenRect(part)
    return rect.left < box.x + box.width
      && rect.left + rect.width > box.x
      && rect.top < box.y + box.height
      && rect.top + rect.height > box.y
  })
  selectedPartIds.value = hits.map(part => part.id)
  activePartId.value = hits[0]?.id || null
  if (hits[0]) nextTick(() => scrollPartIntoView(hits[0].id))
}

const zoom = event => {
  const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12
  const pane = event.currentTarget
  const rect = pane.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const currentScale = Number.isFinite(view.value?.scale) ? view.value.scale : 1
  const currentX = Number.isFinite(view.value?.x) ? view.value.x : 0
  const currentY = Number.isFinite(view.value?.y) ? view.value.y : 0
  const pointerX = event.clientX - rect.left
  const pointerY = event.clientY - rect.top
  const worldX = (pointerX - currentX) / currentScale
  const worldY = (pointerY - currentY) / currentScale
  const scale = clamp(currentScale * factor, .2, 40)
  view.value = { x: pointerX - worldX * scale, y: pointerY - worldY * scale, scale }
}

const fitImage = async () => {
  await nextTick()
  if (step.value === 3) {
    const pane = previewPaneRef.value
    const width = Number(splitResult.value?.width) || 0
    const height = Number(splitResult.value?.height) || 0
    if (!pane || !width || !height) return
    const rect = pane.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const scale = Math.min((rect.width * .86) / width, (rect.height * .86) / height)
    view.value = { x: rect.width / 2 - width * scale / 2, y: rect.height / 2 - height * scale / 2, scale }
    return
  }
  const pane = document.querySelectorAll('.pane-canvas')[step.value - 1]
  const image = pane?.querySelector('img')
  if (!pane || !image) return
  if (!image.complete || !image.naturalWidth) {
    await new Promise(resolve => { image.onload = resolve; image.onerror = resolve })
  }
  const rect = pane.getBoundingClientRect()
  if (!rect.width || !rect.height || !image.naturalWidth || !image.naturalHeight) return
  const scale = Math.min((rect.width * .86) / image.naturalWidth, (rect.height * .86) / image.naturalHeight)
  view.value = { x: rect.width / 2 - image.naturalWidth * scale / 2, y: rect.height / 2 - image.naturalHeight * scale / 2, scale }
}

const focusPart = async part => {
  activePartId.value = part.id
  await nextTick()
  const pane = previewPaneRef.value
  if (!pane) return
  const rect = pane.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const previewWidth = Math.max(1, part.width)
  const previewHeight = Math.max(1, part.height)
  const fitScale = Math.min((rect.width * .76) / previewWidth, (rect.height * .76) / previewHeight)
  const scale = Number.isFinite(fitScale) ? clamp(fitScale, .2, 40) : 1
  const centerX = Number(part.x) + previewWidth / 2
  const centerY = Number(part.y) + previewHeight / 2
  const baseX = rect.width / 2
  const baseY = rect.height / 2
  view.value = {
    x: baseX - centerX * scale,
    y: baseY - centerY * scale,
    scale
  }
}

const confirm = async () => {
  if (!parts.value.length || busy.value) return
  pixelPending.value = true
  error.value = ''
  try {
    const assets = []
    for (const [imageIndex, image] of props.images.entries()) {
      const pixel = await convertPixels(image.dataUrl, { ...pixelConfig })
      const splitSource = imageIndex === 0 && cleanedUrl.value ? cleanedUrl.value : pixel.dataUrl
      const split = await splitPixels(splitSource, { ...splitConfig })
      const baseName = (image.name || '图片').replace(/\.[^.]+$/, '')
      split.parts.forEach((part, index) => {
        assets.push({
          id: Date.now() + assets.length + index,
          name: split.parts.length === 1
            ? baseName
            : `${baseName} · 部件 ${String(index + 1).padStart(2, '0')}`,
          dataUrl: part.dataUrl,
          width: part.width,
          height: part.height,
          componentCount: split.parts.length,
          sourceName: image.name || ''
        })
      })
    }
    emit('assets', assets)
    emit('close')
  } catch (reason) {
    error.value = reason?.message || '处理失败'
  } finally {
    pixelPending.value = false
  }
}

const handleStudioKey = event => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')) return
  if (event.code === 'Backquote' && step.value === 2) {
    event.preventDefault()
    cleanupMode.value = cleanupMode.value === 'island' ? 'edit' : 'island'
    return
  }
  if (event.key === 'Escape' && paintRef.value?.confirmFloating()) {
    event.preventDefault()
    return
  }
  if (event.code === 'Space' && step.value === 3) {
    spaceDown.value = true
    event.preventDefault()
    return
  }
  if (event.key.toLowerCase() === 'r') {
    event.preventDefault()
    if (step.value === 2) paintRef.value?.fitView()
    else fitImage()
    return
  }
  if (event.key.toLowerCase() === 'f' && step.value === 2) {
    event.preventDefault()
    paintRef.value?.focusSelected()
    return
  }
  if (event.key.toLowerCase() === 'f' && step.value === 3 && focusedPart.value) {
    event.preventDefault()
    focusPart(focusedPart.value.part)
    return
  }
  if (step.value !== 2) return
  const mod = event.ctrlKey || event.metaKey
  const key = event.key.toLowerCase()
  if (mod && key === 'z') {
    event.preventDefault()
    event.shiftKey ? paintRef.value?.redo() : paintRef.value?.undo()
  } else if (mod && key === 'c') {
    event.preventDefault()
    paintRef.value?.copySelection()
  } else if (mod && key === 'v') {
    event.preventDefault()
    paintRef.value?.pasteSelection()
  } else if (mod && key === 'y') {
    event.preventDefault()
    paintRef.value?.redo()
  } else if (mod && key === 'i') {
    event.preventDefault()
    paintRef.value?.invertSelection()
  } else if (mod && key === 'd') {
    event.preventDefault()
    paintRef.value?.clearSelection()
  } else if (!mod && key === 'e') {
    event.preventDefault()
    cleanBrush.mode = cleanBrush.mode === 'erase' ? 'paint' : 'erase'
  } else if (!mod && key === 'w') {
    event.preventDefault()
    cleanBrush.mode = cleanBrush.mode === 'select-rect' ? 'select-wand' : 'select-rect'
  } else if (!mod && key === 'm') {
    event.preventDefault()
    cleanBrush.mode = 'select-rect'
  } else if (!mod && key === 'q') {
    event.preventDefault()
    cleanBrush.mode = 'paint'
  } else if (!mod && key === 'd') {
    event.preventDefault()
    cleanBrush.mode = cleanBrush.mode === 'picker' ? 'paint' : 'picker'
  } else if (!mod && (key === '[' || key === ']')) {
    event.preventDefault()
    cleanBrush.size = clamp(cleanBrush.size + (key === ']' ? 1 : -1), 1, 64)
  } else if (event.altKey && event.key === 'Backspace') {
    event.preventDefault()
    paintRef.value?.fillSelection()
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    paintRef.value?.deleteSelection()
  }
}

const handleStudioKeyUp = event => {
  if (event.code === 'Space') spaceDown.value = false
}

window.addEventListener('keydown', handleStudioKey)
window.addEventListener('keyup', handleStudioKeyUp)

onMounted(() => {
  observePreviewPane()
  drawPreview()
})

onBeforeUnmount(() => {
  clearTimeout(pixelTimer)
  clearTimeout(islandTimer)
  previewObserver?.disconnect()
  window.removeEventListener('keydown', handleStudioKey)
  window.removeEventListener('keyup', handleStudioKeyUp)
})
</script>

<style scoped>
.studio-host{
  position:fixed;inset:0;z-index:120;
  display:flex;align-items:center;justify-content:center;
  padding:16px;
  background:rgba(24,23,20,.5);
  animation:fade-in .16s ease both;
}
@keyframes fade-in{from{opacity:0}to{opacity:1}}
.studio{
  width:min(1640px,95vw);height:min(940px,94vh);
  display:grid;grid-template-rows:52px minmax(0,1fr) 52px;
  overflow:hidden;
  border-radius:10px;
  border:1px solid rgba(255,255,255,.7);
  background:var(--surface-container-lowest,#fffefa);
  box-shadow:0 30px 80px rgba(18,17,14,.34);
}

.studio-head{
  display:flex;align-items:center;gap:12px;
  padding:0 10px 0 16px;
  border-bottom:1px solid var(--outline-variant,#ddd8cd);
  background:var(--surface-container-lowest,#fffefa);
}
.studio-id{min-width:0;flex:1;display:flex;flex-direction:column;justify-content:center;gap:1px}
.studio-eyebrow{font-family:var(--font-mono);font-size:7px;letter-spacing:.18em;color:#a49d90}
.studio-title-line{display:flex;align-items:center;gap:8px;min-width:0}
.studio-title-line h2{margin:0;font-size:15px;line-height:1.2;font-weight:600;letter-spacing:-.02em;color:var(--primary,#15171a);white-space:nowrap}
.file-chip{padding:2px 6px;border-radius:4px;background:var(--surface-container-low,#f3f0e9);color:#7f796c;font-size:8px;white-space:nowrap}
.studio-id p{margin:0;font-size:9px;line-height:1.2;color:#9c9588;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

.step-switch{display:flex;align-items:center;gap:4px;padding:3px;border-radius:7px;background:var(--surface-container-low,#f3f0e9);border:1px solid var(--outline-variant,#ddd8cd)}
.step-switch button{
  display:inline-flex;align-items:center;gap:5px;
  height:26px;padding:0 9px;
  border-radius:4px;
  color:#857f72;font-size:10px;font-weight:600;
  transition:background var(--transition-fast),color var(--transition-fast);
}
.step-switch button b{font-family:var(--font-mono);font-size:8px;color:#aca596;font-weight:500}
.step-switch button.active{background:var(--primary,#15171a);color:#fff}
.step-switch button.active b{color:var(--accent,#c9f75a)}
.step-switch button:disabled{opacity:.4;cursor:not-allowed}
.step-arrow{font-size:12px;color:#b4ad9f}
.close-btn{width:26px;height:26px;border-radius:5px;display:grid;place-items:center;color:#857f72;transition:background var(--transition-fast),color var(--transition-fast)}
.close-btn:hover{background:var(--surface-container,#eae6dd);color:var(--primary,#15171a)}
.close-btn .material-symbols-outlined{font-size:16px}

.studio-body{min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 342px}
.studio-stage{
  position:relative;min-width:0;min-height:0;
  padding:8px;
  background-color:#e8e4db;
  background-image:radial-gradient(circle at 1px 1px,rgba(78,72,60,.15) 1px,transparent 0);
  background-size:16px 16px;
}
 .compare{height:100%;display:grid;grid-template-columns:1fr 1fr;gap:8px;min-height:0}
.clean-stage{position:relative;height:100%;min-height:0;display:flex}
.clean-mode-switch{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:8px 0 10px;padding:3px;border-radius:7px;background:#efebe2;border:1px solid #e2ddd1}
.clean-mode-switch button{display:flex;align-items:center;justify-content:center;gap:4px;height:26px;border-radius:5px;font-size:10px;color:#777267}
.clean-mode-switch button .material-symbols-outlined{font-size:13px}
.clean-mode-switch button kbd{font:8px var(--font-mono);color:#9c9588;padding:0 3px;border-radius:3px;background:rgba(0,0,0,.05)}
.clean-mode-switch button.active{background:#fff;color:var(--primary,#15171a);box-shadow:0 1px 3px rgba(40,36,26,.12)}
.clean-mode-switch button.active kbd{background:rgba(201,247,90,.35);color:#58691f}
.island-actions{display:flex;align-items:center;gap:8px;margin-bottom:6px}
.island-color-row{display:flex;flex-direction:column;gap:5px}
.island-color-head{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;font-size:10px;color:#5f635f}
.island-color-head i{font:9px var(--font-mono);font-style:normal;color:#6d716d}
.island-opacity-slider{width:100%;display:block}
.island-refresh-btn{display:flex;align-items:center;justify-content:center;gap:5px;width:100%;height:29px;padding:0 8px;border-radius:6px;border:1px solid #ddd7cb;background:#fff;color:#6d716d;font-size:9px;font-weight:500}
.island-refresh-btn:hover{background:#f0ece2;color:#15171a}
.island-refresh-btn .material-symbols-outlined{font-size:14px}
.island-config-panel{margin-top:8px;padding:8px;border:1px solid #b7d36a;border-radius:8px;background:#f5f9ea;box-shadow:0 0 0 1px rgba(183,211,106,.18) inset}
.island-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 2px 8px;border-bottom:1px solid #dfe9c6;margin-bottom:4px}
.island-panel-copy{display:flex;flex-direction:column;gap:1px}
.island-panel-copy b{font-size:11px;font-weight:600;color:#44571a}
.island-panel-copy span{font-size:8px;color:#8a966a}
.island-panel-actions{display:flex;align-items:center;gap:5px}
.island-panel-actions .primary-btn,.island-panel-actions .ghost-btn{height:24px;padding:0 10px;font-size:9px}
.island-section{background:transparent;border:0;border-radius:0;padding:7px 2px}
.island-section + .island-section{border-top:1px dashed #dfe9c6}
.island-section .group-title{color:#4f641d;font-weight:600}
.island-note{margin:1px 0 6px;font-size:8px;color:#8a956d;line-height:1.4}
.island-success{margin:6px 0 0;padding:4px 6px;border-radius:4px;background:#e7f3c8;color:#4a6018;font-size:8px;line-height:1.4}
.clean-head .is-notice{color:#5e7a1f;font-weight:600}
.hover-color-panel{
  position:absolute;right:10px;top:10px;z-index:8;
  display:flex;align-items:center;gap:7px;
  height:34px;padding:0 8px;
  border-radius:6px;
  border:1px solid var(--outline-variant,#ddd8cd);
  background:rgba(255,254,250,.94);
  box-shadow:0 6px 18px rgba(40,36,26,.1);
}
.hover-color-panel .hover-swatch{width:18px;height:18px;flex-shrink:0;border-radius:4px;border:1px solid rgba(0,0,0,.18);box-shadow:inset 0 0 0 1px rgba(255,255,255,.5)}
.hover-color-panel .hover-copy{display:flex;flex-direction:column;gap:1px}
.hover-color-panel .hover-copy span{font-size:7px;color:#989184;line-height:1}
.hover-color-panel .hover-copy b{font-family:var(--font-mono);font-size:9px;font-weight:500;color:#3f423c;line-height:1}
.preview-single{height:100%;min-height:0;display:flex}
.preview-single .pane{flex:1}
.preview-pane{width:100%}
.preview-pane .pane-canvas{width:100%;height:100%}

.pane{
  margin:0;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;
  border-radius:8px;border:1px solid rgba(255,255,255,.12);background:#0b0c0f;
  box-shadow:0 14px 34px rgba(34,30,23,.16);
}
.pane-head{display:flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-bottom:1px solid rgba(255,255,255,.07);background:rgba(18,20,24,.94);color:#a3a9b2;font-size:9px}
.pane-title{display:flex;align-items:center;gap:6px;font-weight:600;color:#e7e9ec}
.pane-dot{width:5px;height:5px;border-radius:50%;background:#6f7681}
.pane-dot.is-accent{background:var(--accent,#c9f75a);box-shadow:0 0 0 2px rgba(201,247,90,.16)}
.pane-badge{padding:2px 5px;border-radius:3px;background:rgba(201,247,90,.13);color:#d9ff84;font-family:var(--font-mono);font-size:8px}
.pane-zoom{margin-left:auto;padding:2px 5px;border-radius:3px;background:rgba(255,255,255,.07);color:#bec4cc;font-family:var(--font-mono);font-size:8px;font-variant-numeric:tabular-nums}
.pane-badge + .pane-zoom{margin-left:0}
.pane-canvas{position:relative;flex:1;min-height:0;overflow:hidden;cursor:grab;touch-action:none;background-color:#0a0b0e;
  background-image:linear-gradient(45deg,#13161b 25%,transparent 25%),linear-gradient(-45deg,#13161b 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#13161b 75%),linear-gradient(-45deg,transparent 75%,#13161b 75%);
  background-size:18px 18px;background-position:0 0,0 9px,9px -9px,-9px 0;
}
.pane-canvas:active{cursor:grabbing}
.view{position:absolute;left:0;top:0;transform-origin:0 0}
.view img{display:block;width:auto;height:auto;max-width:none;max-height:none;pointer-events:none;user-select:none}
.pixelated{image-rendering:pixelated}
.preview-canvas{position:absolute;inset:0;display:block;width:100%;height:100%}
.pane-hint{position:absolute;left:9px;bottom:8px;padding:3px 6px;border-radius:3px;background:rgba(8,10,13,.76);border:1px solid rgba(255,255,255,.08);color:#8d949d;font-size:8px;pointer-events:none}
.pane-busy{position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;gap:8px;background:rgba(8,10,14,.55);color:#d7dae0;font-size:9px}
.spinner{width:14px;height:14px;border-radius:50%;border:2px solid rgba(255,255,255,.18);border-top-color:var(--accent,#c9f75a);animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.error-banner{
  position:absolute;left:18px;right:18px;bottom:18px;
  display:flex;align-items:center;gap:7px;
  padding:8px 10px;border-radius:6px;
  background:#ffe6e0;border:1px solid #efc0b6;color:#8e251a;font-size:10px;
  box-shadow:0 10px 24px rgba(80,30,20,.16);
}
.error-banner .material-symbols-outlined{font-size:15px}

.config-rail{display:flex;flex-direction:column;min-height:0;border-left:1px solid var(--outline-variant,#ddd8cd);background:var(--paper,#fbf9f4)}
.rail-head{position:relative;padding:9px 12px 7px;border-bottom:1px solid #ebe5da}
.rail-eyebrow{font-family:var(--font-mono);font-size:7px;letter-spacing:.16em;color:#a49d90}
.rail-head h3{margin:2px 0 0;font-size:12px;font-weight:600;letter-spacing:-.01em;color:var(--primary,#15171a)}
.rail-head button{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:24px;height:24px;border-radius:4px;display:grid;place-items:center;color:#8d877a}
.rail-head button:hover{background:var(--surface-container,#eae6dd);color:var(--primary,#15171a)}
.rail-head button .material-symbols-outlined{font-size:14px}
.rail-scroll{flex:1;min-height:0;overflow-y:auto;padding:0 12px 16px}
.config-group{padding:8px 0;border-bottom:1px solid #ece7dc}
.group-title{margin-bottom:6px;font-size:9px;font-weight:600;letter-spacing:.08em;color:#8a8478}
.group-title--row{display:flex;align-items:center;justify-content:space-between;gap:6px}
.algorithm-row{margin-bottom:6px}
.algorithm-note{margin-top:4px;font-size:8px;line-height:1.3;color:#a29b8e}
.clean-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px;padding:7px 8px;border-radius:5px;background:var(--surface-container-lowest,#fffefa);border:1px solid var(--outline-variant,#ddd8cd)}
.clean-head b{display:block;font-size:11px;line-height:1.2;font-weight:600;color:var(--primary,#15171a)}
.clean-head span{font-size:8px;color:#989184}
.clean-count{font-family:var(--font-mono);font-size:9px;color:#6d716d;white-space:nowrap}
.tool-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:3px}
.tool-grid button{
  display:flex;align-items:center;justify-content:flex-start;gap:5px;
  min-height:26px;padding:0 6px;border-radius:4px;
  border:1px solid transparent;background:var(--surface-container-low,#f3f0e9);
  font-size:9px;font-weight:600;color:#6d716d;
  transition:background var(--transition-fast),color var(--transition-fast),border-color var(--transition-fast);
}
.tool-grid button .material-symbols-outlined{font-size:12px;color:#8d877a}
.tool-grid button kbd{margin-left:auto;padding:0 3px;border-radius:2px;background:rgba(0,0,0,.06);font-family:var(--font-mono);font-size:7px;font-weight:600;color:#8d877a}
.tool-grid button:hover{background:var(--surface-container,#eae6dd);color:var(--primary,#15171a)}
.tool-grid button.active{border-color:rgba(143,195,39,.5);background:#f2fbdf;color:#42520f}
.tool-grid button.active .material-symbols-outlined{color:var(--accent-strong,#b9ea43)}
.tool-grid button.active kbd{background:rgba(143,195,39,.16);color:#5d701f}
.tool-grid button.is-picker.active{border-color:rgba(64,156,255,.45);background:#e4f0ff;color:#1e4d85}
.tool-grid button.is-picker.active .material-symbols-outlined{color:#409cff}
.tool-grid button.is-picker.active kbd{background:rgba(64,156,255,.14);color:#2d679a}
.tool-note{margin:5px 0 0;font-size:8px;line-height:1.35;color:#a29b8e}
.clean-slider{margin-top:7px;padding:7px 8px;border-radius:5px;background:var(--surface-container-lowest,#fffefa);border:1px solid var(--outline-variant,#ddd8cd)}
.clean-slider label{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px}
.clean-slider label span{font-size:9px;font-weight:500;color:#5f635f}
.clean-slider label b{font-family:var(--font-mono);font-size:9px;font-weight:500;color:#3f423c}
.field-grid{display:grid;grid-template-columns:1fr 1fr;gap:3px 8px}
.cfg-field{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:24px;font-size:10px;color:#6d716d}
.cfg-field > span{display:flex;align-items:center;gap:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cfg-field > span i{font-style:normal;font-size:8px;color:#aaa396}
.cfg-field input{
  width:58px;height:20px;padding:0 4px;
  border-radius:4px;border:1px solid var(--outline-variant,#ddd8cd);
  background:var(--surface-container-lowest,#fffefa);
  font-family:var(--font-mono);font-size:9px;color:#3f423c;text-align:right;
}
.cfg-field input[type="text"]{width:76px;text-align:left}
.cfg-field input:focus{outline:none;border-color:var(--primary,#15171a);box-shadow:0 0 0 2px rgba(201,247,90,.28)}
.cfg-field.is-wide{margin-top:3px}
.pixel-select{flex:1;min-width:0}
.pixel-select :deep(.kit-select-trigger){
  height:20px;padding:0 6px;
  border-radius:4px;border-color:var(--outline-variant,#ddd8cd);
  background:var(--surface-container-lowest,#fffefa);
  font-family:var(--font-display);font-size:10px;font-weight:500;
}
.pixel-select :deep(.kit-select-trigger:hover){background:var(--surface-container-low);border-color:#cfc7b7}
.pixel-select :deep(.kit-select-trigger:focus),
.pixel-select :deep(.kit-select-trigger--open){border-color:var(--accent-strong,#b9ea43);box-shadow:0 0 0 2px rgba(201,247,90,.22)}
.pixel-select :deep(.kit-select-value){color:#3f423c;font-weight:500}
.pixel-select :deep(.kit-select-placeholder){color:#a29b8e}
.pixel-select :deep(.kit-select-arrow){font-size:14px;color:#8d877a}
.cfg-field.stacked{display:flex;flex-direction:column;align-items:stretch;gap:2px;margin-top:6px}
.cfg-field.stacked span{justify-content:space-between}
.cfg-field.stacked span i{font-family:var(--font-mono);font-size:9px;color:#3f423c}
.setting-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:28px;font-size:10px;color:#5f635f;border-bottom:1px dashed #e6e1d6}
.setting-control{display:flex;align-items:center;gap:7px}

.result-card{margin:8px 0 0;padding:7px 8px;border-radius:6px;background:var(--surface-container-lowest,#fffefa);border:1px solid var(--outline-variant,#ddd8cd)}
.result-row{display:flex;align-items:center;gap:6px}
.result-stat{display:flex;flex-direction:column;gap:1px;min-width:0}
.result-stat b{font-family:var(--font-mono);font-size:10px;font-weight:500;color:#3f423c;white-space:nowrap}
.result-stat span{font-size:8px;color:#9f988b}
.result-arrow{font-size:12px;color:#b0a99b;margin:0 auto}
.result-meta{display:flex;align-items:center;gap:10px;margin-top:5px;font-size:8px;color:#8e887b}
.result-meta em{font-style:normal;font-family:var(--font-mono);color:#3f423c}
.palette-strip{display:flex;align-items:center;gap:2px;margin-top:6px}
.palette-strip i{flex:1;height:11px;border-radius:2px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}
.palette-strip span{margin-left:2px;font-family:var(--font-mono);font-size:7px;color:#a29b8e;white-space:nowrap}

.switch-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:3px 0}
.switch-row > div{display:flex;flex-direction:column;gap:1px;min-width:0}
.switch-row b{font-size:10px;font-weight:500;color:#5f635f}
.switch-row small{font-size:8px;line-height:1.3;color:#a29b8e}
:deep(.kit-switch){width:28px;height:16px}
:deep(.kit-switch .kit-switch__track::after){width:10px;height:10px;left:3px;top:3px}
:deep(.kit-switch input:checked + .kit-switch__track::after){transform:translateX(12px)}
:deep(.kit-slider-row){gap:6px}
:deep(.kit-slider){height:14px}
:deep(.kit-slider-value){font-size:9px}

.segmented{display:grid;grid-template-columns:repeat(3,1fr);gap:2px;padding:2px;border-radius:5px;background:var(--surface-container-low,#f3f0e9)}
.segmented--two{grid-template-columns:1fr 1fr}
.segmented--three{grid-template-columns:1fr 1fr 1fr}
.segmented--four{grid-template-columns:repeat(4,1fr)}
.split-note{margin:5px 0 0;font-size:8px;line-height:1.5;color:#a29b8e}
.segmented button{height:22px;border-radius:3px;font-size:9px;font-weight:600;color:#817b6e;transition:background var(--transition-fast),color var(--transition-fast)}
.segmented button.active{background:var(--surface-container-lowest,#fffefa);color:var(--primary,#15171a);box-shadow:0 1px 3px rgba(70,64,50,.12)}
.segmented button kbd{margin-left:3px;padding:0 3px;border-radius:2px;background:rgba(0,0,0,.06);font-family:var(--font-mono);font-size:7px;font-weight:600;color:#8d877a}
.segmented button.active kbd{background:rgba(0,0,0,.08);color:#5c574c}

.clean-size-field{margin-top:8px}
.brush-preview{flex-shrink:0;display:block;border-radius:2px;border:1px solid rgba(0,0,0,.22);box-shadow:0 0 0 1px rgba(255,255,255,.7) inset}
.brush-preview.is-erase{border:1px dashed #f06b45;box-shadow:0 0 0 2px rgba(240,107,69,.12)}
.brush-preview.is-wand{border:1px dashed #8fc327;border-radius:50%;box-shadow:0 0 0 2px rgba(201,247,90,.24)}
.brush-preview.is-wand{border:1px dashed #5aa9ff;box-shadow:0 0 0 2px rgba(90,169,255,.22)}
.brush-preview.is-picker{border:1px dashed #5aa9ff;border-radius:50%;box-shadow:0 0 0 2px rgba(90,169,255,.22)}
.brush-preview + span{min-width:0}
.clean-color-card{display:flex;align-items:center;gap:8px;margin-top:7px;padding:8px;border-radius:5px;background:var(--surface-container-lowest,#fffefa);border:1px solid var(--outline-variant,#ddd8cd)}
.clean-color-card.is-disabled{opacity:.55}
.clean-color{position:relative;width:26px;height:26px;flex-shrink:0;cursor:pointer}
.clean-color input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.clean-color span{position:absolute;inset:1px;border-radius:4px;border:1px solid rgba(0,0,0,.18);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.color-info{min-width:0;flex:1}
.color-info b{display:block;font-family:var(--font-mono);font-size:9px;font-weight:500;color:#3f423c}
.color-info span{display:block;margin-top:1px;font-size:8px;color:#a29b8e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.palette-picks{flex:0 0 auto;display:grid;grid-template-columns:repeat(6,1fr);gap:2px;width:96px;max-height:44px;overflow-y:auto;padding-right:1px}
.palette-picks button{height:13px;border-radius:2px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.1);transition:transform var(--transition-fast)}
.palette-picks button:hover{transform:scale(1.18)}
.clean-footer{padding-bottom:6px}
.clean-actions{display:grid;grid-template-columns:26px 26px 1fr 1fr;gap:4px}
.clean-actions button{
  display:flex;align-items:center;justify-content:center;gap:4px;
  height:26px;border-radius:4px;
  border:1px solid var(--outline-variant,#ddd8cd);
  background:var(--surface-container-lowest,#fffefa);
  color:#5f635f;font-size:9px;font-weight:600;
}
.clean-actions button .material-symbols-outlined{font-size:13px}
.clean-actions button:hover:not(:disabled){border-color:#cfc7b7;background:#f6f2e9}
.clean-actions button:disabled{opacity:.38;cursor:not-allowed}
.clean-tip{margin:7px 0 0;font-size:8px;line-height:1.6;color:#a29b8e}

.parts-overview{display:flex;align-items:center;gap:6px;padding:8px 0 6px;font-size:10px;font-weight:600;color:#5f635f}
.parts-overview b{padding:1px 5px;border-radius:3px;background:var(--surface-container,#eae6dd);color:#777164;font-family:var(--font-mono);font-size:9px}
.auto-chip{padding:1px 4px;border-radius:3px;background:var(--accent-soft,#f0ffd1);color:#5d701f;font-size:7px;font-weight:500}
.parts-overview button{margin-left:auto;width:22px;height:22px;border-radius:4px;display:grid;place-items:center;color:#8d877a}
.parts-overview button:hover{background:var(--surface-container,#eae6dd);color:var(--primary,#15171a)}
.parts-overview .material-symbols-outlined{font-size:13px}
.parts-head{display:flex;align-items:center;justify-content:space-between;padding:9px 0 6px;font-size:10px;font-weight:600;color:#5f635f}
.parts-head small{font-size:8px;font-weight:400;color:#a29b8e}
.parts-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.part-card{
  display:flex;align-items:center;gap:6px;
  width:100%;margin:0;padding:4px;
  border-radius:5px;
  border:1px solid var(--outline-variant,#ddd8cd);
  background:var(--surface-container-lowest,#fffefa);
  text-align:left;
  transition:border-color var(--transition-fast),box-shadow var(--transition-fast),transform var(--transition-fast);
}
.part-card:hover{border-color:#cfc7b7;box-shadow:0 3px 10px rgba(50,45,34,.08);transform:translateY(-1px)}
.part-card.selected{border-color:var(--accent-strong,#b9ea43);background:rgba(201,247,90,.1)}
.part-card.active{border-color:var(--accent-strong,#b9ea43);background:rgba(201,247,90,.16);box-shadow:0 0 0 2px rgba(201,247,90,.24)}
.part-thumb{
  width:38px;height:38px;border-radius:4px;flex-shrink:0;
  display:grid;place-items:center;overflow:hidden;
  border:1px solid #ddd6ca;
  background:repeating-conic-gradient(#ece8de 25%,#fff 0 50%) 0 0/8px 8px;
}
.part-thumb img{width:100%;height:100%;object-fit:contain;image-rendering:pixelated}
.part-meta{display:flex;flex-direction:column;gap:1px;min-width:0}
.part-meta b{font-family:var(--font-mono);font-size:9px;font-weight:500;color:#3f423c}
.part-meta small{font-family:var(--font-mono);font-size:8px;color:#9f988b;white-space:nowrap}
.part-meta em{font-style:normal;font-family:var(--font-mono);font-size:7px;color:#b3ac9f}

.studio-foot{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:0 10px 0 16px;
  border-top:1px solid var(--outline-variant,#ddd8cd);
  background:var(--surface-container-lowest,#fffefa);
}
.foot-info{display:flex;align-items:center;gap:9px;font-size:8px;color:#9c9588;min-width:0}
.foot-step{padding:2px 6px;border-radius:3px;background:var(--surface-container-low,#f3f0e9);color:#716b5f;font-family:var(--font-mono);font-size:8px}
.foot-actions{display:flex;align-items:center;gap:6px;flex-shrink:0}
.ghost-btn,.primary-btn{
  display:inline-flex;align-items:center;justify-content:center;gap:5px;
  height:26px;padding:0 10px;border-radius:4px;
  font-size:10px;font-weight:600;
  transition:background var(--transition-fast),color var(--transition-fast);
}
.ghost-btn{color:#6f736f;background:transparent}
.ghost-btn:hover{background:var(--surface-container-low,#f3f0e9);color:var(--primary,#15171a)}
.primary-btn{background:var(--primary,#15171a);color:#fff}
.primary-btn:hover:not(:disabled){background:#2a2e33}
.primary-btn:disabled{opacity:.36;cursor:not-allowed}
.primary-btn .material-symbols-outlined{font-size:13px}

@media (max-width:1320px){
  .studio{width:97vw;height:95vh}
  .studio-body{grid-template-columns:minmax(0,1fr) 310px}
}
@media (max-width:980px){
  .studio-host{padding:8px}
  .studio{width:99vw;height:96vh;grid-template-rows:48px minmax(0,1fr) 48px}
  .studio-id p,.file-chip,.step-arrow{display:none}
  .studio-body{grid-template-columns:minmax(0,1fr) 276px}
  .compare{grid-template-columns:1fr;overflow-y:auto}
  .pane{min-height:220px}
}
@media (prefers-reduced-motion:reduce){
  .studio,.studio-host,.spinner{animation:none}
}
</style>
