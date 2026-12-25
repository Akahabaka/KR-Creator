// 线条图标，24×24，跟随文字颜色。
const PATHS = {
  map: 'M4 6h6v5H4zM14 4h6v5h-6zM14 15h6v5h-6zM10 8.5h2.5V6.5H14M10 8.5h2.5v9H14',
  script: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7M9 8h2',
  role: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-3.8 3.8-6 7.5-6s6.7 2.2 7.5 6',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.500L20 17M15.5 9.200a.8.8 0 1 0 0 .01',
  heart: 'M12 20C6 15.5 3.5 12.5 3.5 9A4.3 4.3 0 0 1 12 7.5 4.3 4.3 0 0 1 20.5 9c0 3.5-2.5 6.5-8.5 11z',
  look: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-.9 2-1.9 0-1.3-1-1.6-1-2.7 0-1 .8-1.7 1.9-1.700H17a4 4 0 0 0 4-4C21 6.3 17 3 12 3zM7.5 12a.5.5 0 1 0 0 .010M9.5 7.800a.5.5 0 1 0 0 .010M14.5 7.500a.5.5 0 1 0 0 .01',
  play: 'M7 4.500v15l12-7.500z',
  stop: 'M6.5 6.500h11v11h-11z',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M14.5 5.500L8 12l6.5 6.5',
  right: 'M9.5 5.500L16 12l-6.5 6.5',
  down: 'M5.5 9.500L12 16l6.5-6.5',
  more: 'M5.5 12a.6.6 0 1 0 0 .010M12 12a.6.6 0 1 0 0 .010M18.5 12a.6.6 0 1 0 0 .01',
  code: 'M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5',
  check: 'M4.5 12.500l5 5 10-11',
  shield: 'M12 3l7.5 3v5.500c0 4.5-3 7.7-7.5 9.5-4.5-1.8-7.5-5-7.5-9.500V6zM8.5 12l2.5 2.5 4.5-5',
  export: 'M12 15V4M7.5 8.500L12 4l4.5 4.500M5 14v6h14v-6',
  import: 'M12 4v11M7.5 10.500L12 15l4.5-4.500M5 14v6h14v-6',
  music: 'M9 18V5.500l10-2V16M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  sound: 'M4 9.500v5h3.500L12 18.500v-13L7.5 9.500zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.500a7.8 7.8 0 0 1 0 11',
  mic: 'M12 3.500a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3zM5.5 11.500a6.5 6.5 0 0 0 13 0M12 18v3',
  camera: 'M3.5 7.500h4l1.5-2.500h6l1.5 2.500h4V19h-17zM12 16a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.600z',
  film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.500h4M4 14.500h4M16 9.500h4M16 14.500h4',
  text: 'M5 6.500V5h14v1.500M12 5v14M9 19h6',
  fork: 'M12 20v-6M12 14c0-4-6-3-6-8M12 14c0-4 6-3 6-8M3.5 8.500L6 5.500l2.5 3M15.5 8.500l2.5-3 2.5 3',
  jump: 'M4 12h14M13 6.500l5.5 5.5-5.5 5.5',
  clock: 'M12 20.500a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.500V12l3 2',
  flag: 'M6 21V4h11l-2 4 2 4H6',
  note: 'M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 8.500h7M8.5 12h4',
  trash: 'M5 7h14M9.5 7V4.500h5V7M7 7l.8 13h8.400L17 7M10.5 10.500v6M13.5 10.500v6',
  edit: 'M4.5 19.500l1-4L16 5l3 3L8.5 18.500zM14 7l3 3',
  undo: 'M8.5 5L4 9.5 8.5 14M4.5 9.500H14a5.5 5.5 0 0 1 0 11H9',
  redo: 'M15.5 5L20 9.5 15.5 14M19.5 9.500H10a5.5 5.5 0 0 0 0 11h5',
  sun: 'M12 16.500a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2.500v2M12 19.500v2M2.5 12h2M19.5 12h2M5.3 5.300l1.4 1.400M17.3 17.300l1.4 1.400M5.3 18.700l1.4-1.400M17.3 6.700l1.4-1.4',
  moon: 'M19.5 14.500A8 8 0 0 1 9.5 4.500a8 8 0 1 0 10 10z',
  pin: 'M9 4h6l-.8 6 3.3 3.500H6.500L9.8 10zM12 13.500V20.5',
  folder: 'M3.5 6h6l2 2.500h9V19h-17z',
  book: 'M5 4.500h10.500A2.5 2.5 0 0 1 18 7v13H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h11M9 8.500h5',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.500L20.5 20.5',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  warn: 'M12 4l9 16H3zM12 10v4.500M12 17.200v.01',
  grip: 'M9 6a.5.5 0 1 0 0 .010M15 6a.5.5 0 1 0 0 .010M9 12a.5.5 0 1 0 0 .010M15 12a.5.5 0 1 0 0 .010M9 18a.5.5 0 1 0 0 .010M15 18a.5.5 0 1 0 0 .01',
  copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
  cut: 'M6.5 20a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM17.5 20a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM8 15.500L17 4M16 15.500L7 4',
  paste: 'M9 5H5v15h14V5h-4M9 3.500h6v3H9z',
  up: 'M12 19V5M6.5 10.500L12 5l5.500 5.500',
  lower: 'M12 5v14M6.5 13.500L12 19l5.500-5.500',
  keys: 'M3 7h18v11H3zM6.500 10.500v.01M10 10.500v.01M13.500 10.500v.01M17 10.500v.01M8 14.500h8',
  star: 'M12 3.500l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.900L3.5 9.700l5.9-.800z',
}
export type IconName = keyof typeof PATHS
export const Icon = ({ name, size = 18 }: { name: IconName; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill={name === 'play' || name === 'stop' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
)

/** 词典条目用什么图标。 */
export const entryIcon = (id: string, group: string): IconName => {
  const one: Record<string, IconName> = {
    char: 'role', bg: 'image', ev: 'star', evhide: 'star', initscene: 'image', bgm: 'music', bgmstop: 'music', se: 'sound', sestop: 'sound', choice: 'fork', if: 'fork', elsif: 'fork', else: 'fork', endif: 'fork',
    jump: 'jump', set: 'heart', ending: 'flag', wait: 'clock', msgoff: 'text', memory: 'film', memoryend: 'film', letterbox: 'film', letterboxend: 'film',
  }
  return one[id] ?? ({ role: 'role', picture: 'image', camera: 'camera', sound: 'sound', text: 'text', story: 'jump', deep: 'code' } as Record<string, IconName>)[group] ?? 'code'
}
