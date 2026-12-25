import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

// 正式构建只允许加载软件自己的内容；开发时热更新要用内联脚本，所以不加
const csp = {
  name: 'csp',
  apply: 'build' as const,
  transformIndexHtml: (html: string) =>
    html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' krc: data:; media-src krc:; object-src 'none'; base-uri 'none'" />`),
}

// 打包工具会在注释里写下本机的完整路径，发布的文件里不该有
const noPaths = {
  name: 'no-paths',
  renderChunk: { order: 'post' as const, handler: (code: string) => code.replace(/^\/\/ .*[?&]importer=.*$/gm, '') },
}

export default defineConfig({
  main: { plugins: [noPaths], build: { rollupOptions: { input: 'src/main/index.ts' } } },
  preload: { build: { rollupOptions: { input: 'src/preload/index.ts', output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  renderer: { plugins: [react(), csp], build: { rollupOptions: { input: 'src/renderer/index.html' } } },
})
