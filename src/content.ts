// All copy + chapter windows. Progress p runs 0 → 1 across the whole (pinned) scroll.

export const BRAND = 'KOLAVISION';
export const PLATFORM = 'KOLAVISION';
/** scroll length of the 3D journey, in vh */
const JOURNEY_VH = 1100;
/** the recorded demo gets its own stretch of scroll: the journey holds still at `at` for `hold` vh */
const DEMO = {at: 0.875, hold: 220};
export const SCROLL_VH = JOURNEY_VH + DEMO.hold + 100;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (t: number) => t * t * (3 - 2 * t);
const total = JOURNEY_VH + DEMO.hold;
const start = DEMO.at * JOURNEY_VH;

/** scroll fraction → journey progress p and demo page visibility d */
export function fromScroll(s: number) {
  const u = s * total;
  const p = u < start ? u / JOURNEY_VH : u < start + DEMO.hold ? DEMO.at : (u - DEMO.hold) / JOURNEY_VH;
  const d = smooth(clamp((u - start + 10) / 45)) * (1 - smooth(clamp((u - start - DEMO.hold + 25) / 40)));
  return {p, d};
}

/** where to scroll for a journey progress, or for the demo page */
export function toScroll(to: number | 'demo') {
  if (to === 'demo') return (start + DEMO.hold / 2) / total;
  return (to <= DEMO.at ? to * JOURNEY_VH : to * JOURNEY_VH + DEMO.hold) / total;
}

/** Empty hides the button. contactQr is a picture in public/, shown by the 联系我们 button. */
export const LINKS = {
  contactQr: 'wechat-qr.png',
  repo: '',
};

export interface Chapter {
  id: string;
  num: string;
  rail: string;
  eyebrow: string;
  line1: string;
  line2: string;
  body: string;
  span: [number, number];
  fadeIn: [number, number] | null;
  fadeOut: [number, number] | null;
  anchor: number;
  place: 'mid' | 'low';
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'sky',
    num: '01',
    rail: '云端',
    eyebrow: 'KolaVision · 智能仿真平台',
    line1: '一句话生成战场，',
    line2: '在二三维中推演。',
    body: 'KolaVision 智能仿真平台：用自然语言构建场景，二三维一体视景、自主仿真、多平台互操作与专业生产工具，一套完成。',
    span: [0, 0.1],
    fadeIn: null,
    fadeOut: [0.05, 0.09],
    anchor: 0,
    place: 'mid',
  },
  {
    id: 'cloud',
    num: '02',
    rail: '大气',
    eyebrow: '02 — 环境仿真',
    line1: '晴阴雨夜，',
    line2: '同一战场随时切换。',
    body: '云层、光照、雾与天气随时间和高度连续变化，同一场景可在不同气象与昼夜条件下推演。',
    span: [0.1, 0.26],
    fadeIn: [0.17, 0.205],
    fadeOut: [0.235, 0.26],
    anchor: 0.215,
    place: 'mid',
  },
  {
    id: 'land',
    num: '03',
    rail: '大地',
    eyebrow: '03 — 地形生产',
    line1: '从高程影像，',
    line2: '到可推演的地形。',
    body: '地形、影像与矢量要素叠加在统一的地理坐标中；TerrainStudio 生产的地形直接进入场景，二维态势与三维视景同源。',
    span: [0.26, 0.45],
    fadeIn: [0.31, 0.345],
    fadeOut: [0.42, 0.45],
    anchor: 0.375,
    place: 'mid',
  },
  {
    id: 'sea',
    num: '04',
    rail: '海面',
    eyebrow: '04 — 兵力推演',
    line1: '部署兵力，',
    line2: '让态势跑起来。',
    body: 'KolaSim 自主仿真引擎驱动舰船与飞行器按任务行动；通过 Kola Middleware 可接入 AFSim、XSIM 等外部仿真。',
    span: [0.45, 0.64],
    fadeIn: [0.535, 0.57],
    fadeOut: [0.615, 0.64],
    anchor: 0.585,
    place: 'low',
  },
  {
    id: 'deep',
    num: '05',
    rail: '水下',
    eyebrow: '05 — 全域协同',
    line1: '空、海、潜，',
    line2: '同一时空推演。',
    body: '水下、水面与空中平台处在同一套坐标与时间里；潜入水下，光照与能见度随深度变化。',
    span: [0.64, 0.86],
    fadeIn: [0.75, 0.785],
    fadeOut: [0.835, 0.865],
    anchor: 0.8,
    place: 'mid',
  },
  {
    id: 'demo',
    num: '06',
    rail: '场景演示',
    eyebrow: '06 — 场景演示',
    line1: '用一句话，',
    line2: '构建数字仿真场景。',
    body: '场景生成、二三维可视化、座舱仿真、环境仿真、场景构建与机动任务。',
    // shown by scroll position (fromScroll), not by journey progress
    span: [DEMO.at, DEMO.at],
    fadeIn: null,
    fadeOut: null,
    anchor: DEMO.at,
    place: 'mid',
  },
  {
    id: 'platform',
    num: '07',
    rail: '平台',
    eyebrow: '',
    line1: '',
    line2: '',
    body: '',
    span: [0.88, 1.0001],
    fadeIn: [0.895, 0.945],
    fadeOut: null,
    anchor: 1,
    place: 'mid',
  },
];

export interface DemoVideo {
  id: string;
  title: string;
  body: string;
  src: string;
  poster?: string;
}

/** the recorded-demo page's video collection: tiled, each tile opens full size on click */
export const DEMO_VIDEOS: DemoVideo[] = [
  {
    id: 'scenario',
    title: '场景生成',
    body: '用自然语言生成地形、设置海空环境、部署兵力，并在二三维中推演。',
    src: 'demo.mp4',
    poster: 'demo-poster.jpg',
  },
  {
    id: 'unfold',
    title: '二三维可视化',
    body: '二维地图与三维场景在同一坐标下连续切换：K-Rex 是 KolaVision 自研的二三维一体化渲染引擎，统一管理地形、影像与矢量数据的加载与渲染，让视角在二维俯瞰与三维漫游之间连续过渡，不重新建场、不丢失上下文。',
    src: 'demo-unfold.mp4',
    poster: 'demo-unfold-poster.jpg',
  },
  {
    id: 'cockpit',
    title: '座舱仿真',
    body: '第一视角座舱飞行：平显、航向与姿态仪表随飞行状态实时联动，舱外是连续的三维地形、城市与天空。',
    src: 'demo-cockpit.mp4',
    poster: 'demo-cockpit-poster.jpg',
  },
  {
    id: 'environment',
    title: '环境仿真',
    body: '同一片海域在晴、阴、雨与昼夜之间切换，云层、光照和海面随之变化，视角可从空中延续到水下。',
    src: 'demo-environment.mp4',
    poster: 'demo-environment-storm-poster.jpg',
  },
  {
    id: 'citybuild',
    title: '场景构建',
    body: 'TerrainStudio 是地形编辑与构建工具：用卫星图与 OSM 数据生成地形、道路和建筑，可手动画路、放楼、刷植被，并导出为 KolaVision 可直接载入的地形。',
    src: 'demo-terrainstudio.mp4',
    poster: 'demo-terrainstudio-poster.jpg',
  },
  {
    id: 'tankmove',
    title: '机动任务',
    body: 'KolaSim 驱动坦克执行机动任务：驶向目标点、连续通过途经点、沿路线行进与往返巡逻，任务线和目的地在三维场景中实时标出。',
    src: 'demo-tankmove.mp4',
    poster: 'demo-tankmove-poster.jpg',
  },
];

export const LAYERS = [
  {tier: '数据', value: '高程 · 影像 · 矢量'},
  {tier: '场景', value: '城市 · 海岸 · 海洋'},
  {tier: '坐标', value: '全球统一地理坐标'},
];

/** the platform's layered architecture, top to bottom (KolaVision_产品总体架构) */
export const ARCH = {
  ai: {layer: 'AI 智能交互层', name: 'KolaVision MCP', note: 'AI Agent · 自然语言 · 工具调用'},
  engines: {
    layer: '核心引擎层',
    items: [
      {name: 'KolaView', note: '二三维视景引擎'},
      {name: 'KolaSim', note: '自主仿真引擎'},
    ],
  },
  tools: {
    layer: '专业工具层',
    items: [
      {name: 'TerrainStudio', note: '地形编辑与构建'},
      {name: 'ModelStudio', note: '三维模型编辑与处理'},
    ],
  },
  link: '统一接口 · 数据转换 · 协议适配',
  bridge: {layer: '外部仿真接入层', name: 'Kola Middleware', note: '仿真中间件 · 引擎适配 · 数据互操作'},
  external: [
    {name: 'AFSim', note: '外部仿真引擎'},
    {name: 'XSIM', note: '外部仿真平台'},
  ],
};

/** the menu entry 联系我们 asks the contact dialog (ui/Copy) to open */
export const CONTACT_EVENT = 'kola-contact';

export const NAV: {label: string; p: number | 'demo'}[] = [
  {label: '大气', p: 0.215},
  {label: '大地', p: 0.375},
  {label: '海面', p: 0.585},
  {label: '水下', p: 0.8},
  {label: '场景演示', p: 'demo'},
];

export function chapterAt(p: number) {
  for (let i = CHAPTERS.length - 1; i >= 0; i--) if (CHAPTERS[i].id !== 'demo' && p >= CHAPTERS[i].span[0]) return i;
  return 0;
}

/** visibility 0..1 and vertical travel for a chapter at progress p */
export function blockState(c: Chapter, p: number) {
  const r = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  const e = (t: number) => t * t * (3 - 2 * t);
  const i = c.fadeIn ? e(r(p, c.fadeIn[0], c.fadeIn[1])) : 1;
  const o = c.fadeOut ? e(r(p, c.fadeOut[0], c.fadeOut[1])) : 0;
  return {a: i * (1 - o), y: (1 - i) * 26 - o * 26, i, o};
}
