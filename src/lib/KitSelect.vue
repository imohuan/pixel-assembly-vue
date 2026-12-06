<template>
  <div ref="rootRef" class="kit-dropdown-base kit-select-root">
    <div
      ref="triggerRef"
      class="kit-select-trigger"
      :class="[`kit-select-trigger--${size}`, { 'kit-select-trigger--open': open }]"
      :tabindex="disabled ? -1 : 0"
      role="combobox"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="toggleMenu"
      @keydown="onTriggerKeydown"
    >
      <input
        v-if="searchable && open"
        ref="searchRef"
        v-model="query"
        class="kit-select-search-input"
        :placeholder="searchPlaceholder"
        autocomplete="off"
        @click.stop
        @keydown="onTriggerKeydown"
      >
      <span v-else :class="hasValue ? 'kit-select-value' : 'kit-select-placeholder'">
        {{ selectedLabel }}
      </span>
      <span class="material-symbols-outlined kit-select-arrow" :class="{ 'kit-select-arrow--open': open }">
        expand_more
      </span>
    </div>

    <Teleport to="body">
      <Transition name="kit-dropdown">
        <div
          v-if="open"
          ref="menuRef"
          class="kit-dropdown-menu studio-kit-select-menu"
          :style="menuStyle"
          role="listbox"
          @mousedown.stop
        >
          <div class="kit-select-options">
            <button
              v-for="(option, index) in filteredOptions"
              :key="option.value"
              type="button"
              data-option
              class="kit-select-option"
              :class="{
                'kit-select-option--selected': option.value === modelValue,
                'kit-select-option--highlighted': index === highlightIndex
              }"
              :disabled="option.disabled"
              @mouseenter="highlightIndex = index"
              @click="selectOption(option)"
            >
              <span class="kit-select-tag-label">{{ option.label }}</span>
              <span
                v-if="option.value === modelValue"
                class="material-symbols-outlined"
                style="margin-left:auto"
              >
                check
              </span>
            </button>
            <div v-if="!filteredOptions.length" class="kit-select-no-results">无匹配选项</div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: '请选择' },
  searchPlaceholder: { type: String, default: '搜索...' },
  searchable: Boolean,
  disabled: Boolean,
  size: { type: String, default: 'sm' },
  dropdownMaxWidth: { type: Number, default: 320 }
})

const emit = defineEmits(['update:modelValue', 'change'])

const rootRef = ref(null)
const triggerRef = ref(null)
const menuRef = ref(null)
const searchRef = ref(null)
const open = ref(false)
const query = ref('')
const highlightIndex = ref(-1)
const menuStyle = ref({
  position: 'fixed',
  left: '0px',
  top: '0px',
  width: '160px',
  visibility: 'hidden'
})

const selectedOption = computed(() => props.options.find(option => option.value === props.modelValue))
const selectedLabel = computed(() => selectedOption.value?.label || props.placeholder)
const hasValue = computed(() => props.modelValue !== '' && props.modelValue != null)
const filteredOptions = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) return props.options
  return props.options.filter(option => String(option.label).toLowerCase().includes(keyword))
})

const updatePosition = async () => {
  if (!open.value) return
  await nextTick()
  const trigger = triggerRef.value
  const menu = menuRef.value
  if (!trigger || !menu) return
  const triggerRect = trigger.getBoundingClientRect()
  const menuRect = menu.getBoundingClientRect()
  const width = Math.min(Math.max(triggerRect.width, 168), props.dropdownMaxWidth)
  const left = Math.max(8, Math.min(triggerRect.left, window.innerWidth - width - 8))
  let top = triggerRect.bottom + 4
  if (top + menuRect.height > window.innerHeight - 8) {
    top = Math.max(8, triggerRect.top - menuRect.height - 4)
  }
  menuStyle.value = {
    position: 'fixed',
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    width: `${Math.round(width)}px`,
    visibility: 'visible'
  }
}

const openMenu = async () => {
  if (props.disabled || open.value) return
  open.value = true
  query.value = ''
  const selectedIndex = filteredOptions.value.findIndex(option => option.value === props.modelValue)
  highlightIndex.value = selectedIndex >= 0 ? selectedIndex : 0
  await nextTick()
  updatePosition()
  if (props.searchable) searchRef.value?.focus()
}

const closeMenu = () => {
  open.value = false
  query.value = ''
  highlightIndex.value = -1
  menuStyle.value.visibility = 'hidden'
}

const toggleMenu = () => {
  if (props.disabled) return
  open.value ? closeMenu() : openMenu()
}

const selectOption = option => {
  if (option.disabled) return
  emit('update:modelValue', option.value)
  emit('change', option.value)
  closeMenu()
  triggerRef.value?.focus()
}

const scrollHighlightedIntoView = () => {
  nextTick(() => {
    const items = menuRef.value?.querySelectorAll('[data-option]') || []
    items[highlightIndex.value]?.scrollIntoView({ block: 'nearest' })
  })
}

const moveHighlight = step => {
  const count = filteredOptions.value.length
  if (!count) return
  highlightIndex.value = (highlightIndex.value + step + count) % count
  scrollHighlightedIntoView()
}

const onTriggerKeydown = event => {
  if (props.disabled) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    open.value ? moveHighlight(1) : openMenu()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    open.value ? moveHighlight(-1) : openMenu()
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (!open.value) {
      openMenu()
    } else if (filteredOptions.value[highlightIndex.value]) {
      selectOption(filteredOptions.value[highlightIndex.value])
    }
  } else if (event.key === 'Escape') {
    event.preventDefault()
    closeMenu()
  }
}

const onDocumentPointerDown = event => {
  if (!open.value) return
  if (rootRef.value?.contains(event.target) || menuRef.value?.contains(event.target)) return
  closeMenu()
}

const onDocumentKeydown = event => {
  if (open.value && event.key === 'Escape') closeMenu()
}

watch(filteredOptions, options => {
  if (open.value) highlightIndex.value = options.length ? Math.min(highlightIndex.value, options.length - 1) : -1
})

watch(open, value => {
  if (!value) {
    query.value = ''
    highlightIndex.value = -1
    menuStyle.value.visibility = 'hidden'
  }
})

onMounted(() => {
  document.addEventListener('mousedown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeydown)
  window.addEventListener('resize', updatePosition)
  window.addEventListener('scroll', updatePosition, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeydown)
  window.removeEventListener('resize', updatePosition)
  window.removeEventListener('scroll', updatePosition, true)
})
</script>
