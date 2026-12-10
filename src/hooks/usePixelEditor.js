import { reactive } from 'vue'
import { clamp, decodeDataUrl, decodeImageBlob } from './useImageUtils'
import { applyMaskedPixels, buildSelection, clearMaskedPixels, combineSelection, createSelection, fillMaskedPixels, hexToRgb, rectMask, rgbToHex, selectionSegments, wandMask } from './pixelSelection'

const MAX_DIMENSION=2048
const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()))

const refreshContentBounds=object=>{
  const source=object.pixelCanvas||object.bitmap
  if(!source){object.contentBounds=null;return null}
  const width=Math.max(1,source.width||object.width||1)
  const height=Math.max(1,source.height||object.height||1)
  let context=object.pixelCtx
  if(!context){
    const canvas=document.createElement('canvas')
    canvas.width=width;canvas.height=height
    context=canvas.getContext('2d',{willReadFrequently:true})
    context.imageSmoothingEnabled=false
    context.drawImage(source,0,0,width,height)
    object.hitCanvas=canvas;object.hitCtx=context
  }
  const data=object.boundsData&&object.boundsData.length===width*height*4?object.boundsData:context.getImageData(0,0,width,height).data
  let minX=width,minY=height,maxX=-1,maxY=-1
  for(let y=0;y<height;y+=1)for(let x=0;x<width;x+=1){
    if(data[(y*width+x)*4+3]>8){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)}
  }
  object.contentBounds=maxX<0?{x:0,y:0,w:0,h:0}:{x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1}
  return object.contentBounds
}

const objectContentBounds=object=>{
  if(object.contentBounds==null&&(object.pixelCanvas||object.bitmap))refreshContentBounds(object)
  const content=object.contentBounds
  if(!content)return{x:object.x,y:object.y,w:object.width,h:object.height}
  const sourceWidth=object.pixelCanvas?.width||object.bitmap?.width||Math.max(1,object.width)
  const sourceHeight=object.pixelCanvas?.height||object.bitmap?.height||Math.max(1,object.height)
  return{x:object.x+content.x*(object.width/sourceWidth),y:object.y+content.y*(object.height/sourceHeight),w:content.w*(object.width/sourceWidth),h:content.h*(object.height/sourceHeight)}
}

export const usePixelEditor=(options={})=>{
  const canvasMode=Boolean(options.canvasMode)
  const state=reactive({
    objects:[],assets:[],selected:null,selectedIds:[],editing:null,
    brush:{color:'#ffffff',size:1,mode:'paint',tolerance:32},brushCursor:{x:0,y:0,visible:false},hoverColor:null,selection:createSelection(),
    canvas:{background:'#080b10',transparent:false,borderColor:'#c9f75a',borderWidth:2},
    gridStep:1,majorEvery:8,showGrid:true,snapMove:true,camera:{x:0,y:0,scale:3},
    grid:{smallVisible:false,smallColor:'#5b6470',smallOpacity:.12,largeVisible:true,largeColor:'#5b6470',largeOpacity:.26,largeEvery:8},
    history:[],future:[],clipboard:null,palette:[],focusMode:false,frameVisible:true,selectionVisible:true,floating:null,pixelClipboardReady:false,overlay:null
  })
  let nextId=1,drag=null,cameraAnimation=null,lastSnapshot=null,brushPointer=null,checkerPattern=null
  let overlayMaskCanvas=null,overlayMaskContext=null
  let stage=null,stageContext=null,stageResizeObserver=null,toastHandler=()=>{}
  let centerOnMount=false,suspendRender=false
  let pixelClipboard=null
  const toast=(message,type='')=>toastHandler(message,type)
  const pickColorHandler=typeof options.onPickColor==='function'?options.onPickColor:null
  const serializeObject=object=>({id:object.id,name:object.name,dataUrl:object.dataUrl,width:object.width,height:object.height,x:object.x,y:object.y,z:object.z})
  const cloneSelection=selection=>selection?.mask?{...selection,mask:new Uint8Array(selection.mask),segments:selection.segments?[...selection.segments]:null,rows:selection.rows?[...selection.rows]:null}:createSelection()
  const snapshot=(includeSelection=true)=>({objects:state.objects.map(serializeObject),selected:state.selected,selectedIds:[...state.selectedIds],canvas:{...state.canvas},grid:{...state.grid},gridStep:state.gridStep,majorEvery:state.majorEvery,showGrid:state.showGrid,snapMove:state.snapMove,...(includeSelection?{selection:cloneSelection(state.selection)}:{})})
  const persist=()=>{if(canvasMode)return;try{localStorage.setItem('pixel-assembly-vue-project',JSON.stringify(projectData()))}catch{}}
  const canvasState=()=>({
    camera:{...state.camera},
    canvas:{...state.canvas},
    grid:{...state.grid},
    gridStep:state.gridStep,
    majorEvery:state.majorEvery,
    showGrid:state.showGrid,
    snapMove:state.snapMove,
    assets:state.assets.map(({id,name,dataUrl,width,height,componentCount,sourceName,imageStored})=>({id,name,dataUrl,width,height,componentCount,sourceName,imageStored})),
    objects:state.objects.map(serializeObject)
  })
  const loadCanvasState=async data=>{
    state.floating=null
    state.history.splice(0);state.future.splice(0)
    state.objects=(data?.objects||[]).map(object=>({...object,id:object.id||nextId++,bitmap:null,bitmapPromise:null,pixelCanvas:null,pixelCtx:null,contentBounds:null,hitCtx:null}))
    state.assets=(data?.assets||[]).map(asset=>({...asset,bitmap:null}))
    nextId=Math.max(nextId,1,...state.objects.map(object=>object.id+1),...state.assets.map(asset=>asset.id+1))
    state.editing=null
    resetSelection()
    Object.assign(state.canvas,data?.canvas||{})
    state.gridStep=clamp(Number(data?.gridStep)||1,1,64)
    state.majorEvery=clamp(Number(data?.majorEvery)||8,1,64)
    state.grid={...state.grid,...(data?.grid||{})}
    state.showGrid=data?.showGrid!==false
    state.snapMove=data?.snapMove!==false
    if(data?.camera)Object.assign(state.camera,data.camera)
    setSelection([])
    await Promise.all(state.objects.map(ensureObjectBitmap))
    render();refreshPalette()
    lastSnapshot=snapshot()
  }
  const projectData=()=>({version:3,createdAt:new Date().toISOString(),...snapshot(false),camera:{...state.camera},assets:state.assets.map(({id,name,dataUrl,width,height,componentCount,sourceName})=>({id,name,dataUrl,width,height,componentCount,sourceName}))})
  const commit=()=>{state.history.push(lastSnapshot||snapshot());if(state.history.length>100)state.history.shift();lastSnapshot=snapshot();state.future=[];persist()}
  const syncObjectPixels=object=>{
    const next=applyMaskedPixels(object.pixelCanvas,new Uint8Array(object.width*object.height),object.width,object.height)
    object.dataUrl=next.toDataURL('image/png')
    object.bitmap=next
    object.boundsData=null
    refreshContentBounds(object)
    object.pixelCanvas=next
    object.pixelCtx=next.getContext('2d',{willReadFrequently:true})
    object.pixelCtx.imageSmoothingEnabled=false
  }
  lastSnapshot=snapshot()
  const setSelection=(ids,primary=null)=>{
    const valid=[...new Set((Array.isArray(ids)?ids:ids==null?[]:[ids]).map(Number).filter(id=>state.objects.some(object=>object.id===id)))]
    state.selectedIds=valid
    const requested=Number(primary)
    state.selected=valid.includes(requested)?requested:(valid.length?valid[valid.length-1]:null)
  }
  const selectedObjects=()=>state.objects.filter(object=>state.selectedIds.includes(object.id))
  const isSelected=id=>state.selectedIds.includes(Number(id))
  const toggleSelection=id=>{
    const target=Number(id)
    if(isSelected(target))setSelection(state.selectedIds.filter(value=>value!==target),state.selected===target?null:state.selected)
    else setSelection([...state.selectedIds,target],target)
  }
  const uniqueName=name=>{
    const names=new Set(state.objects.map(object=>object.name))
    if(!names.has(name))return name
    let index=2;while(names.has(`${name} ${index}`))index+=1
    return `${name} ${index}`
  }
  const snap=value=>state.snapMove?Math.round(value/state.gridStep)*state.gridStep:value
  const ensureObjectBitmap=object=>{
    if(object.bitmap)return Promise.resolve(object)
    if(object.bitmapPromise)return object.bitmapPromise
    object.bitmapPromise=decodeDataUrl(object.dataUrl).then(bitmap=>{
      if(state.objects.some(item=>item.id===object.id)){object.bitmap=bitmap;object.width=bitmap.width;object.height=bitmap.height;refreshContentBounds(object);render(false)}
    }).finally(()=>{object.bitmapPromise=null})
    return object.bitmapPromise
  }
  const fitStage=()=>{
    if(!stage)return 1
    const rect=stage.getBoundingClientRect(),dpr=Math.max(1,window.devicePixelRatio||1)
    const width=Math.max(1,Math.round(rect.width*dpr)),height=Math.max(1,Math.round(rect.height*dpr))
    if(stage.width!==width||stage.height!==height){stage.width=width;stage.height=height}
    stageContext.setTransform(dpr,0,0,dpr,0,0)
    return dpr
  }
  const worldToScreen=(x,y)=>({x:(x-state.camera.x)*state.camera.scale+stage.clientWidth/2,y:(y-state.camera.y)*state.camera.scale+stage.clientHeight/2})
  const screenToWorld=(x,y)=>({x:(x-stage.clientWidth/2)/state.camera.scale+state.camera.x,y:(y-stage.clientHeight/2)/state.camera.scale+state.camera.y})
  const drawCanvasBackground=(target,width,height)=>{
    const background=state.canvas.background||'#ffffff'
    const [red,green,blue]=hexToRgb(background)
    const dark=(red+green+blue)/3<128
    const key=`${state.canvas.transparent}:${dark}`
    if(!checkerPattern || checkerPattern.key !== key){
      const size=dark?18:16
      const half=size/2
      const tile=document.createElement('canvas');tile.width=size;tile.height=size
      const context=tile.getContext('2d')
      context.fillStyle=state.canvas.transparent?(dark?'#0a0b0e':'#e4e1db'):background;context.fillRect(0,0,size,size)
      context.fillStyle=state.canvas.transparent?(dark?'#13161b':'#f8f6f1'):background;context.fillRect(0,0,half,half);context.fillRect(half,half,half,half)
      checkerPattern=target.createPattern(tile,'repeat')
      checkerPattern.key=key
    }
    target.fillStyle=checkerPattern;target.fillRect(0,0,width,height)
    if(!state.canvas.transparent)return
    target.globalCompositeOperation='source-over'
  }
  const drawGrid=()=>{
    if(!stage)return
    const scale=state.camera.scale,width=stage.clientWidth,height=stage.clientHeight
    const drawLines=(step,color,opacity,minSpacing,fadeSpacing)=>{
      const spacing=Math.abs(step*scale)
      if(spacing<minSpacing)return
      const zoomFade=clamp((spacing-minSpacing)/Math.max(1,fadeSpacing-minSpacing),0,1)
      const alpha=clamp(Number(opacity)||0,0,1)*zoomFade
      if(alpha<=0)return
      const [red,green,blue]=hexToRgb(color)
      const left=state.camera.x-width/2/scale,right=state.camera.x+width/2/scale
      const top=state.camera.y-height/2/scale,bottom=state.camera.y+height/2/scale
      stageContext.save()
      stageContext.strokeStyle=`rgba(${red},${green},${blue},${alpha})`
      stageContext.lineWidth=1
      stageContext.beginPath()
      for(let x=Math.ceil(left/step)*step;x<=right;x+=step){
        const screenX=Math.round(worldToScreen(x,0).x)+.5
        stageContext.moveTo(screenX,0);stageContext.lineTo(screenX,height)
      }
      for(let y=Math.ceil(top/step)*step;y<=bottom;y+=step){
        const screenY=Math.round(worldToScreen(0,y).y)+.5
        stageContext.moveTo(0,screenY);stageContext.lineTo(width,screenY)
      }
      stageContext.stroke()
      stageContext.restore()
    }
    if(state.grid.smallVisible)drawLines(1,state.grid.smallColor,state.grid.smallOpacity,6,24)
    if(state.grid.largeVisible)drawLines(Math.max(1,Math.round(Number(state.grid.largeEvery))||8),state.grid.largeColor,state.grid.largeOpacity,12,80)
  }
  const drawEditingOverlay=(object,point)=>{
    const bitmap=state.overlay?.bitmap
    const base=object.pixelCanvas||object.bitmap
    if(!bitmap||!base)return
    const width=bitmap.width||bitmap.naturalWidth||0
    const height=bitmap.height||bitmap.naturalHeight||0
    if(!width||!height)return
    if(!overlayMaskCanvas){
      overlayMaskCanvas=document.createElement('canvas')
      overlayMaskContext=overlayMaskCanvas.getContext('2d')
    }
    if(overlayMaskCanvas.width!==width||overlayMaskCanvas.height!==height){
      overlayMaskCanvas.width=width
      overlayMaskCanvas.height=height
    }
    const context=overlayMaskContext
    context.clearRect(0,0,width,height)
    context.globalCompositeOperation='source-over'
    context.drawImage(bitmap,0,0,width,height)
    context.globalCompositeOperation='destination-in'
    context.drawImage(base,0,0,width,height)
    context.globalCompositeOperation='source-over'
    stageContext.save()
    stageContext.imageSmoothingEnabled=false
    stageContext.globalAlpha=clamp(Number(state.overlay.opacity)||0,0,1)
    stageContext.drawImage(overlayMaskCanvas,point.x,point.y,Math.max(1,object.width*state.camera.scale),Math.max(1,object.height*state.camera.scale))
    stageContext.restore()
  }
  const render=(syncPanels=true)=>{
    if(!stage||suspendRender)return
    fitStage()
    const width=stage.clientWidth,height=stage.clientHeight
    stageContext.save();stageContext.setTransform(1,0,0,1,0,0);stageContext.clearRect(0,0,stage.width,stage.height);stageContext.restore()
    fitStage();drawCanvasBackground(stageContext,width,height)
    const sorted=[...state.objects].filter(object=>state.editing==null||object.id===state.editing).sort((a,b)=>a.z-b.z)
    const editingObject=state.editing==null?null:state.objects.find(item=>item.id===state.editing)
    for(const object of sorted){
      if(!object.bitmap){ensureObjectBitmap(object);continue}
      const point=worldToScreen(object.x,object.y)
      stageContext.save();stageContext.imageSmoothingEnabled=false
      stageContext.drawImage(object.bitmap,point.x,point.y,Math.max(1,object.width*state.camera.scale),Math.max(1,object.height*state.camera.scale))
      stageContext.restore()
    }
    if(state.overlay?.bitmap && editingObject){
      const point=worldToScreen(editingObject.x,editingObject.y)
      drawEditingOverlay(editingObject,point)
    }
    if(state.floating){
      const floating=state.floating
      const originX=editingObject?.x||0,originY=editingObject?.y||0
      const point=worldToScreen(originX+floating.x,originY+floating.y)
      stageContext.save();stageContext.imageSmoothingEnabled=false
      stageContext.drawImage(floating.bitmap,point.x,point.y,Math.max(1,floating.width*state.camera.scale),Math.max(1,floating.height*state.camera.scale))
      stageContext.restore()
    }
    drawGrid()
    if(state.floating){
      const floating=state.floating
      const originX=editingObject?.x||0,originY=editingObject?.y||0
      const from=worldToScreen(originX+floating.x,originY+floating.y),to=worldToScreen(originX+floating.x+floating.width,originY+floating.y+floating.height)
      stageContext.save()
      stageContext.lineWidth=2
      stageContext.setLineDash([6,4])
      stageContext.strokeStyle='rgba(64,156,255,.98)'
      stageContext.strokeRect(from.x+.5,from.y+.5,to.x-from.x,to.y-from.y)
      stageContext.restore()
    }
    const selection=state.selection
    const hit=brushHitRect(editingObject)
    if(hit){
      const a=worldToScreen(hit.left,hit.top),b=worldToScreen(hit.left+hit.width,hit.top+hit.height)
      stageContext.save()
      stageContext.globalAlpha=.26
      stageContext.fillStyle=hit.mode==='erase'?'rgba(255,96,64,.65)':'rgba(143,195,39,.65)'
      stageContext.fillRect(a.x,a.y,b.x-a.x,b.y-a.y)
      stageContext.restore()
      stageContext.save()
      stageContext.lineWidth=1
      stageContext.strokeStyle=hit.mode==='erase'?'rgba(214,58,30,.95)':'rgba(97,136,20,.95)'
      stageContext.strokeRect(a.x+.5,a.y+.5,b.x-a.x,b.y-a.y)
      stageContext.restore()
    }
    if(editingObject&&selection.count&&selection.mask&&selection.width===editingObject.width&&selection.height===editingObject.height){
      stageContext.save()
      stageContext.fillStyle='rgba(60,196,224,.3)'
      for(let index=0;index<selection.rows.length;index+=4){
        const from=worldToScreen(editingObject.x+selection.rows[index],editingObject.y+selection.rows[index+1])
        const to=worldToScreen(editingObject.x+selection.rows[index+2],editingObject.y+selection.rows[index+3])
        stageContext.fillRect(from.x,from.y,to.x-from.x,to.y-from.y)
      }
      stageContext.restore()
      const path=new Path2D()
      const segments=selection.segments||selectionSegments(selection.mask,selection.width,selection.height)
      for(let index=0;index<segments.length;index+=4){
        const from=worldToScreen(editingObject.x+segments[index],editingObject.y+segments[index+1])
        const to=worldToScreen(editingObject.x+segments[index+2],editingObject.y+segments[index+3])
        path.moveTo(from.x,from.y);path.lineTo(to.x,to.y)
      }
      stageContext.save()
      stageContext.lineWidth=2
      stageContext.strokeStyle='rgba(0,0,0,.9)'
      stageContext.stroke(path)
      stageContext.setLineDash([4,4])
      stageContext.strokeStyle='rgba(255,255,255,.98)'
      stageContext.stroke(path)
      stageContext.restore()
    }
    const borderWidth=clamp(Number(state.canvas.borderWidth)||0,0,24)
    const borderHalf=borderWidth/2
    const overlayBorders=[]
    for(const object of sorted){
      if(!(object.id===state.editing||(isSelected(object.id)&&(!state.focusMode||state.selectionVisible))))continue
      const content=objectContentBounds(object)
      const point=worldToScreen(content.x,content.y)
      const width=Math.max(1,content.w*state.camera.scale)+borderHalf*2
      const height=Math.max(1,content.h*state.camera.scale)+borderHalf*2
      overlayBorders.push({point,width,height,active:object.id===state.selected||object.id===state.editing})
    }
    if(borderWidth>=1&&overlayBorders.length){
      stageContext.save()
      stageContext.strokeStyle=state.canvas.borderColor
      for(const border of overlayBorders){
        stageContext.lineWidth=Math.max(1,borderWidth*(border.active?1:.65))
        stageContext.strokeRect(border.point.x-borderHalf,border.point.y-borderHalf,border.width,border.height)
      }
      stageContext.restore()
    }
    if(drag?.type==='edit-select'&&drag.changed&&editingObject){
      const from={x:editingObject.x+Math.min(drag.start.x,drag.current.x),y:editingObject.y+Math.min(drag.start.y,drag.current.y)}
      const to={x:editingObject.x+Math.max(drag.start.x,drag.current.x)+1,y:editingObject.y+Math.max(drag.start.y,drag.current.y)+1}
      const a=worldToScreen(from.x,from.y),b=worldToScreen(to.x,to.y)
      stageContext.save()
      stageContext.fillStyle='rgba(93,171,255,.18)'
      stageContext.strokeStyle='rgba(64,156,255,.98)'
      stageContext.lineWidth=1
      stageContext.setLineDash([4,3])
      stageContext.fillRect(a.x,a.y,b.x-a.x,b.y-a.y)
      stageContext.strokeRect(a.x+.5,a.y+.5,b.x-a.x,b.y-a.y)
      stageContext.restore()
    }
    if(drag?.type==='marquee'&&drag.current){
      const start=worldToScreen(drag.start.x,drag.start.y),end=worldToScreen(drag.current.x,drag.current.y)
      const left=Math.min(start.x,end.x),top=Math.min(start.y,end.y)
      const marqueeWidth=Math.abs(end.x-start.x),marqueeHeight=Math.abs(end.y-start.y)
      stageContext.save()
      stageContext.fillStyle='rgba(93,171,255,.18)'
      stageContext.strokeStyle='rgba(64,156,255,.98)'
      stageContext.lineWidth=2
      stageContext.setLineDash([7,4])
      stageContext.fillRect(left,top,marqueeWidth,marqueeHeight)
      stageContext.strokeRect(left+1,top+1,marqueeWidth-2,marqueeHeight-2)
      stageContext.setLineDash([])
      stageContext.lineWidth=.5
      stageContext.strokeStyle='rgba(4,12,18,.85)'
      stageContext.strokeRect(left,top,marqueeWidth,marqueeHeight)
      stageContext.restore()
    }
    if(syncPanels)refreshPalette()
  }
  const applySnapshot=async snap=>{
    state.floating=null
    const previous=new Map(state.objects.map(object=>[object.id,object]))
    state.objects=(snap.objects||[]).map(object=>{
      const old=previous.get(object.id),reuse=old&&old.dataUrl===object.dataUrl
      return{...object,bitmap:reuse?old.bitmap:null,bitmapPromise:reuse?old.bitmapPromise:null,pixelCanvas:reuse?old.pixelCanvas:null,pixelCtx:reuse?old.pixelCtx:null,contentBounds:reuse?old.contentBounds:null,hitCtx:reuse?old.hitCtx:null}
    })
    setSelection(snap.selectedIds??snap.selected,snap.selected)
    Object.assign(state.canvas,snap.canvas||{})
    state.gridStep=clamp(Number(snap.gridStep)||1,1,64);state.majorEvery=clamp(Number(snap.majorEvery)||8,1,64)
    state.grid={...state.grid,...(snap.grid||{})}
    state.showGrid=snap.showGrid!==false;state.snapMove=snap.snapMove!==false
    await Promise.all(state.objects.map(ensureObjectBitmap))
    const editingObject=state.editing!=null?state.objects.find(item=>item.id===state.editing):null
    state.selection=editingObject&&snap.selection&&snap.selection.width===editingObject.width&&snap.selection.height===editingObject.height?cloneSelection(snap.selection):createSelection()
    if(editingObject){try{await preparePixelCanvas(editingObject)}catch{render();refreshPalette();return}}
    render();refreshPalette()
  }
  const undo=async()=>{
    if(cancelFloating()){toast('已取消粘贴');return}
    if(!state.history.length)return
    state.future.push(snapshot());await applySnapshot(state.history.pop());lastSnapshot=snapshot();persist()
  }
  const redo=async()=>{if(!state.future.length)return;state.history.push(snapshot());await applySnapshot(state.future.pop());lastSnapshot=snapshot();persist()}
  const animateCameraTo=target=>{
    if(cameraAnimation)cancelAnimationFrame(cameraAnimation)
    const from={...state.camera},started=performance.now(),duration=220
    const step=now=>{
      const progress=Math.min(1,(now-started)/duration),eased=1-Math.pow(1-progress,3)
      state.camera={x:from.x+(target.x-from.x)*eased,y:from.y+(target.y-from.y)*eased,scale:from.scale+(target.scale-from.scale)*eased}
      render(false);cameraAnimation=progress<1?requestAnimationFrame(step):null
    }
    cameraAnimation=requestAnimationFrame(step)
  }
  const fitRectInView=rect=>{
    const width=Math.max(1,stage.clientWidth),height=Math.max(1,stage.clientHeight)
    const padding=Math.min(72,Math.max(28,Math.min(width,height)*.12))
    const scale=clamp(Math.min((width-padding*2)/Math.max(1,rect.w),(height-padding*2)/Math.max(1,rect.h)),.2,50)
    animateCameraTo({x:rect.x+rect.w/2,y:rect.y+rect.h/2,scale})
  }
  const fitAllContent=()=>{
    if(!state.objects.length){toast('画布是空的','error');return}
    const rects=state.objects.map(objectContentBounds)
    fitRectInView({x:Math.min(...rects.map(rect=>rect.x)),y:Math.min(...rects.map(rect=>rect.y)),w:Math.max(...rects.map(rect=>rect.x+rect.w))-Math.min(...rects.map(rect=>rect.x)),h:Math.max(...rects.map(rect=>rect.y+rect.h))-Math.min(...rects.map(rect=>rect.y))})
  }
  const fitRectWorld=rect=>fitRectInView(rect)
  const contentCenter=()=>{
    if(!state.objects.length)return null
    const rects=state.objects.map(objectContentBounds)
    const left=Math.min(...rects.map(rect=>rect.x))
    const top=Math.min(...rects.map(rect=>rect.y))
    const right=Math.max(...rects.map(rect=>rect.x+rect.w))
    const bottom=Math.max(...rects.map(rect=>rect.y+rect.h))
    return{x:(left+right)/2,y:(top+bottom)/2}
  }
  const centerContent=()=>{
    const center=contentCenter()
    if(!center)return false
    state.camera.x=center.x
    state.camera.y=center.y
    return true
  }
  const centerContentWhenReady=()=>{
    if(!stage)return
    suspendRender=true
    Promise.all(state.objects.map(ensureObjectBitmap)).finally(()=>{
      suspendRender=false
      if(!stage)return
      centerContent()
      render()
      persist()
    })
  }
  const setFocusMode=value=>{state.focusMode=Boolean(value);render()}
  const toggleFrameVisible=()=>{state.frameVisible=!state.frameVisible;render()}
  const toggleSelectionVisible=()=>{state.selectionVisible=!state.selectionVisible;render()}
  const focusSelected=()=>{
    const bounds=selectionBounds(selectedObjects())
    if(!bounds){toast('先选中一个图层，再按 F 聚焦','error');return}
    if(!state.focusMode)setFocusMode(true)
    requestAnimationFrame(()=>requestAnimationFrame(()=>fitRectInView(bounds)))
    toast('已聚焦选中内容')
  }
  const selectionBounds=(objects=selectedObjects())=>{
    if(!objects.length)return null
    const rects=objects.map(objectContentBounds)
    return{x:Math.min(...rects.map(rect=>rect.x)),y:Math.min(...rects.map(rect=>rect.y)),w:Math.max(...rects.map(rect=>rect.x+rect.w))-Math.min(...rects.map(rect=>rect.x)),h:Math.max(...rects.map(rect=>rect.y+rect.h))-Math.min(...rects.map(rect=>rect.y))}
  }
  const hit=point=>{
    for(const object of[...state.objects].sort((a,b)=>b.z-a.z)){
      const content=objectContentBounds(object)
      if(point.x>=content.x&&point.x<=content.x+content.w&&point.y>=content.y&&point.y<=content.y+content.h)return object
    }
    return null
  }
  const addObject=(asset,point)=>{
    if(state.floating)flattenFloating()
    if(state.editing!=null)state.editing=null
    const maxZ=state.objects.reduce((max,object)=>Math.max(max,object.z),0)
    const centerX=point?point.x:state.camera.x,centerY=point?point.y:state.camera.y
    const object={id:nextId++,name:uniqueName(asset.name),dataUrl:asset.dataUrl,width:asset.width,height:asset.height,x:snap(centerX-asset.width/2),y:snap(centerY-asset.height/2),z:maxZ+1,bitmap:asset.bitmap||null,bitmapPromise:null}
    state.objects.push(object);setSelection([object.id],object.id);ensureObjectBitmap(object);commit();render();refreshPalette()
  }
  const addAsset=asset=>{
    const entry={...asset,id:asset.id??nextId++}
    state.assets.push(entry)
    commit()
    return entry
  }
  const addAssets=assets=>assets.forEach(asset=>addObject(addAsset(asset)))
  const removeAsset=id=>{state.assets=state.assets.filter(asset=>asset.id!==id);persist()}
  const renameAsset=(asset,name)=>{asset.name=name;persist();toast('素材已重命名')}
  const removeSelected=()=>{
    const doomed=new Set(selectedObjects().map(object=>object.id))
    if(!doomed.size)return
    state.floating=null
    state.objects=state.objects.filter(object=>!doomed.has(object.id));setSelection([]);commit();render();refreshPalette()
  }
  const duplicate=()=>{
    const objects=selectedObjects();if(!objects.length)return
    let maxZ=state.objects.reduce((max,item)=>Math.max(max,item.z),0)
    const copies=objects.map(object=>({...serializeObject(object),id:nextId++,name:uniqueName(`${object.name} 副本`),x:snap(object.x+state.gridStep*2),y:snap(object.y+state.gridStep*2),z:maxZ+1,bitmap:null,bitmapPromise:null}))
    state.objects.push(...copies);setSelection(copies.map(copy=>copy.id),copies[copies.length-1].id);copies.forEach(ensureObjectBitmap);commit();render();refreshPalette()
  }
  const clearLayerClipboard=()=>{state.clipboard=null}
  const clearPixelClipboard=()=>{pixelClipboard=null;state.pixelClipboardReady=false}
  const copySelected=()=>{
    if(state.floating){
      clearLayerClipboard()
      pixelClipboard={bitmap:copyCanvas(state.floating.bitmap),width:state.floating.width,height:state.floating.height,x:Math.round(state.floating.x),y:Math.round(state.floating.y)}
      state.pixelClipboardReady=true
      toast('已复制粘贴内容')
      return
    }
    if(state.editing!=null&&state.selection.count&&copySelectionToClipboard())return
    const objects=selectedObjects();if(!objects.length)return
    clearPixelClipboard()
    state.clipboard={items:objects.map(serializeObject)}
    toast('已复制')
  }
  const pasteOrClipboardImage=(options={})=>{
    if(pixelClipboard&&pastePixelSelection())return true
    if(state.clipboard&&paste())return true
    if(!options?.silent)toast(state.editing!=null?'先框选一块区域并复制':'剪贴板里没有可粘贴的图层','error')
    return false
  }
  const paste=()=>{
    const items=state.clipboard?.items||[];if(!items.length)return false
    let maxZ=state.objects.reduce((max,item)=>Math.max(max,item.z),0)
    const copies=items.map(item=>({...item,id:nextId++,name:uniqueName(`${item.name} 副本`),x:snap(item.x+state.gridStep*2),y:snap(item.y+state.gridStep*2),z:maxZ+1,bitmap:null,bitmapPromise:null}))
    state.clipboard=null
    state.objects.push(...copies);setSelection(copies.map(copy=>copy.id),copies[copies.length-1].id);copies.forEach(ensureObjectBitmap);commit();render();refreshPalette()
    return true
  }
  const reorder=direction=>{
    const objects=selectedObjects();if(!objects.length)return
    if(direction==='front'){let z=Math.max(...state.objects.map(item=>item.z))+1;for(const object of objects)object.z=z++}
    else{let z=Math.min(...state.objects.map(item=>item.z))-objects.length;for(const object of objects)object.z=z++}
    commit();render()
  }
  const reorderObjects=(fromObject,toObject)=>{
    const sorted=[...state.objects].sort((a,b)=>b.z-a.z)
    const fromIndex=sorted.findIndex(object=>object.id===fromObject.id),toIndex=sorted.findIndex(object=>object.id===toObject.id)
    if(fromIndex<0||toIndex<0)return
    sorted.splice(toIndex,0,...sorted.splice(fromIndex,1))
    sorted.forEach((object,index)=>{object.z=sorted.length-index})
    commit();render()
  }
  const clearCanvas=()=>{if(!confirm('清空画布上的所有图片？'))return;state.floating=null;state.objects=[];setSelection([]);state.editing=null;commit();render();refreshPalette()}
  const saveProject=()=>{
    const blob=new Blob([JSON.stringify(projectData())],{type:'application/json'})
    const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download='pixel-assembly-vue.json';anchor.click();URL.revokeObjectURL(url)
  }
  const loadProjectFile=async event=>{
    const file=event.target.files?.[0];if(!file)return
    try{const data=JSON.parse(await file.text());applyProjectData(data)}catch(error){toast('项目导入失败','error')}
    event.target.value=''
  }
  const applyProjectData=data=>{
    state.floating=null
    state.objects=(data.objects||[]).map(object=>({...object,id:object.id||nextId++,bitmap:null,bitmapPromise:null,pixelCanvas:null,pixelCtx:null,contentBounds:null,hitCtx:null}))
    state.assets=(data.assets||[]).map(asset=>({...asset,bitmap:null}))
    nextId=Math.max(nextId,...state.objects.map(object=>object.id+1),...state.assets.map(asset=>asset.id+1))
    Object.assign(state.canvas,data.canvas||{})
    state.gridStep=clamp(Number(data.gridStep)||1,1,64);state.majorEvery=clamp(Number(data.majorEvery)||8,1,64)
    state.grid={...state.grid,...(data.grid||{})}
    state.showGrid=data.showGrid!==false;state.snapMove=data.snapMove!==false
    if(data.camera)Object.assign(state.camera,data.camera)
    setSelection(data.selectedIds??(data.selected!=null?[data.selected]:[]),data.selected)
    state.objects.forEach(ensureObjectBitmap)
    if(stage)centerContentWhenReady()
    else centerOnMount=true
    render();refreshPalette();persist()
    lastSnapshot=snapshot()
  }
  const updateGrid=value=>{state.gridStep=clamp(Number(value)||1,1,64);commit();render()}
  const updateMajorEvery=value=>{state.majorEvery=clamp(Number(value)||8,1,64);commit();render()}
  const updateShowGrid=value=>{state.showGrid=Boolean(value);commit();render()}
  const updateGridSettings=patch=>{state.grid={...state.grid,...patch};persist();render()}
  const updateSnapMove=value=>{state.snapMove=Boolean(value);commit();render()}
  const updateCanvas=value=>{Object.assign(state.canvas,value);commit();render()}
  const refreshPalette=()=>{
    const object=state.objects.find(item=>item.id===(state.editing??state.selected))
    if(!object?.bitmap){state.palette=[];return}
    const canvas=document.createElement('canvas');canvas.width=object.width;canvas.height=object.height
    const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(object.bitmap,0,0)
    const data=context.getImageData(0,0,canvas.width,canvas.height).data
    const counts=new Map()
    for(let index=0;index<data.length;index+=4){if(data[index+3]<16)continue;const color=`#${[data[index],data[index+1],data[index+2]].map(value=>value.toString(16).padStart(2,'0')).join('')}`;counts.set(color,(counts.get(color)||0)+1)}
    state.palette=[...counts.entries()].map(([color,count])=>({color,count})).sort((a,b)=>b.count-a.count).slice(0,160)
  }
  const setBrushColor=color=>{state.brush.color=color;state.brush.mode='paint';refreshPalette();if(state.editing==null&&state.selected!=null)enterEdit(state.selected)}
  const pickCanvasColor=color=>{setBrushColor(color);pickColorHandler?.(color)}
  const selectObject=(id,options={})=>{
    if(options.toggle){toggleSelection(id);render();refreshPalette();return}
    setSelection([id],id);render();refreshPalette()
  }
  const applyBrushColor=color=>{state.brush.color=color;state.brush.mode='paint';refreshPalette();render(false)}
  const applyBrushSize=value=>{state.brush.size=clamp(Math.round(Number(value)||1),1,32);render(false)}
  const setOverlay=(bitmap,opacity=1)=>{state.overlay=bitmap?{bitmap,opacity:clamp(Number(opacity)||0,0,1)}:null;render(false)}
  const clearOverlay=()=>{state.overlay=null;render(false)}
  const applyWandTolerance=value=>{state.brush.tolerance=clamp(Math.round(Number(value)||0),0,255);render(false)}
  const toggleBrushMode=()=>{state.brush.mode=state.brush.mode==='erase'?'paint':'erase';render(false)}
  const cycleSelectionMode=()=>{state.brush.mode=state.brush.mode==='select-rect'?'select-wand':'select-rect';render(false)}
  const setBrushMode=mode=>{state.brush.mode=['paint','erase','picker','select-rect','select-wand'].includes(mode)?mode:'paint';render(false)}
  const preparePixelCanvas=async object=>{
    if(object.pixelCanvas)return object
    if(!object.bitmap)await ensureObjectBitmap(object)
    if(!object.bitmap)throw new Error('像素图层尚未加载完成')
    const canvas=document.createElement('canvas');canvas.width=object.width;canvas.height=object.height
    const context=canvas.getContext('2d',{willReadFrequently:true});context.imageSmoothingEnabled=false;context.drawImage(object.bitmap,0,0)
    object.pixelCanvas=canvas;object.pixelCtx=context;return object
  }
  const stampBrush=(object,local)=>{
    const size=state.brush.size,half=Math.floor(size/2)
    const point={x:local.x,y:local.y}
    if(state.brush.mode==='erase'){
      const left=point.x-half,top=point.y-half
      const x0=Math.max(0,left),y0=Math.max(0,top)
      const x1=Math.min(object.width,left+size),y1=Math.min(object.height,top+size)
      if(x1<=x0||y1<=y0)return null
      object.pixelCtx.clearRect(x0,y0,x1-x0,y1-y0)
      object.boundsData=null;refreshContentBounds(object)
      return{local:{x:point.x,y:point.y},left:0,top:0,changed:true}
    }
    const expansion=expandLayerToLocalRect(object,point.x-half,point.y-half,point.x-half+size,point.y-half+size)
    if(!expansion)return null
    const context=object.pixelCtx
    const x=point.x-half-expansion.left,y=point.y-half-expansion.top
    context.fillStyle=state.brush.color;context.fillRect(x,y,size,size)
    object.boundsData=null;refreshContentBounds(object)
    return{local:{x:point.x-expansion.left,y:point.y-expansion.top},left:expansion.left,top:expansion.top,changed:expansion.changed}
  }
  const SELECT_MODES=['select-rect','select-wand']
  const isSelectMode=mode=>SELECT_MODES.includes(mode)
  const selectionOp=event=>event.shiftKey?'add':(event.ctrlKey||event.metaKey)?'subtract':'replace'
  const updateDragSelectionOp=(target,event)=>{
    if(event.shiftKey)target.op='add'
    else if(event.ctrlKey||event.metaKey)target.op='subtract'
  }
  const resetSelection=()=>{state.selection=createSelection()}
  const selectionObject=()=>state.objects.find(item=>item.id===state.editing)
  const setSelectionMask=(mask,object,op)=>{
    if(!mask)return
    state.selection=combineSelection(state.selection,mask,op,object.width,object.height)
    render(false)
  }
  const pickWandSelection=(object,local,op)=>{
    if(!object.pixelCtx)return
    const image=object.pixelCtx.getImageData(0,0,object.width,object.height)
    const mask=wandMask(image,object.width,object.height,local.x,local.y,state.brush.tolerance)
    if(!mask){if(op==='replace'){state.selection=createSelection()};render(false);return}
    setSelectionMask(mask,object,op)
  }
  const pickWandTrail=(object,fromPoint,toPoint,op,sourceSelection)=>{
    if(!object.pixelCtx)return false
    const source=object.pixelCtx.getImageData(0,0,object.width,object.height)
    let changed=false
    const sameSize=sourceSelection?.mask&&sourceSelection.width===object.width&&sourceSelection.height===object.height
    const out=op==='replace'
      ? new Uint8Array(object.width*object.height)
      : (sameSize?new Uint8Array(sourceSelection.mask):new Uint8Array(object.width*object.height))
    let x=clamp(fromPoint.x,0,object.width-1),y=clamp(fromPoint.y,0,object.height-1)
    const targetX=clamp(toPoint.x,0,object.width-1),targetY=clamp(toPoint.y,0,object.height-1)
    const dx=Math.abs(targetX-x),sx=x<targetX?1:-1,dy=-Math.abs(targetY-y),sy=y<targetY?1:-1
    let error=dx+dy
    while(true){
      if(op==='replace')out.fill(0)
      const mask=wandMask(source,object.width,object.height,x,y,state.brush.tolerance)
      if(mask){
        if(op==='subtract'){
          for(let index=0;index<out.length;index+=1)if(mask[index])out[index]=0
        }else{
          for(let index=0;index<mask.length;index+=1)if(mask[index])out[index]=1
        }
        changed=true
      }
      if(x===targetX&&y===targetY)break
      const doubled=error*2
      if(doubled>=dy){error+=dy;x+=sx}
      if(doubled<=dx){error+=dx;y+=sy}
    }
    if(!changed)return false
    state.selection=buildSelection(out,object.width,object.height)
    render(false)
    return true
  }
  const clearSelection=(commitChange=true)=>{
    if(state.floating)return flattenFloating(commitChange)
    if(!state.selection.count)return false
    state.selection=createSelection()
    if(commitChange)commit()
    render(false)
    return true
  }
  const invertSelection=()=>{
    const object=selectionObject()
    if(!object?.pixelCtx)return false
    const width=object.width,height=object.height
    const bounds=object.contentBounds||refreshContentBounds(object)
    if(!bounds||!bounds.w||!bounds.h){
      state.selection=createSelection()
      render(false)
      return true
    }
    const current=state.selection
    const sameSize=current?.mask&&current.width===width&&current.height===height
    const mask=new Uint8Array(width*height)
    const left=Math.max(0,bounds.x),top=Math.max(0,bounds.y)
    const right=Math.min(width,bounds.x+bounds.w),bottom=Math.min(height,bounds.y+bounds.h)
    for(let y=top;y<bottom;y+=1){
      for(let x=left;x<right;x+=1){
        const index=y*width+x
        mask[index]=sameSize&&current.mask[index]?0:1
      }
    }
    state.selection=buildSelection(mask,width,height)
    render(false)
    return true
  }
  const selectionTarget=()=>{
    const object=selectionObject(),selection=state.selection
    if(!object?.pixelCtx||!selection.count||!selection.mask)return null
    if(selection.width!==object.width||selection.height!==object.height)return null
    return{object,selection}
  }
  const copyCanvas=source=>{
    const canvas=document.createElement('canvas')
    canvas.width=source.width;canvas.height=source.height
    const context=canvas.getContext('2d')
    context.imageSmoothingEnabled=false
    context.drawImage(source,0,0)
    return canvas
  }
  const selectionLocalBounds=selection=>{
    if(!selection?.mask?.length)return null
    let minX=selection.width,minY=selection.height,maxX=-1,maxY=-1
    for(let y=0;y<selection.height;y+=1)for(let x=0;x<selection.width;x+=1){
      if(!selection.mask[y*selection.width+x])continue
      minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)
    }
    if(maxX<0)return null
    return{x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1}
  }
  const copySelectionToClipboard=()=>{
    const target=selectionTarget()
    if(!target)return false
    const bounds=selectionLocalBounds(target.selection)
    if(!bounds)return false
    const source=target.object.pixelCtx.getImageData(bounds.x,bounds.y,bounds.w,bounds.h)
    const canvas=document.createElement('canvas')
    canvas.width=bounds.w;canvas.height=bounds.h
    const context=canvas.getContext('2d')
    const image=context.createImageData(bounds.w,bounds.h)
    for(let y=0;y<bounds.h;y+=1)for(let x=0;x<bounds.w;x+=1){
      if(!target.selection.mask[(bounds.y+y)*target.selection.width+bounds.x+x])continue
      const at=(y*bounds.w+x)*4
      image.data[at]=source.data[at]
      image.data[at+1]=source.data[at+1]
      image.data[at+2]=source.data[at+2]
      image.data[at+3]=source.data[at+3]
    }
    context.putImageData(image,0,0)
    clearLayerClipboard()
    pixelClipboard={bitmap:canvas,width:bounds.w,height:bounds.h,x:bounds.x,y:bounds.y}
    state.pixelClipboardReady=true
    toast(`已复制选区 ${target.selection.count} px`)
    return true
  }
  const flattenFloating=(commitChange=true)=>{
    const floating=state.floating
    if(!floating)return false
    const object=selectionObject()
    if(object?.pixelCtx){
      const left=Math.round(floating.x),top=Math.round(floating.y)
      const minX=Math.min(0,left),minY=Math.min(0,top)
      const width=Math.max(object.width,left+floating.width)-minX
      const height=Math.max(object.height,top+floating.height)-minY
      if(width>MAX_DIMENSION||height>MAX_DIMENSION){toast('粘贴范围太大，无法扩展图层','error');return false}
      if(width!==object.width||height!==object.height){
        const canvas=document.createElement('canvas')
        canvas.width=width;canvas.height=height
        const context=canvas.getContext('2d',{willReadFrequently:true})
        context.imageSmoothingEnabled=false
        context.drawImage(object.pixelCanvas,-minX,-minY)
        object.x+=minX;object.y+=minY
        object.width=width;object.height=height
        object.pixelCanvas=canvas;object.pixelCtx=context
      }
      object.pixelCtx.imageSmoothingEnabled=false
      object.pixelCtx.drawImage(floating.bitmap,left-minX,top-minY)
      syncObjectPixels(object)
      if(commitChange)commit()
    }
    state.floating=null
    state.selection=createSelection()
    render();refreshPalette()
    return true
  }
  const cancelFloating=()=>{
    const floating=state.floating
    if(!floating)return false
    state.selection=floating.sourceSelection||createSelection()
    state.floating=null
    render();refreshPalette()
    return true
  }
  const confirmFloating=()=>state.floating?flattenFloating():false
  const pastePixelSelection=()=>{
    if(state.editing==null||!pixelClipboard)return false
    const object=selectionObject()
    if(!object?.pixelCtx)return false
    if(state.floating)flattenFloating()
    const sourceSelection=cloneSelection(state.selection)
    const clip=pixelClipboard
    const offset=Math.max(1,Math.min(4,Number(state.gridStep)||1))
    const x=clip.x+offset
    const y=clip.y+offset
    state.floating={bitmap:copyCanvas(clip.bitmap),width:clip.width,height:clip.height,x,y,sourceSelection}
    state.selection=createSelection()
    clearPixelClipboard()
    render();refreshPalette()
    toast('已粘贴选区，拖动后点击空白处放下')
    return true
  }
  const commitSelectionPixels=object=>{
    syncObjectPixels(object);commit();render();refreshPalette()
  }
  const deleteSelectionPixels=()=>{
    const target=selectionTarget()
    if(!target)return false
    clearMaskedPixels(target.object.pixelCtx,target.selection.mask,target.object.width,target.object.height)
    commitSelectionPixels(target.object)
    return true
  }
  const fillSelection=color=>{
    const target=selectionTarget()
    if(!target)return false
    fillMaskedPixels(target.object.pixelCtx,target.selection.mask,target.object.width,target.object.height,hexToRgb(color||state.brush.color))
    commitSelectionPixels(target.object)
    return true
  }
  const layerPixelUnclamped=(object,point)=>({x:Math.floor(point.x-object.x),y:Math.floor(point.y-object.y)})
  const layerPixel=(object,point)=>({x:clamp(Math.floor(point.x-object.x),0,object.width-1),y:clamp(Math.floor(point.y-object.y),0,object.height-1)})
  const pointInSelection=(object,point)=>{
    const selection=state.selection
    if(!selection?.count||!selection.mask||selection.width!==object.width||selection.height!==object.height)return false
    const local=layerPixelUnclamped(object,point)
    if(local.x<0||local.y<0||local.x>=object.width||local.y>=object.height)return false
    return Boolean(selection.mask[local.y*object.width+local.x])
  }
  const expandLayerToLocalRect=(object,minX,minY,maxX,maxY)=>{
    const left=Math.min(0,Math.floor(minX)),top=Math.min(0,Math.floor(minY))
    const right=Math.max(object.width,Math.ceil(maxX)),bottom=Math.max(object.height,Math.ceil(maxY))
    if(left===0&&top===0&&right===object.width&&bottom===object.height)return{left:0,top:0,changed:false}
    const width=right-left,height=bottom-top
    if(width>MAX_DIMENSION||height>MAX_DIMENSION){toast('绘制范围太大，无法扩展图层','error');return null}
    const oldWidth=object.width,oldHeight=object.height
    const canvas=document.createElement('canvas')
    canvas.width=width;canvas.height=height
    const context=canvas.getContext('2d',{willReadFrequently:true})
    context.imageSmoothingEnabled=false
    context.drawImage(object.pixelCanvas,-left,-top)
    object.x+=left;object.y+=top;object.width=width;object.height=height
    object.pixelCanvas=canvas;object.pixelCtx=context;object.bitmap=canvas
    if(object.contentBounds)object.contentBounds={...object.contentBounds,x:object.contentBounds.x-left,y:object.contentBounds.y-top}
    const selection=state.selection
    if(selection?.mask&&selection.width===oldWidth&&selection.height===oldHeight){
      const mask=new Uint8Array(width*height)
      for(let y=0;y<oldHeight;y+=1)for(let x=0;x<oldWidth;x+=1)if(selection.mask[y*oldWidth+x])mask[(y-top)*width+(x-left)]=1
      state.selection=buildSelection(mask,width,height)
    }
    if(drag&&drag.id===object.id&&(drag.type==='paint'||drag.type==='edit-select'||drag.type==='wand')){
      if(drag.last){drag.last.x-=left;drag.last.y-=top}
      if(drag.start){drag.start.x-=left;drag.start.y-=top}
      if(drag.current){drag.current.x-=left;drag.current.y-=top}
    }
    return{left,top,changed:true}
  }
  const drawBrushLine=(object,from,to)=>{
    const first=stampBrush(object,from)
    if(!first)return null
    const target={x:to.x-first.left,y:to.y-first.top}
    const second=stampBrush(object,target)
    return second?.local||null
  }
  const brushHitRect=object=>{
    if(!object||state.editing==null||isSelectMode(state.brush.mode)||state.brush.mode==='picker'||!brushPointer)return null
    const rect=stage.getBoundingClientRect(),point=screenToWorld(brushPointer.x,brushPointer.y)
    const local=layerPixelUnclamped(object,point)
    const side=Math.max(1,Math.round(Number(state.brush.size)||1))
    const left=local.x-Math.floor(side/2),top=local.y-Math.floor(side/2)
    return{left:object.x+left,top:object.y+top,width:side,height:side,mode:state.brush.mode}
  }
  const enterEdit=id=>{
    if(state.floating)flattenFloating()
    const object=state.objects.find(item=>item.id===id);if(!object)return
    state.editing=id;state.brushCursor.visible=false;setSelection([id],id);state.brush.mode='paint';resetSelection();preparePixelCanvas(object).then(()=>{render();refreshPalette()});toast('已进入图层编辑')
  }
  const exitEdit=()=>{
    if(state.editing==null)return
    if(state.floating)flattenFloating(false)
    const object=state.objects.find(item=>item.id===state.editing)
    if(object?.pixelCanvas){syncObjectPixels(object);object.pixelCanvas=null;object.pixelCtx=null;commit()}
    state.editing=null;state.brushCursor.visible=false;resetSelection();render();refreshPalette();toast('已完成图层编辑')
  }
  const toggleEditCurrent=()=>{if(state.editing!=null)exitEdit();else if(state.selected!=null)enterEdit(state.selected);else toast('先选中一个图层','error')}
  const clearLayerPixels=()=>{
    const object=state.objects.find(item=>item.id===state.editing);if(!object?.pixelCtx)return
    state.floating=null
    object.pixelCtx.clearRect(0,0,object.width,object.height);syncObjectPixels(object);commit();render();refreshPalette()
  }
  const removeColorFromLayer=color=>{
    const object=state.objects.find(item=>item.id===state.editing);if(!object?.pixelCtx)return
    state.floating=null
    const imageData=object.pixelCtx.getImageData(0,0,object.width,object.height)
    for(let index=0;index<imageData.data.length;index+=4){
      if(imageData.data[index+3]<16)continue
      const current=`#${[imageData.data[index],imageData.data[index+1],imageData.data[index+2]].map(value=>value.toString(16).padStart(2,'0')).join('')}`
      if(current===color){imageData.data[index]=0;imageData.data[index+1]=0;imageData.data[index+2]=0;imageData.data[index+3]=0}
    }
    object.pixelCtx.putImageData(imageData,0,0);syncObjectPixels(object);commit();render();refreshPalette()
  }
  const loadSamples=async()=>{
    const samples=[['头部','assets/r1_h.png'],['身体','assets/r1_b.png'],['腿 / 鞋','assets/r1_f.png']]
    for(const [name,src] of samples){
      const response=await fetch(src,{cache:'no-store'});if(!response.ok)throw new Error(`无法读取 ${src}`)
      const blob=await response.blob(),bitmap=await decodeImageBlob(blob)
      const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height
      canvas.getContext('2d').drawImage(bitmap,0,0)
      addAsset({id:nextId++,name,dataUrl:canvas.toDataURL('image/png'),width:bitmap.width,height:bitmap.height,componentCount:1,bitmap})
    }
    toast('示例素材已加载')
  }
  const bindStage=element=>{
    stage=element;stageContext=element.getContext('2d')
    checkerPattern=null
    stage.addEventListener('pointerdown',handlePointerDown)
    stage.addEventListener('pointermove',handlePointerMove)
    stage.addEventListener('pointerup',endDrag)
    stage.addEventListener('pointercancel',endDrag)
    stage.addEventListener('wheel',handleWheel,{passive:false})
    stage.addEventListener('pointerleave',handlePointerLeave)
    stage.addEventListener('contextmenu',event=>event.preventDefault())
    if(typeof ResizeObserver!=='undefined'){
      stageResizeObserver=new ResizeObserver(()=>render())
      stageResizeObserver.observe(element)
    }
    if(centerOnMount){
      centerOnMount=false
      centerContentWhenReady()
      return
    }
    render()
  }
  const unbindStage=()=>{
    if(!stage)return
    stageResizeObserver?.disconnect();stageResizeObserver=null
    stage.removeEventListener('pointerdown',handlePointerDown);stage.removeEventListener('pointermove',handlePointerMove)
    stage.removeEventListener('pointerup',endDrag);stage.removeEventListener('pointercancel',endDrag)
    stage.removeEventListener('wheel',handleWheel);stage.removeEventListener('pointerleave',handlePointerLeave);stage=null;stageContext=null
  }
  const handlePointerDown=event=>{
    if(!stage)return
    if(state.editing!=null){const rect=stage.getBoundingClientRect();state.brushCursor.x=event.clientX-rect.left;state.brushCursor.y=event.clientY-rect.top;state.brushCursor.visible=true}
    if(event.button===2||event.button===1){event.preventDefault();stage.setPointerCapture(event.pointerId);drag={type:'pan',startX:event.clientX,startY:event.clientY,cameraX:state.camera.x,cameraY:state.camera.y};return}
    if(event.button!==0)return
    const rect=stage.getBoundingClientRect(),point=screenToWorld(event.clientX-rect.left,event.clientY-rect.top)
    stage.setPointerCapture(event.pointerId)
    if(state.editing!=null){
      const object=state.objects.find(item=>item.id===state.editing);if(!object)return
      if(state.selection.count&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!pointInSelection(object,point)){
        state.selection=createSelection()
        render(false)
      }
      if(state.floating){
        const floating=state.floating
        const inside=point.x>=object.x+floating.x&&point.y>=object.y+floating.y&&point.x<object.x+floating.x+floating.width&&point.y<object.y+floating.y+floating.height
        if(inside){
          drag={type:'floating',start:point,originX:floating.x,originY:floating.y,changed:false}
          render(false)
          return
        }
        flattenFloating()
        const outsideLayer=point.x<object.x||point.y<object.y||point.x>=object.x+object.width||point.y>=object.y+object.height
        if(outsideLayer){render(false);return}
      }
      const insideLayer=point.x>=object.x&&point.y>=object.y&&point.x<object.x+object.width&&point.y<object.y+object.height
      if(!insideLayer&&state.brush.mode==='picker'){render(false);return}
      const local=state.brush.mode==='select-wand'?layerPixel(object,point):layerPixelUnclamped(object,point)
      if(state.brush.mode==='picker'){
        const pixel=object.pixelCtx?.getImageData(local.x,local.y,1,1).data
        if(pixel&&pixel[3]>=16)pickCanvasColor(rgbToHex(pixel[0],pixel[1],pixel[2]))
        render(false);return
      }
      if(isSelectMode(state.brush.mode)){
        const op=selectionOp(event)
        const inside=point.x>=object.x&&point.y>=object.y&&point.x<object.x+object.width&&point.y<object.y+object.height
        if(state.brush.mode==='select-wand'){
          if(inside){
            pickWandSelection(object,local,op)
            drag={type:'wand',id:object.id,op,last:local,lastSelection:state.selection,time:performance.now(),changed:true}
          }
          else if(op==='replace'){state.selection=createSelection();render(false)}
          return
        }
        drag={type:'edit-select',id:object.id,start:local,current:local,op,changed:true}
        render(false)
        return
      }
      const stamp=stampBrush(object,local)
      if(!stamp)return
      drag={type:'paint',id:object.id,last:stamp.local,changed:true};render(false);return
    }
    const object=hit(point)
    if(object){
      if(event.shiftKey){
        drag={type:'marquee',start:point,current:point,base:[...state.selectedIds],containOnly:event.ctrlKey||event.metaKey,client:{x:event.clientX,y:event.clientY},moved:false,toggleId:object.id}
        render();refreshPalette();return
      }
      if(!isSelected(object.id))setSelection([object.id],object.id)
      const selected=selectedObjects()
      drag={type:'object',id:object.id,start:point,origins:selected.map(item=>({id:item.id,x:item.x,y:item.y})),bounds:selectionBounds(selected),blockSnap:event.ctrlKey||event.metaKey,changed:false}
      render();refreshPalette()
    }else if(event.shiftKey){drag={type:'marquee',start:point,current:point,base:[...state.selectedIds],containOnly:event.ctrlKey||event.metaKey,client:{x:event.clientX,y:event.clientY},moved:false}}
    else{drag={type:'pan',startX:event.clientX,startY:event.clientY,cameraX:state.camera.x,cameraY:state.camera.y};setSelection([]);render();refreshPalette()}
  }
  const handlePointerMove=event=>{
    if(!stage)return
    if(state.editing!=null){const rect=stage.getBoundingClientRect();brushPointer={x:event.clientX-rect.left,y:event.clientY-rect.top};state.brushCursor.x=brushPointer.x;state.brushCursor.y=brushPointer.y;state.brushCursor.visible=true}
    if(state.editing!=null&&!drag){
      const object=state.objects.find(item=>item.id===state.editing)
      const rect=stage.getBoundingClientRect(),point=screenToWorld(event.clientX-rect.left,event.clientY-rect.top)
      const inside=object&&point.x>=object.x&&point.y>=object.y&&point.x<object.x+object.width&&point.y<object.y+object.height
      if(inside){const local=layerPixel(object,point),pixel=object.pixelCtx?.getImageData(Math.floor(local.x),Math.floor(local.y),1,1).data;state.hoverColor=pixel&&pixel[3]>=1?rgbToHex(pixel[0],pixel[1],pixel[2]):null}
      else state.hoverColor=null
      render(false)
    }
    if(!drag)return
    if(drag.type==='floating'){
      const object=selectionObject(),floating=state.floating
      if(!object||!floating)return
      const rect=stage.getBoundingClientRect(),point=screenToWorld(event.clientX-rect.left,event.clientY-rect.top)
      const x=Math.round(drag.originX+point.x-drag.start.x)
      const y=Math.round(drag.originY+point.y-drag.start.y)
      if(x===floating.x&&y===floating.y)return
      floating.x=x;floating.y=y;drag.changed=true;render(false);return
    }
    if(drag.type==='paint'){const object=state.objects.find(item=>item.id===drag.id);if(!object?.pixelCanvas)return;const rect=stage.getBoundingClientRect(),point=screenToWorld(event.clientX-rect.left,event.clientY-rect.top),local=layerPixelUnclamped(object,point),next=drawBrushLine(object,drag.last,local);if(next)drag.last=next;drag.changed=true;render(false);return}
    if(drag.type==='wand'){
      const object=state.objects.find(item=>item.id===drag.id);if(!object?.pixelCtx)return
      const rect=stage.getBoundingClientRect(),point=screenToWorld(event.clientX-rect.left,event.clientY-rect.top)
      const inside=point.x>=object.x&&point.y>=object.y&&point.x<object.x+object.width&&point.y<object.y+object.height
      if(!inside)return
      const local=layerPixel(object,point)
      updateDragSelectionOp(drag,event)
      if(local.x===drag.last.x&&local.y===drag.last.y)return
      const now=performance.now()
      if(now-drag.time<45)return
      if(pickWandTrail(object,drag.last,local,drag.op,drag.lastSelection)){
        drag.lastSelection=state.selection
        drag.last=local
        drag.time=now
        drag.changed=true
      }
      return
    }
    if(drag.type==='edit-select'){
      const object=state.objects.find(item=>item.id===drag.id);if(!object)return
      const rect=stage.getBoundingClientRect(),point=screenToWorld(event.clientX-rect.left,event.clientY-rect.top)
      updateDragSelectionOp(drag,event)
      drag.current=layerPixelUnclamped(object,point);drag.changed=true;render(false);return
    }
    if(drag.type==='pan'){state.camera.x=drag.cameraX-(event.clientX-drag.startX)/state.camera.scale;state.camera.y=drag.cameraY-(event.clientY-drag.startY)/state.camera.scale;render(false);return}
    if(drag.type==='marquee'){
      const rect=stage.getBoundingClientRect(),point=screenToWorld(event.clientX-rect.left,event.clientY-rect.top)
      drag.current=point
      if(Math.hypot(event.clientX-drag.client.x,event.clientY-drag.client.y)>3)drag.moved=true
      const hits=state.objects.filter(object=>{
        const content=objectContentBounds(object)
        return drag.containOnly?(content.x>=Math.min(drag.start.x,point.x)&&content.y>=Math.min(drag.start.y,point.y)&&content.x+content.w<=Math.max(drag.start.x,point.x)&&content.y+content.h<=Math.max(drag.start.y,point.y)):content.x<Math.max(drag.start.x,point.x)&&content.x+content.w>Math.min(drag.start.x,point.x)&&content.y<Math.max(drag.start.y,point.y)&&content.y+content.h>Math.min(drag.start.y,point.y)
      }).map(object=>object.id)
      setSelection([...new Set([...drag.base,...hits])],hits.at(-1)||null);render(false);return
    }
    const object=state.objects.find(item=>item.id===drag.id);if(!object)return
    const rect=stage.getBoundingClientRect(),point=screenToWorld(event.clientX-rect.left,event.clientY-rect.top)
    const dx=point.x-drag.start.x,dy=point.y-drag.start.y,anchor=drag.origins.find(item=>item.id===drag.id)
    if(!anchor)return
    const deltaX=drag.blockSnap&&drag.bounds?snap(drag.bounds.x+dx)-drag.bounds.x:snap(anchor.x+dx)-anchor.x
    const deltaY=drag.blockSnap&&drag.bounds?snap(drag.bounds.y+dy)-drag.bounds.y:snap(anchor.y+dy)-anchor.y
    for(const origin of drag.origins){const target=state.objects.find(item=>item.id===origin.id);if(target){target.x=origin.x+deltaX;target.y=origin.y+deltaY}}
    drag.changed=true;render(false)
  }
  const endDrag=()=>{
    if(!drag)return
    if(drag.type==='floating'){drag=null;render();return}
    if(drag.type==='wand'){if(drag.changed)commit();drag=null;return}
    if(drag.type==='object'&&drag.changed)commit()
    if(drag.type==='paint'&&drag.changed){const object=state.objects.find(item=>item.id===drag.id);if(object?.pixelCanvas){syncObjectPixels(object);commit();render();refreshPalette()}}
    if(drag.type==='edit-select'){
      const object=state.objects.find(item=>item.id===drag.id)
      if(object?.pixelCtx&&drag.changed&&(drag.start.x!==drag.current.x||drag.start.y!==drag.current.y)){
        const minX=Math.min(drag.start.x,drag.current.x),minY=Math.min(drag.start.y,drag.current.y)
        const maxX=Math.max(drag.start.x,drag.current.x)+1,maxY=Math.max(drag.start.y,drag.current.y)+1
        if(expandLayerToLocalRect(object,minX,minY,maxX,maxY)){
          const mask=rectMask(object.width,object.height,drag.start,drag.current)
          setSelectionMask(mask,object,drag.op)
          commit()
        }
      }
      drag=null;render();return
    }
    if(drag.type==='marquee'){
      if(drag.toggleId&&!drag.moved)toggleSelection(drag.toggleId)
      drag=null;render();refreshPalette();return
    }
    drag=null
  }
  const handleWheel=event=>{
    if(!stage)return
    event.preventDefault()
    if(state.editing!=null&&(event.altKey||event.ctrlKey||event.metaKey)){if(event.deltaY)applyBrushSize(state.brush.size+(event.deltaY<0?1:-1));state.brushCursor.visible=true;return}
    const rect=stage.getBoundingClientRect(),before=screenToWorld(event.clientX-rect.left,event.clientY-rect.top)
    state.camera.scale=clamp(state.camera.scale*(event.deltaY<0?1.1:1/1.1),.2,50)
    const after=screenToWorld(event.clientX-rect.left,event.clientY-rect.top)
    state.camera.x+=before.x-after.x;state.camera.y+=before.y-after.y;render(false)
  }
  const handlePointerLeave=()=>{state.brushCursor.visible=false;state.hoverColor=null}
  const isTyping=()=>{
    const element=document.activeElement
    if(!element)return false
    if(element.tagName==='TEXTAREA'||element.tagName==='SELECT')return true
    if(element.tagName!=='INPUT')return false
    return !['range','checkbox','radio','button','color','file','submit','reset'].includes(element.type)
  }
  const editorApi=reactive({
    state,
    get objects(){return state.objects},
    get assets(){return state.assets},
    get selected(){return state.selected},
    get selectedIds(){return state.selectedIds},
    get editing(){return state.editing},
    get floating(){return state.floating},
    get canPasteSelection(){return Boolean(state.pixelClipboardReady)},
    get brush(){return state.brush},
    get hasSelection(){return state.selection.count>0},
    get selectionCount(){return state.selection.count},
    get selection(){return state.selection},
    get brushCursor(){return state.brushCursor},
    get hoverColor(){return state.hoverColor},
    get canvas(){return state.canvas},
    get palette(){return state.palette},
    get gridStep(){return state.gridStep},
    get majorEvery(){return state.majorEvery},
    get showGrid(){return state.showGrid},
    get grid(){return state.grid},
    get snapMove(){return state.snapMove},
    get camera(){return state.camera},
    get focusMode(){return state.focusMode},
    get frameVisible(){return state.frameVisible},
    get selectionVisible(){return state.selectionVisible},
    toggleSelectionVisible,
    get canUndo(){return state.history.length>0},
    get canRedo(){return state.future.length>0},
    setSelection,
    selectObject,
    selectedObjects,
    selectionBounds,
    undo,
    redo,
    copySelected,
    pasteOrClipboardImage,
    cancelFloating,
    confirmFloating,
    focusSelected,
    setFocusMode,
    toggleFrameVisible,
    fitAllContent,
    fitRectWorld,
    saveProject,
    loadProjectFile,
    canvasState,
    loadCanvasState,
    addObject,
    addAssets,
    addAsset,
    removeAsset,
    renameAsset,
    loadSamples,
    removeSelected,
    duplicate,
    reorder,
    reorderObjects,
    clearCanvas,
    updateGrid,
    updateMajorEvery,
    updateShowGrid,
    updateGridSettings,
    updateSnapMove,
    updateCanvas,
    get contentRect(){
      const object=state.objects[0]
      if(!object)return null
      if(object.contentBounds==null&&(object.pixelCanvas||object.bitmap))refreshContentBounds(object)
      const content=object.contentBounds
      if(!content||!content.w||!content.h)return null
      return{x:content.x,y:content.y,w:content.w,h:content.h}
    },
    render,
    setBrushColor,
    applyBrushColor,
    applyBrushSize,
    setOverlay,
    clearOverlay,
    applyWandTolerance,
    toggleBrushMode,
    cycleSelectionMode,
    setBrushMode,
    deleteSelectionPixels,
    fillSelection,
    clearSelection,
    invertSelection,
    enterEdit,
    exitEdit,
    toggleEditCurrent,
    clearLayerPixels,
    refreshPalette,
    removeColorFromLayer,
    bindStage,
    unbindStage,
    isTyping,
    setToastHandler: handler=>{toastHandler=handler}
  })
  if(canvasMode){
    state.canvas.background='#f7f5ef'
    state.canvas.transparent=true
    state.canvas.borderColor='#5aa9ff'
    state.canvas.borderWidth=1
    state.grid.smallVisible=false
    state.grid.largeVisible=false
    state.showGrid=false
    state.snapMove=false
    state.focusMode=false
    state.frameVisible=false
    state.selectionVisible=false
  }
  return editorApi
}
