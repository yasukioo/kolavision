// All copy + chapter windows. Progress p runs 0 → 1 across the whole (pinned) scroll.

export const BRAND = 'KolaVision';
export const PLATFORM = 'KolaVision';
export const SCROLL_VH = 1200;

/** Set these to real destinations before publishing; empty hides the button. */
export const LINKS = {
  contact: '',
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
    line1: '从云海之上，',
    line2: '看见整个世界。',
    body: 'KolaVision 是面向复杂仿真场景的智能仿真平台：融合二三维视景、自主仿真、多平台互操作、专业生产工具与 AI 智能交互。',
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
    eyebrow: '02 — 大气与云层',
    line1: '穿过云层，',
    line2: '光随视点而变。',
    body: '天空、云海、雾与日照随高度和视角连续过渡，飞行器在云层之间穿行，画面不切换、不中断。',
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
    eyebrow: '03 — 地形与城市',
    line1: '高程与影像，',
    line2: '二三维同源。',
    body: '地形、影像与矢量要素叠加在统一的地理坐标中；TerrainStudio 生产的地形可直接进入场景。',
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
    eyebrow: '04 — 海洋',
    line1: '海天一线，',
    line2: '航迹在身后展开。',
    body: '海浪、反射与浅滩的颜色随水深变化，舰船在海面航行，尾迹与岸边的浪花一起呈现。',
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
    eyebrow: '05 — 水下',
    line1: '潜入水下，',
    line2: '看见深处。',
    body: '水下光照、焦散与悬浮颗粒；潜艇与水面舰船、空中飞行器处在同一套坐标与时间里。',
    span: [0.64, 0.86],
    fadeIn: [0.75, 0.785],
    fadeOut: [0.835, 0.865],
    anchor: 0.8,
    place: 'mid',
  },
  {
    id: 'platform',
    num: '06',
    rail: '平台',
    eyebrow: '',
    line1: '',
    line2: '',
    body: '',
    span: [0.86, 1.0001],
    fadeIn: [0.895, 0.945],
    fadeOut: null,
    anchor: 1,
    place: 'mid',
  },
];

export const LAYERS = [
  {tier: '数据', value: '高程 · 影像 · 矢量'},
  {tier: '场景', value: '城市 · 海岸 · 海洋'},
  {tier: '坐标', value: '全球统一地理坐标'},
];

export const PRODUCTS = [
  {name: 'KolaView', role: '二三维视景引擎', note: '场景渲染、地理场景显示、实体可视化与交互'},
  {name: 'KolaSim', role: '自主仿真引擎', note: '仿真运行、实体管理与调度'},
  {name: 'TerrainStudio', role: '地形生产工具', note: '地形编辑、地理数据处理、场景构建'},
  {name: 'ModelStudio', role: '三维模型生产工具', note: '模型编辑、格式转换、资源处理'},
  {name: 'Kola Middleware', role: '仿真互操作中间件', note: '接入 AFSim、XSIM 等外部仿真平台'},
  {name: 'KolaVision MCP', role: 'AI Agent 接入', note: '以自然语言和工具调用驱动平台能力'},
];

export const NAV = [
  {label: '大气', p: 0.215},
  {label: '大地', p: 0.375},
  {label: '海面', p: 0.585},
  {label: '水下', p: 0.8},
];

export function chapterAt(p: number) {
  for (let i = CHAPTERS.length - 1; i >= 0; i--) if (p >= CHAPTERS[i].span[0]) return i;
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
