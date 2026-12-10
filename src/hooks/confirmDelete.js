export const isForceDelete = event => Boolean(event?.ctrlKey || event?.metaKey)

let gate = null

export const registerConfirmGate = handler => {
  gate = typeof handler === 'function' ? handler : null
}

export const clearConfirmGate = () => {
  gate = null
}

export const confirmDelete = async (event, message) => {
  if (isForceDelete(event)) return true
  if (!gate) return false
  return await gate(message)
}
