import { perfectPixelPythonFromImageData } from './usePerfectPixelPython'

self.onmessage = event => {
  const { data, width, height, options } = event.data
  try {
    const imageData = new ImageData(data, width, height)
    const result = perfectPixelPythonFromImageData(imageData, options)
    self.postMessage({
      width: result.width,
      height: result.height,
      data: result.data
    })
  } catch (error) {
    self.postMessage({ error: error?.message || 'Perfect Pixel 计算失败' })
  }
}
