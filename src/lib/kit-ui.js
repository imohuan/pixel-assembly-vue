import { h } from 'vue'
import KitSelect from './KitSelect.vue'

const icon = name => name ? h('span', { class: 'material-symbols-outlined' }, name) : null

export const KitButton = {
  name: 'KitButton',
  props: {
    variant: { type: String, default: 'outlined' },
    size: { type: String, default: 'md' },
    icon: String,
    disabled: Boolean,
  },
  emits: ['click'],
  setup(props, { emit, attrs, slots }) {
    return () => h('button', {
      type: attrs.type || 'button',
      class: ['kit-btn', `kit-btn--${props.variant}`, props.size === 'sm' ? 'kit-btn--sm' : '', props.size === 'lg' ? 'kit-btn--lg' : '', attrs.class],
      disabled: props.disabled,
      title: attrs.title,
      onClick: event => emit('click', event),
    }, [
      props.icon ? h('span', { class: 'material-symbols-outlined' }, props.icon) : null,
      slots.default?.(),
    ])
  },
}

export const KitIconButton = {
  name: 'KitIconButton',
  props: {
    icon: { type: String, required: true },
    size: { type: String, default: 'md' },
    danger: Boolean,
    disabled: Boolean,
    title: String,
  },
  emits: ['click'],
  setup(props, { emit, attrs }) {
    return () => h('button', {
      type: attrs.type || 'button',
      class: ['kit-icon-btn', props.size === 'sm' ? 'kit-icon-btn--sm' : '', props.danger ? 'kit-icon-btn--danger' : '', attrs.class],
      disabled: props.disabled,
      title: props.title,
      onClick: event => emit('click', event),
    }, [icon(props.icon)])
  },
}

export const KitField = {
  name: 'KitField',
  props: { label: String, icon: String },
  setup(props, { slots }) {
    return () => h('div', { class: 'kit-field' }, [
      props.label ? h('label', { class: 'kit-field__label' }, [icon(props.icon), props.label]) : null,
      slots.default?.(),
    ])
  },
}

export const KitCard = {
  name: 'KitCard',
  props: { title: String, icon: String },
  setup(props, { slots }) {
    return () => h('section', { class: 'kit-card' }, [
      props.title || slots.header || slots.actions ? h('div', { class: 'kit-card__header' }, [
        h('span', { class: 'kit-card__title' }, [icon(props.icon), props.title || slots.header?.()]),
        slots.actions?.(),
      ]) : null,
      h('div', { class: 'kit-card__body' }, slots.default?.()),
    ])
  },
}

export const KitEmpty = {
  name: 'KitEmpty',
  props: { icon: { type: String, default: 'inbox' }, title: String, desc: String },
  setup(props) {
    return () => h('div', { class: 'kit-empty' }, [
      icon(props.icon),
      props.title ? h('span', { class: 'kit-empty__title' }, props.title) : null,
      props.desc ? h('span', { class: 'kit-empty__desc' }, props.desc) : null,
    ])
  },
}

export const KitAlert = {
  name: 'KitAlert',
  props: { type: { type: String, default: 'info' } },
  setup(props, { slots }) {
    const icons = { info: 'info', success: 'check_circle', warning: 'warning', error: 'error' }
    return () => h('div', { class: ['kit-alert', `kit-alert--${props.type}`] }, [
      h('span', { class: 'material-symbols-outlined kit-alert__icon' }, icons[props.type] || 'info'),
      h('span', slots.default?.()),
    ])
  },
}

export const KitSlider = {
  name: 'KitSlider',
  props: { modelValue: Number, min: { type: [Number, String], default: 0 }, max: { type: [Number, String], default: 100 }, step: { type: [Number, String], default: 1 } },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () => h('div', { class: 'kit-slider-row' }, [
      h('input', {
        type: 'range',
        class: 'kit-slider',
        min: props.min,
        max: props.max,
        step: props.step,
        value: props.modelValue,
        onInput: event => emit('update:modelValue', Number(event.target.value)),
      }),
      h('span', { class: 'kit-slider-value' }, props.modelValue),
    ])
  },
}

export const KitSwitch = {
  name: 'KitSwitch',
  props: { modelValue: Boolean, label: String },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () => h('label', { class: 'kit-switch-label' }, [
      h('span', { class: 'kit-switch' }, [
        h('input', {
          type: 'checkbox',
          checked: props.modelValue,
          onChange: event => emit('update:modelValue', event.target.checked),
        }),
        h('span', { class: 'kit-switch__track' }),
      ]),
      props.label ? h('span', props.label) : null,
    ])
  },
}

export const KitInput = {
  name: 'KitInput',
  props: {
    modelValue: [String, Number],
    size: String,
    placeholder: String,
  },
  emits: ['update:modelValue'],
  setup(props, { emit, attrs }) {
    return () => h('input', {
      ...attrs,
      type: attrs.type || 'text',
      class: ['kit-input', props.size === 'sm' ? 'kit-input--sm' : '', attrs.class],
      value: props.modelValue,
      placeholder: props.placeholder,
      onInput: event => emit('update:modelValue', event.target.value),
    })
  },
}

const tooltip = {
  mounted(el, binding) {
    if (binding.value) el.title = binding.value
  },
  updated(el, binding) {
    el.title = binding.value || ''
  },
}

export const installKitUi = app => {
  app.component('KitButton', KitButton)
  app.component('KitIconButton', KitIconButton)
  app.component('KitSelect', KitSelect)
  app.component('KitField', KitField)
  app.component('KitCard', KitCard)
  app.component('KitEmpty', KitEmpty)
  app.component('KitAlert', KitAlert)
  app.component('KitSlider', KitSlider)
  app.component('KitSwitch', KitSwitch)
  app.component('KitInput', KitInput)
  app.directive('tooltip', tooltip)
}
