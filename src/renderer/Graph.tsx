// 故事图：每个场景一张卡，连线是选项和跳转。拖出连线就能接剧情。
import { Background, BackgroundVariant, ConnectionMode, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, ReactFlowProvider, useNodesInitialized, useNodesState, useReactFlow, type Connection, type Edge as FlowEdge, type FinalConnectionState, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { addScene, insertAfter, sceneEnd, setChoiceTarget, setNext, type Docs } from '../core/edit.ts'
import { buildEdges, type SceneRef } from '../core/graph.ts'
import { attr, partsText, type Scene } from '../core/ks.ts'
import { autoLayout, nodeKey, type Point } from '../core/layout.ts'
import { TIMES } from '../core/names.ts'
import { backdrop, type Project } from '../core/project.ts'
import { condText } from '../core/tags.ts'
import { busy, keyOf, tip, typing } from './commands.ts'
import { promptBox } from './dialogs.tsx'
import { Icon } from './icons.tsx'
import { cloneScene, newChapter, newScene, removeScenes, renameScene, sceneMenu } from './scenes.ts'
import { joined } from './script/insert.ts'
import { change, editDocs, goTo, locked, useIssues, useStore } from './store.ts'
import { Button, img, showMenu, type MenuItem } from './ui.tsx'

interface Info {
  ref: SceneRef
  title: string
  chapter: string
  first: boolean
  start: boolean
  lines: number
  excerpt: string
  background: ReturnType<typeof backdrop> | null
  people: { name: string; color: string }[]
  choices: { text: string; block: number; item: number }[]
  /** 能不能从卡片右侧拖出“接下来” */
  next: boolean
  ending: string | null
  issues: number
  height: number
  [k: string]: unknown
}
type SceneNode = Node<Info, 'scene'>

const FIT = { padding: { top: '80px', bottom: '40px', left: '50px', right: '50px' }, maxZoom: 1 } as const
/** 图上按钮的提示，库里自带的是英文。 */
const LABELS = { 'controls.ariaLabel': '缩放', 'controls.zoomIn.ariaLabel': '放大', 'controls.zoomOut.ariaLabel': '缩小', 'controls.fitView.ariaLabel': '看到全部', 'minimap.ariaLabel': '小地图', 'handle.ariaLabel': '连线的圆点', 'node.a11yDescription.default': '回车选中，方向键移动', 'node.a11yDescription.keyboardDisabled': '回车选中', 'edge.a11yDescription.default': '回车选中，Delete 删除' }
const HEAD = 92
const ROW = 28
const infoOf = (ref: SceneRef, s: Scene, p: Project, chapter: string, first: boolean, start: boolean, last: boolean, issues: number): Info => {
  const people = new Map<string, string>()
  let background: Info['background'] = null
  for (const b of s.blocks) {
    if (b.type === 'line' && b.speaker) {
      const c = p.characters.find((x) => x.name === b.speaker)
      people.set(b.speaker, c?.color ?? '#8c8c8c')
    }
    if (b.type !== 'tags') continue
    for (const t of b.tags) {
      const c = p.characters.find((x) => x.name === t.name)
      if (c) people.set(c.name, c.color)
      const place = p.backgrounds.find((x) => x.name === t.name)
      if (place) background ??= backdrop(place, TIMES.find((x) => attr(t, x.name) !== undefined)?.name)
    }
  }
  const choices = s.blocks.flatMap((b, block) => (b.type === 'choice' ? b.items.map((i, item) => ({ text: attr(i.tag, 'text') || '（空选项）', block, item })) : []))
  const end = sceneEnd(s)
  const line = s.blocks.find((b) => b.type === 'line' && partsText(b.parts).trim())
  return {
    ref, title: s.title, chapter, first, start, issues, background, choices,
    lines: s.blocks.filter((b) => b.type === 'line').length,
    excerpt: line?.type === 'line' ? `${line.speaker ? `${line.speaker}：` : ''}${partsText(line.parts)}` : '还没有台词',
    people: [...people].map(([name, color]) => ({ name, color })),
    next: end.kind !== 'choice' && end.kind !== 'stop',
    // 文件里最后一场没写去处，演完就是作品结束
    ending: end.kind === 'ending' ? (attr(end.tag, 'name') ?? '') : end.kind === 'fall' && last ? '' : null,
    height: HEAD + (choices.length ? choices.length * ROW + 8 : 30),
  }
}

function SceneCard({ data, selected }: NodeProps<SceneNode>) {
  const stamp = useStore((s) => s.stamp)
  const here = useStore((s) => s.playing?.scene === data.ref.scene && s.playing.file === data.ref.file)
  return (
    <div className={`node${selected ? ' selected' : ''}${here ? ' playing' : ''}${data.start ? ' start' : ''}`} style={{ height: data.height }}>
      <Handle type="target" position={Position.Left} id="in" />
      <div className={`node-head ${data.background?.tint ?? ''}`} style={data.background ? { backgroundImage: `linear-gradient(90deg, var(--surface) 38%, transparent), linear-gradient(var(--tint), var(--tint)), url("${img(`data/bgimage/${data.background.file}.png`, 300, stamp)}")` } : undefined}>
        <strong>{data.title}</strong>
        <span className="node-sub">
          {data.start ? '故事开头 · ' : ''}
          {data.lines} 句
          {data.issues > 0 && <em title={`${data.issues} 个问题`}><Icon name="warn" size={13} />{data.issues}</em>}
        </span>
        <p>{data.excerpt}</p>
        <div className="node-people">
          {data.people.slice(0, 5).map((p) => (
            <i key={p.name} style={{ background: p.color }} title={p.name}>{[...p.name][0]}</i>
          ))}
        </div>
      </div>
      {data.choices.length > 0 ? (
        <div className="node-choices">
          {data.choices.map((c) => (
            <div key={`${c.block}-${c.item}`} style={{ height: ROW }}>
              <span>{c.text}</span>
              <Handle type="source" position={Position.Right} id={`c${c.block}-${c.item}`} />
            </div>
          ))}
        </div>
      ) : (
        <div className="node-next">
          <span>{data.ending !== null ? `结局${data.ending ? `：${data.ending}` : ''}` : '接下来'}</span>
          <Handle type="source" position={Position.Right} id="next" isConnectable={data.next} />
        </div>
      )}
      {data.choices.length > 0 && data.next && <Handle type="source" position={Position.Right} id="next" style={{ top: 20 }} />}
    </div>
  )
}
const nodeTypes = { scene: SceneCard }

const refOf = (key: string): SceneRef => {
  const i = key.indexOf('*')
  return { file: key.slice(0, i), scene: key.slice(i) }
}

/** 从某个出口接到某个场景。 */
function connect(docs: Docs, from: SceneRef, handle: string, to: SceneRef | null): Docs {
  const target = to && { file: to.file, id: to.scene }
  const m = /^c(\d+)-(\d+)$/.exec(handle)
  return m ? setChoiceTarget(docs, from, Number(m[1]), Number(m[2]), target) : setNext(docs, from, target)
}

function Canvas() {
  const docs = useStore((s) => s.docs)
  const project = useStore((s) => s.project)
  const layout = useStore((s) => s.layout)
  const at = useStore((s) => s.at)
  const issues = useIssues()
  const flow = useReactFlow<SceneNode>()
  const [nodes, setNodes, onNodesChange] = useNodesState<SceneNode>([])
  // 卡片量好尺寸后再把整张图放进视野，只在刚打开时做一次
  const ready = useNodesInitialized()
  const fitted = useRef(false)
  useEffect(() => {
    if (!ready || fitted.current) return
    fitted.current = true
    void flow.fitView(FIT)
  }, [ready])

  const infos = useMemo(
    () =>
      project.chapters.flatMap((c, ci) =>
        (docs.get(c.file)?.scenes ?? []).map((s, si, list) => {
          const ref = { file: c.file, scene: s.id }
          return infoOf(ref, s, project, c.title, si === 0, si === 0 && ci === 0, si === list.length - 1, issues.filter((i) => i.level !== 'todo' && i.scene?.file === c.file && i.scene.scene === s.id).length)
        }),
      ),
    [docs, project, issues],
  )
  const links = useMemo(() => buildEdges(docs), [docs])
  const auto = useMemo(() => autoLayout(infos.map((i) => i.ref), links, new Map(infos.map((i) => [nodeKey(i.ref), i.height]))), [infos, links])

  useEffect(() => {
    setNodes((old) =>
      infos.map((data) => {
        const id = nodeKey(data.ref)
        const was = old.find((n) => n.id === id)
        return { id, type: 'scene', data, position: layout[id] ?? auto.get(id)!, selected: was?.selected ?? (data.ref.scene === at.scene && data.ref.file === at.file), width: 260, height: data.height, ...(was?.measured ? { measured: { width: 260, height: data.height } } : {}) }
      }),
    )
  }, [infos, auto, layout])

  // 换了当前场景（新建、点大纲），图上只选中它
  useEffect(() => {
    setNodes((list) => list.map((n) => ({ ...n, selected: n.id === nodeKey(at) })))
    show.current = nodeKey(at)
  }, [at])

  // 选中的卡片露不全时，把画面挪到能看全
  const area = useRef<HTMLDivElement>(null)
  const show = useRef('')
  useEffect(() => {
    const n = fitted.current && nodes.find((x) => x.id === show.current)
    const box = area.current?.getBoundingClientRect()
    if (!n || !box) return
    show.current = ''
    const a = flow.flowToScreenPosition(n.position)
    const b = flow.flowToScreenPosition({ x: n.position.x + 260, y: n.position.y + n.data.height })
    const off = (from: number, to: number, lo: number, hi: number) => (from < lo ? lo - from : to > hi ? Math.max(hi - to, lo - from) : 0)
    const dx = off(a.x, b.x, box.left + 24, box.right - 24)
    const dy = off(a.y, b.y, box.top + 72, box.bottom - 24)
    const v = flow.getViewport()
    if (dx || dy) void flow.setViewport({ x: v.x + dx, y: v.y + dy, zoom: v.zoom }, { duration: 250 })
  }, [nodes])

  const edges = useMemo((): FlowEdge[] => {
    return links.flatMap((e, i) => {
      if (!e.to) return []
      const source = nodeKey(e.from)
      const handle = e.kind === 'choice' ? `c${e.block}-${e.item}` : 'next'
      const cond = e.kind === 'jump' && e.label ? (e.label === '否则' ? '否则' : condText(e.label)) : ''
      return [{ id: `${i}`, source, sourceHandle: handle, target: nodeKey(e.to), targetHandle: 'in', className: e.kind, label: cond || undefined, markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 }, data: { kind: e.kind, cond: !!cond } }]
    })
  }, [links])

  /** 第一次手动摆放时，把其他场景现在的位置也记下，免得它们跟着乱跑。 */
  const allPositions = (): Record<string, Point> => Object.fromEntries(flow.getNodes().map((n) => [n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) }]))

  const create = useCallback(
    async (pos: Point, from?: { ref: SceneRef; handle: string; hint: string }) => {
      if (locked(from?.ref.file)) return
      const title = await promptBox({ title: from ? '接一个新场景' : '新场景', label: '场景标题', yes: '新建', value: from?.hint ?? '' })
      if (!title) return
      const file = from?.ref.file ?? at.file
      const spots = allPositions()
      let made: SceneRef | null = null
      change((s) => {
        const next = from?.handle === 'next'
        const [docs, ref] = next ? insertAfter(s.docs, from!.ref, title) : addScene(s.docs, file, title, from?.ref.scene)
        made = ref
        return { docs: next ? docs : from ? connect(docs, from.ref, from.handle, ref) : joined(s.project, docs, ref), layout: { ...s.layout, ...spots, [nodeKey(ref)]: pos } }
      })
      if (made) useStore.setState({ at: made })
    },
    [at.file],
  )

  const onConnect = (c: Connection) => editDocs((d) => connect(d, refOf(c.source), c.sourceHandle ?? 'next', refOf(c.target)))
  const onConnectEnd = (e: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    if (state.toNode || !state.fromNode || state.fromHandle?.type !== 'source') return
    const p = 'clientX' in e ? e : e.changedTouches[0]
    const pos = flow.screenToFlowPosition({ x: p.clientX, y: p.clientY - 40 })
    const info = state.fromNode.data as Info
    const m = /^c(\d+)-(\d+)$/.exec(state.fromHandle.id ?? '')
    const hint = m ? (info.choices.find((c) => c.block === Number(m[1]) && c.item === Number(m[2]))?.text ?? '') : ''
    void create({ x: Math.round(pos.x), y: Math.round(pos.y) }, { ref: info.ref, handle: state.fromHandle.id ?? 'next', hint: hint === '（空选项）' ? '' : hint })
  }

  const tidy = () => {
    change({ layout: {} })
    setTimeout(() => void flow.fitView({ ...FIT, duration: 250 }), 60)
  }
  const selectAll = () => setNodes((list) => list.map((n) => ({ ...n, selected: true })))
  const manyMenu = (picked: SceneNode[]): (MenuItem | null)[] => [{ label: `删除选中的 ${picked.length} 场`, icon: 'trash', hint: 'Delete', bad: true, run: () => void removeScenes(picked.map((n) => n.data.ref)) }]

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.defaultPrevented || e.isComposing || e.repeat || busy() || typing(t) || t.closest?.('.advanced')) return
      const on = t.closest?.('.react-flow__node')?.getAttribute('data-id')
      const ref = on ? refOf(on) : useStore.getState().at
      const k = keyOf(e)
      // 焦点在按钮上时，回车是按那个按钮
      if (k === 'Enter' && (on || t === document.body)) goTo(ref)
      else if (k === 'F2') void renameScene(ref)
      else if (k === 'Ctrl+D') cloneScene(ref, allPositions())
      else if (k === 'Ctrl+A') selectAll()
      else if (k === 'Shift+1') void flow.fitView({ ...FIT, duration: 250 })
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  return (
    <div className="graph" ref={area}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStop={(_, __, moved) => moved.length && change((s) => ({ layout: { ...s.layout, ...allPositions() } }))}
        onNodeClick={(e, n) => {
          // 按着 Ctrl 或 Shift 是在多选
          if (!e.ctrlKey && !e.shiftKey) useStore.setState({ at: n.data.ref, cursor: 0 })
        }}
        onNodeDoubleClick={(_, n) => goTo(n.data.ref)}
        onNodeContextMenu={(e, n) => {
          const picked = flow.getNodes().filter((x) => x.selected)
          if (picked.length > 1 && picked.some((x) => x.id === n.id)) return showMenu(e, manyMenu(picked))
          useStore.setState({ at: n.data.ref, cursor: 0 })
          showMenu(e, sceneMenu(n.data.ref, allPositions))
        }}
        onSelectionContextMenu={(e, picked) => showMenu(e, manyMenu(picked))}
        onPaneClick={() => (document.activeElement as HTMLElement | null)?.blur()}
        onPaneContextMenu={(e) => {
          const pos = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })
          showMenu(e, [
            { label: '在这里新建场景', icon: 'plus', run: () => void create({ x: Math.round(pos.x), y: Math.round(pos.y) }) },
            { label: '新章节', icon: 'book', run: () => void newChapter() },
            null,
            { label: '看全整张图', icon: 'fit', hint: 'Shift+1', run: () => void flow.fitView({ ...FIT, duration: 250 }) },
            { label: '全部选中', icon: 'check', hint: 'Ctrl+A', run: selectAll },
            { label: '自动整理', icon: 'grid', run: tidy },
          ])
        }}
        onConnect={onConnect}
        onConnectEnd={onConnectEnd}
        onEdgeContextMenu={(e, edge) => {
          showMenu(e, [
            { label: '打开前面的一场', icon: 'back', run: () => goTo(refOf(edge.source)) },
            { label: '打开后面的一场', icon: 'right', run: () => goTo(refOf(edge.target)) },
            null,
            { label: '断开这条连线', icon: 'close', hint: 'Delete', bad: true, disabled: !!edge.data?.cond, run: () => editDocs((d) => connect(d, refOf(edge.source), edge.sourceHandle ?? 'next', null)) },
          ])
        }}
        onBeforeDelete={async ({ nodes: ns, edges: es }) => {
          if (ns.length) void removeScenes(ns.map((n) => n.data.ref))
          else editDocs((d) => es.filter((x) => !x.data?.cond).reduce((acc, x) => connect(acc, refOf(x.source), x.sourceHandle ?? 'next', null), d))
          return false
        }}
        deleteKeyCode={['Delete', 'Backspace']}
        connectionMode={ConnectionMode.Strict}
        connectionRadius={36}
        minZoom={0.2}
        maxZoom={1.6}
        fitViewOptions={FIT}
        zoomOnDoubleClick={false}
        proOptions={{ hideAttribution: true }}
        ariaLabelConfig={LABELS}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.4} color="var(--dots)" />
        <Controls showInteractive={false} />
        {nodes.length > 8 && <MiniMap pannable zoomable nodeColor="var(--line)" maskColor="var(--veil)" />}
      </ReactFlow>
      <div className="graph-bar">
        <Button icon="plus" title={tip('newScene')} onClick={() => void newScene()}>新场景</Button>
        <Button
          icon="book"
          onClick={() => void newChapter()}
        >
          新章节
        </Button>
        <Button
          icon="grid"
          onClick={tidy}
        >
          自动整理
        </Button>
        <span className="tip">双击打开剧本；从卡片右边的圆点拖出连线，拖到空白处会新建场景；右键看更多</span>
      </div>
    </div>
  )
}

export const Graph = () => (
  <main className="page graph-page">
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  </main>
)
