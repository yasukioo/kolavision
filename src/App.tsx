import Lenis from 'lenis';
import {Component, useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {BRAND, CHAPTERS, SCROLL_VH, blockState, chapterAt, fromScroll, toScroll} from './content';
import {Engine} from './engine/Engine';
import {Counter, Gauge, Loader, Nav, Rail, ScrollCue} from './ui/Chrome';
import {CopyBlocks, Demo, Platform} from './ui/Copy';

class Boundary extends Component<{children: ReactNode}, {failed: boolean}> {
  state = {failed: false};
  static getDerivedStateFromError() {
    return {failed: true};
  }
  componentDidCatch(e: unknown) {
    console.error('[kolaview]', e);
  }
  render() {
    return this.state.failed ? <Fallback /> : this.props.children;
  }
}

function Fallback() {
  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-[#06182c] p-8 text-center">
      <span className="font-sans text-[24px] font-[560] tracking-[0.08em]">{BRAND}</span>
      <p className="max-w-sm text-copy text-pearl/75">本页面需要 WebGL 2。请使用新版 Chrome、Edge、Safari 或 Firefox 打开。</p>
    </div>
  );
}

export default function App() {
  return (
    <Boundary>
      <Experience />
    </Boundary>
  );
}

const ramp = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));

function Experience() {
  const hostRef = useRef<HTMLDivElement>(null);
  const blocks = useRef<(HTMLDivElement | null)[]>([]);
  const cueRef = useRef<HTMLDivElement>(null);
  const gaugeRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const demoRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loadP, setLoadP] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);

  const jump = useCallback((to: number | 'demo') => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const y = toScroll(to) * max;
    if (lenisRef.current) lenisRef.current.scrollTo(y, {duration: 3.2, easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)});
    else window.scrollTo({top: y, behavior: 'smooth'});
  }, []);

  useEffect(() => {
    const host = hostRef.current!;
    // a fresh canvas per mount: StrictMode mounts → cleans up → mounts again in dev
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${BRAND}：从云端、大地、海面到水下潜艇的连续三维场景`);
    host.appendChild(canvas);
    let engine: Engine;
    try {
      engine = new Engine(canvas);
    } catch (e) {
      console.warn('[kolaview] WebGL unavailable', e);
      setFailed(true);
      canvas.remove();
      return;
    }
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lenis = reduce ? null : new Lenis({lerp: 0.075, smoothWheel: true, wheelMultiplier: 0.8});
    lenisRef.current = lenis;
    const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = () => (lenis ? lenis.scroll : window.scrollY) / maxScroll();

    let alive = true;
    let raf = 0;
    let shown = -1;
    let watching = false;
    const demoChapter = CHAPTERS.findIndex((c) => c.id === 'demo');
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      lenis?.raf(now);
      const at = fromScroll(progress());
      engine.setProgress(at.p);
      if (!engine.ready) return;
      engine.tick(now);
      const p = engine.p;
      for (let i = 0; i < 5; i++) {
        const el = blocks.current[i];
        if (!el) continue;
        const {a, y} = blockState(CHAPTERS[i], p);
        el.style.opacity = a.toFixed(3);
        el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
        el.style.visibility = a < 0.002 ? 'hidden' : 'visible';
      }
      const demo = demoRef.current;
      if (demo) {
        demo.style.opacity = at.d.toFixed(3);
        demo.style.visibility = at.d < 0.002 ? 'hidden' : 'visible';
        demo.classList.toggle('demo-live', at.d > 0.6);
      }
      // start and stop only on the way in and out, so a pause by the viewer stays
      const video = videoRef.current;
      if (video && !watching && at.d > 0.6) {
        watching = true;
        if (!reduce) video.play().catch(() => {});
      } else if (video && watching && at.d < 0.2) {
        watching = false;
        video.pause();
      }
      const card = cardRef.current;
      if (card) {
        const {a, y} = blockState(CHAPTERS[CHAPTERS.length - 1], p);
        card.style.opacity = a.toFixed(3);
        card.style.visibility = a < 0.002 ? 'hidden' : 'visible';
        card.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
        card.style.pointerEvents = a > 0.6 ? 'auto' : 'none';
      }
      if (cueRef.current) cueRef.current.style.opacity = String(1 - ramp(p, 0.01, 0.05));
      const g = gaugeRef.current;
      if (g) {
        const y = engine.altitude;
        g.style.opacity = String((window.innerWidth < 768 ? 0 : 1) * ramp(p, 0.05, 0.09) * (1 - ramp(p, 0.88, 0.92)) * (1 - at.d));
        const val = g.querySelector<HTMLElement>('[data-v]');
        const lab = g.querySelector<HTMLElement>('[data-l]');
        const dot = g.querySelector<HTMLElement>('[data-d]');
        const m = Math.abs(y);
        if (val) val.textContent = `${m >= 100 ? Math.round(m).toLocaleString('en-US') : m.toFixed(1)} m`;
        if (lab) lab.textContent = y >= 0 ? '海拔' : '深度';
        // log scale above, linear below: the blue tick is the sea surface
        const f = y >= 0 ? 40 - 38 * (Math.log10(1 + y) / Math.log10(2600)) : 40 + Math.min(18, (m / 60) * 18);
        if (dot) dot.style.transform = `translateY(${(f - 2).toFixed(1)}px)`;
      }
      if (barRef.current) barRef.current.style.transform = `scaleX(${progress().toFixed(4)})`;
      const ch = at.d > 0.5 ? demoChapter : chapterAt(p);
      if (ch !== shown) {
        shown = ch;
        setActive(ch);
      }
    };
    raf = requestAnimationFrame(loop);

    engine
      .init(setLoadP)
      .then(() => {
        if (!alive) return;
        setReady(true);
        // ?p=0.6 opens at a point of the journey (for sharing or checking a chapter)
        const start = new URLSearchParams(location.search).get('p');
        if (start) {
          const to = start === 'demo' ? start : Math.min(1, Math.max(0, parseFloat(start)));
          const y = toScroll(to) * maxScroll();
          window.scrollTo(0, y);
          lenis?.scrollTo(y, {immediate: true});
          engine.p = engine.target = fromScroll(toScroll(to)).p;
        }
      })
      .catch((err) => {
        console.error(err);
        if (alive) setFailed(true);
      });

    const onResize = () => engine.resize();
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      engine.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onMove);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      lenis?.destroy();
      lenisRef.current = null;
      engine.dispose();
      canvas.remove();
    };
  }, []);

  return (
    <>
      <div ref={hostRef} className="stage" />
      <main className="relative z-0" style={{height: `${SCROLL_VH}vh`}}>
        <h1 className="sr-only">{BRAND} 智能仿真平台</h1>
      </main>
      <Nav onJump={jump} />
      <Rail active={active} onJump={jump} />
      <CopyBlocks refs={blocks} onDiscover={() => jump(CHAPTERS[1].anchor)} />
      <Demo ref={demoRef} video={videoRef} />
      <Platform ref={cardRef} onTop={() => jump(0)} />
      <ScrollCue ref={cueRef} />
      <Gauge ref={gaugeRef} />
      <Counter ref={barRef} active={active} />
      {failed && <Fallback />}
      <Loader progress={loadP} ready={ready} />
    </>
  );
}
