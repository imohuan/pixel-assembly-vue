# Pixel Assembly

<img src="public/logo.png" alt="Pixel Assembly logo" width="96">

浏览器端的像素化与部件拆分工具，支持图片像素化、手动清理和孤岛分割。

![主界面](docs/images/main.png)

## 页面预览

### 像素化

![像素化](docs/images/pixelize-step.png)

### 手动清理

![手动清理](docs/images/cleanup-step.png)

### 部件分割

![部件分割](docs/images/split-step.png)

### 画布编辑

![画布编辑](docs/images/canvas-editor.png)

## 功能

- Perfect Pixel V2 像素化：自动网格识别，可手动设置输出宽度。
- 像素画布：绘制、擦除、选区、吸管、缩放与平移。
- 手动清理：在像素化后直接修改结果。
- 部件分割：支持 4 / 8 邻接、孤岛过滤和零散像素过滤。
- 资产导入：将分割后的部件直接加入画布。

## 开发

```bash
pnpm install
pnpm --filter @hxsg/pixel-assembly-vue dev
```

## 构建

```bash
pnpm --filter @hxsg/pixel-assembly-vue build
```
