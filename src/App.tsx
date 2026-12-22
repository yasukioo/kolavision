import Lenis from 'lenis';
import {Component, useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {BRAND, CHAPTERS, SCROLL_VH, blockState, chapterAt, fromScroll, toScroll} from './content';
import {Engine} from './engine/Engine';
import {Counter, Gauge, Loading, Nav, Rail, ScrollCue} from './ui/Chrome';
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
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const activeVideo = useRef(0);
  const watchingVideo = useRef(false);
  const setVideo = useCallback((i: number, el: HTMLVideoElement | null) => {
    videoRefs.current[i] = el;
  }, []);
  const selectVideo = useCallback((i: number) => {
    const prev = videoRefs.current[activeVideo.current];
    const next = videoRefs.current[i];
    if (prev && prev !== next) prev.pause();
    activeVideo.current = i;
    if (watchingVideo.current) next?.play().catch(() => {});
  }, []);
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
    // the page shows at once; the scene fades in over the sky colour when it is built
    canvas.className = 'scene-canvas';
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
    // the page cannot be scrolled until the scene is there to follow it
    lenis?.stop();
    document.documentElement.style.overflow = 'hidden';
    const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = () => (lenis ? lenis.scroll : window.scrollY) / maxScroll();

    // A full-screen video turns a phone to landscape. Page height is in vh, so the same scroll offset
    // would then be a different page. Hold the place while full screen, and return to it after any turn.
    let at0 = 0; // scroll fraction of the last frame
    let held: number | null = null;
    let release = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const restore = (s: number) => {
      const y = s * maxScroll();
      lenis?.resize();
      lenis?.scrollTo(y, {immediate: true, force: true});
      window.scrollTo(0, y);
    };
    const enterFull = () => {
      clearTimeout(release);
      held ??= at0;
      document.documentElement.classList.add('watching-full');
    };
    const leaveFull = () => {
      if (held === null) return;
      clearTimeout(release);
      // the screen turns back a moment after leaving
      release = window.setTimeout(() => {
        restore(held!);
        held = null;
        document.documentElement.classList.remove('watching-full');
      }, 600);
    };
    const onFullscreen = () => {
      const d = document as Document & {webkitFullscreenElement?: Element | null};
      if (d.fullscreenElement || d.webkitFullscreenElement) enterFull();
      else leaveFull();
    };

    let alive = true;
    let raf = 0;
    let shown = -1;
    let watching = false;
    const demoChapter = CHAPTERS.findIndex((c) => c.id === 'demo');
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      lenis?.raf(now);
      at0 = held ?? progress();
      const at = fromScroll(at0);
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
      const video = videoRefs.current[activeVideo.current];
      if (video && !watching && at.d > 0.6) {
        watching = true;
        watchingVideo.current = true;
        if (!reduce) video.play().catch(() => {});
      } else if (watching && at.d < 0.2) {
        watching = false;
        watchingVideo.current = false;
        videoRefs.current.forEach((v) => v?.pause());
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
      if (barRef.current) barRef.current.style.transform = `scaleX(${at0.toFixed(4)})`;
      const ch = at.d > 0.5 ? demoChapter : chapterAt(p);
      if (ch !== shown) {
        shown = ch;
        setActive(ch);
      }
    };
    raf = requestAnimationFrame(loop);

    engine
      .init(() => {})
      .then(() => {
        if (!alive) return;
        setReady(true);
        canvas.classList.add('on');
        document.documentElement.style.overflow = '';
        lenis?.start();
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

    const onResize = () => {
      engine.resize();
      // a turn or full screen, not the address bar sliding away
      const turned = window.innerWidth !== width || Math.abs(window.innerHeight - height) > height * 0.25;
      width = window.innerWidth;
      height = window.innerHeight;
      if (turned || held !== null) restore(held ?? at0);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      engine.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('webkitfullscreenchange', onFullscreen);
    // iPhone Safari and the Android in-app browsers report the video's full screen on the video itself
    const players = videoRefs.current.filter((v): v is HTMLVideoElement => v !== null);
    const enterEvents = ['webkitbeginfullscreen', 'x5videoenterfullscreen'];
    const leaveEvents = ['webkitendfullscreen', 'x5videoexitfullscreen'];
    players.forEach((player) => {
      enterEvents.forEach((n) => player.addEventListener(n, enterFull));
      leaveEvents.forEach((n) => player.addEventListener(n, leaveFull));
    });
    window.addEventListener('pointermove', onMove);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('webkitfullscreenchange', onFullscreen);
      players.forEach((player) => {
        enterEvents.forEach((n) => player.removeEventListener(n, enterFull));
        leaveEvents.forEach((n) => player.removeEventListener(n, leaveFull));
      });
      clearTimeout(release);
      document.documentElement.classList.remove('watching-full');
      window.removeEventListener('pointermove', onMove);
      lenis?.destroy();
      document.documentElement.style.overflow = '';
      lenisRef.current = null;
      engine.dispose();
      canvas.remove();
    };
  }, []);

  return (
    <>
      <div ref={hostRef} className="stage" />
      <Loading ready={ready} />
      <main className="relative z-0" style={{height: `${SCROLL_VH}vh`}}>
        <h1 className="sr-only">{BRAND} 智能仿真平台</h1>
      </main>
      <Nav onJump={jump} />
      <Rail active={active} onJump={jump} />
      <CopyBlocks refs={blocks} onDiscover={() => jump(CHAPTERS[1].anchor)} />
      <Demo ref={demoRef} setVideo={setVideo} onSelect={selectVideo} />
      <Platform ref={cardRef} onTop={() => jump(0)} />
      <ScrollCue ref={cueRef} ready={ready} />
      <Gauge ref={gaugeRef} />
      <Counter ref={barRef} active={active} />
      {failed && <Fallback />}
    </>
  );
}
