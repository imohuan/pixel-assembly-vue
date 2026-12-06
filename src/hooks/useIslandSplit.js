import { clamp, decodeDataUrl, decodeImageBlob } from './useImageUtils'

const edgeColors = (data, width, height) => [[0,0],[width-1,0],[0,height-1],[width-1,height-1]].map(([x,y]) => {
  const index = (y * width + x) * 4
  return [data[index], data[index+1], data[index+2]]
})

const removeEdgeBackground = (data, width, height, tolerance) => {
  const colors = edgeColors(data, width, height)
  const seen = new Uint8Array(width * height)
  const queue = []
  const distance = (r,g,b,color) => Math.hypot(r-color[0],g-color[1],b-color[2])
  const push = (x,y) => {
    if (x<0||y<0||x>=width||y>=height) return
    const pixel=y*width+x; const index=pixel*4
    if (seen[pixel]||data[index+3]===0||!colors.some(color=>distance(data[index],data[index+1],data[index+2],color)<=tolerance)) return
    seen[pixel]=1; queue.push(pixel)
  }
  for(let x=0;x<width;x+=1){push(x,0);push(x,height-1)}
  for(let y=1;y<height-1;y+=1){push(0,y);push(width-1,y)}
  for(let head=0;head<queue.length;head+=1){
    const pixel=queue[head], x=pixel%width, y=Math.floor(pixel/width)
    data[pixel*4+3]=0
    push(x-1,y);push(x+1,y);push(x,y-1);push(x,y+1)
  }
}

const splitComponents = (data,width,height,connectivity)=>{
  const mask=new Uint8Array(width*height), seen=new Uint8Array(width*height), components=[]
  for(let pixel=0;pixel<width*height;pixel+=1) if(data[pixel*4+3]>=16) mask[pixel]=1
  const steps=connectivity===8?[[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]]:[[-1,0],[1,0],[0,-1],[0,1]]
  for(let start=0;start<width*height;start+=1){
    if(!mask[start]||seen[start])continue
    const queue=[start], pixels=[]; seen[start]=1
    let minX=width,minY=height,maxX=0,maxY=0
    for(let head=0;head<queue.length;head+=1){
      const pixel=queue[head],x=pixel%width,y=Math.floor(pixel/width)
      pixels.push(pixel);minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)
      for(const [dx,dy] of steps){
        const nx=x+dx,ny=y+dy,next=ny*width+nx
        if(nx<0||ny<0||nx>=width||ny>=height||!mask[next]||seen[next])continue
        seen[next]=1;queue.push(next)
      }
    }
    components.push({pixels,minX,minY,maxX,maxY,area:pixels.length})
  }
  return components.sort((a,b)=>b.area-a.area)
}

const componentCanvas=(data,width,component)=>{
  const outWidth=component.maxX-component.minX+1, outHeight=component.maxY-component.minY+1
  const canvas=document.createElement('canvas')
  canvas.width=outWidth;canvas.height=outHeight
  const context=canvas.getContext('2d')
  const image=context.createImageData(outWidth,outHeight)
  for(const pixel of component.pixels){
    const x=pixel%width-component.minX, y=Math.floor(pixel/width)-component.minY, source=pixel*4, target=(y*outWidth+x)*4
    image.data[target]=data[source];image.data[target+1]=data[source+1];image.data[target+2]=data[source+2];image.data[target+3]=data[source+3]
  }
  context.putImageData(image,0,0)
  return canvas
}

export const buildPartsFromSource = async (source, config={}) => {
  const width=clamp(Math.round(source.width||1),1,2048)
  const height=clamp(Math.round(source.height||1),1,2048)
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  const context=canvas.getContext('2d',{willReadFrequently:true})
  context.clearRect(0,0,width,height)
  context.drawImage(source,0,0,width,height)
  const imageData=context.getImageData(0,0,width,height)
  if(config.removeBg==='edge') removeEdgeBackground(imageData.data,width,height,config.tolerance||32)
  context.putImageData(imageData,0,0)
  let components
  if(config.splitIslands===false){
    const pixels=[]
    let minX=width,minY=height,maxX=-1,maxY=-1
    for(let pixel=0;pixel<width*height;pixel+=1){
      if(imageData.data[pixel*4+3]<16)continue
      const x=pixel%width,y=Math.floor(pixel/width)
      pixels.push(pixel);minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)
    }
    components=pixels.length?[{pixels,minX,minY,maxX,maxY,area:pixels.length}]:[]
  }else{
    components=splitComponents(imageData.data,width,height,config.connectivity||4)
  }
  const parts=[]
  for(const component of components){
    const part=componentCanvas(imageData.data,width,component)
    parts.push({id:`part-${parts.length+1}`,x:component.minX,y:component.minY,width:part.width,height:part.height,area:component.area,dataUrl:part.toDataURL('image/png')})
  }
  if(!parts.length) throw new Error('没有找到可见像素')
  return {width,height,dataUrl:canvas.toDataURL('image/png'),parts}
}

export const buildPartsFromDataUrl = async (dataUrl, config={}) => {
  const source=await decodeDataUrl(dataUrl)
  return buildPartsFromSource(source,config)
}
