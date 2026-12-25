import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './app.css'
import './media.ts'
import { call, flush } from './store.ts'

// 没被某个区域接住的文件不要让窗口跳走
for (const n of ['dragover', 'drop']) addEventListener(n, (e) => (e as DragEvent).dataTransfer?.types.includes('Files') && e.preventDefault())
// 图还在生成时先空着，不露出破图标；生成好后地址会变，自然重新加载
for (const n of ['error', 'load']) document.addEventListener(n, (e) => e.target instanceof HTMLImageElement && e.target.classList.toggle('missing-img', n === 'error'), true)

/** 界面某处出错时，React 会把整个窗口清空。换成一句说明和一个能回到作品的按钮。 */
class Guard extends Component<{ children: ReactNode }, { why: string }> {
  state = { why: '' }
  static getDerivedStateFromError(e: unknown) {
    return { why: (e instanceof Error ? e.message : String(e)) || '未知错误' }
  }
  render() {
    if (!this.state.why) return this.props.children
    return (
      <main className="crashed">
        <h1>界面出了点问题</h1>
        <p>写好的内容会先存好。点下面的按钮重新载入，会回到刚才的作品。</p>
        <button type="button" className="btn main" onClick={() => void flush().finally(() => call('restart'))}>重新载入</button>
        <p className="muted">如果老是这样，请把这句话告诉开发者：{this.state.why}</p>
      </main>
    )
  }
}
createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>)
