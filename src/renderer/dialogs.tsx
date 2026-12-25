// 需要用户拍板的小对话框：用函数调用，等用户答完再往下走。
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { create } from 'zustand'
import { Button, Dialog } from './ui.tsx'

type Ask =
  | { kind: 'confirm'; title: string; text: string; yes: string; bad?: boolean; done: (v: boolean) => void }
  | { kind: 'prompt'; title: string; label: string; value: string; yes: string; hint?: string; problem?: (v: string) => string; done: (v: string | null) => void }
const useAsk = create<{ ask: Ask | null }>(() => ({ ask: null }))

export const confirmBox = (o: { title: string; text: string; yes: string; bad?: boolean }) =>
  new Promise<boolean>((done) => useAsk.setState({ ask: { kind: 'confirm', ...o, done } }))
export const promptBox = (o: { title: string; label: string; yes: string; value?: string; hint?: string; problem?: (v: string) => string }) =>
  new Promise<string | null>((done) => useAsk.setState({ ask: { kind: 'prompt', value: '', ...o, done } }))

export function AskHost() {
  const ask = useAsk((s) => s.ask)
  if (!ask) return null
  // 先让对话框真的消失、焦点回到原处，再交出答案；否则接下来的操作拿不到焦点
  const close = () => flushSync(() => useAsk.setState({ ask: null }))
  if (ask.kind === 'prompt') return <Prompt key={ask.title + ask.value} ask={ask} close={close} />
  const answer = (v: boolean) => {
    close()
    ask.done(v)
  }
  return (
    <Dialog
      title={ask.title}
      onClose={() => answer(false)}
      footer={
        <>
          <Button onClick={() => answer(false)}>取消</Button>
          <Button tone={ask.bad ? 'bad' : 'main'} onClick={() => answer(true)}>
            {ask.yes}
          </Button>
        </>
      }
    >
      <p>{ask.text}</p>
    </Dialog>
  )
}

function Prompt({ ask, close }: { ask: Extract<Ask, { kind: 'prompt' }>; close: () => void }) {
  const [text, setText] = useState(ask.value)
  const [tried, setTried] = useState(false)
  const why = ask.problem?.(text.trim()) ?? (text.trim() ? '' : '请先填写')
  const answer = (v: string | null) => {
    close()
    ask.done(v)
  }
  const submit = () => (why ? setTried(true) : answer(text.trim()))
  return (
    <Dialog
      title={ask.title}
      onClose={() => answer(null)}
      footer={
        <>
          <Button onClick={() => answer(null)}>取消</Button>
          <Button tone="main" onClick={submit}>
            {ask.yes}
          </Button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">{ask.label}</span>
        <input
          value={text}
          aria-invalid={tried && !!why}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            // 关掉后焦点会回到打开它的按钮，不拦住的话这一下回车会再点一次那个按钮
            e.preventDefault()
            submit()
          }}
        />
        {tried && why ? <span className="field-bad">{why}</span> : ask.hint && <span className="field-hint">{ask.hint}</span>}
      </label>
    </Dialog>
  )
}
