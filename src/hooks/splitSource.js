export const pickSplitSource = (liveCleanUrl, pixelUrl) => {
  const edited = typeof liveCleanUrl === 'string' ? liveCleanUrl.trim() : ''
  const pixel = typeof pixelUrl === 'string' ? pixelUrl.trim() : ''
  return edited || pixel
}
