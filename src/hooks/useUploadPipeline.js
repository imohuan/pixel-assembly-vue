import { fileToDataUrl } from './useImageUtils'
import { buildPartsFromDataUrl } from './useIslandSplit'
import { saveUploadTestImages } from './useUploadTestStore'

export const useUploadPipeline = ({ editor, uploadStatus, toast, uploadOpen, uploadImages }) => {
  const setUploadStatus = (text, busy = true) => {
    uploadStatus.value = { visible: Boolean(text), text: text || '', busy }
  }

  const processImages = async images => {
    const parts = []
    for (const image of images) {
      const result = await buildPartsFromDataUrl(image.dataUrl, {
        removeBg: image.removeBg || 'none',
        tolerance: image.tolerance || 32,
        connectivity: image.connectivity || 4,
        splitIslands: image.splitIslands !== false
      })
      result.parts.forEach((part, index) => parts.push({
        id: Date.now() + index,
        name: `${image.name || '图片'} · 部件 ${String(index + 1).padStart(2, '0')}`,
        dataUrl: part.dataUrl,
        width: part.width,
        height: part.height,
        componentCount: result.parts.length,
        sourceName: image.name || ''
      }))
    }
    return parts
  }

  const openUploadDialog = async files => {
    const list = [...files].filter(file => file && file.size != null)
    if (!list.length) return false
    setUploadStatus('正在读取图片…', true)
    try {
      const images = []
      for (const file of list) images.push({ name: file.name, dataUrl: await fileToDataUrl(file) })
      await saveUploadTestImages(images)
      uploadImages.value = images
      uploadOpen.value = true
      setUploadStatus('', false)
      return true
    } catch (error) {
      setUploadStatus('', false)
      toast(error.message || '图片读取失败', 'error')
      return false
    }
  }

  const closeUploadDialog = () => {
    uploadOpen.value = false
    uploadImages.value = []
  }

  return { openUploadDialog, closeUploadDialog, processImages, setUploadStatus }
}
