import {forwardRef, useEffect, useRef, useState} from 'react';
import {BRAND, CHAPTERS, NAV} from '../content';

/** The mark: a globe of meridians inside a lens ring. */
export function Mark({size = 20, className = ''}: {size?: number; className?: string}) {
  return (
    <svg width={size} height={size} viewBox="-12 -12 24 24" className={className} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="0.9">
        <circle r="10.4" opacity="0.55" />
        <circle r="7.4" />
        <ellipse rx="3.3" ry="7.4" />
        <path d="M-7.4 0H7.4M-6.4 -3.7H6.4M-6.4 3.7H6.4" />
      </g>
    </svg>
  );
}

export function Nav({onJump}: {onJump: (p: number) => void}) {
  const [open, setOpen] = useState(false);
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between px-5 pt-5 md:px-[4.2vw] md:pt-8">
      <a
        href="#"
        data-hot
        onClick={(e) => {
          e.preventDefault();
          onJump(0);
        }}
        className="pointer-events-auto flex items-center gap-3"
        aria-label={`${BRAND}，回到顶部`}
      >
        <Mark size={24} className="text-pearl drop-shadow-[0_1px_8px_rgba(3,10,32,0.45)]" />
        <span className="halo font-sans text-[17px] font-[560] tracking-[0.06em] text-pearl">{BRAND}</span>
      </a>

      <nav className="pointer-events-auto hidden items-center gap-10 md:flex" aria-label="章节">
        {NAV.map((l) => (
          <button key={l.label} data-hot onClick={() => onJump(l.p)} className="ulink halo cursor-pointer font-mono text-label uppercase text-pearl/90">
            {l.label}
          </button>
        ))}
        <span className="h-3 w-px bg-pearl/30" />
        <button data-hot onClick={() => onJump(1)} className="halo flex cursor-pointer items-center gap-2 font-mono text-label uppercase text-pearl">
          平台
          <svg width="10" height="10" viewBox="0 0 11 11" aria-hidden>
            <path d="M1 10L10 1M3 1h7v7" fill="none" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        </button>
      </nav>

      <button className="pointer-events-auto halo cursor-pointer font-mono text-label uppercase md:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? '关闭' : '目录'}
      </button>
      {open && (
        <div className="pointer-events-auto fixed inset-x-5 top-16 flex flex-col gap-5 md:hidden">
          {[{label: '云端', p: 0}, ...NAV, {label: '平台', p: 1}].map((l) => (
            <button
              key={l.label}
              onClick={() => {
                setOpen(false);
                onJump(l.p);
              }}
              className="display halo cursor-pointer text-left text-[30px]"
            >
              {l.label}
            </button>
          ))}
        </div>
      )}
    </header>
  );
}

export function Rail({active, onJump}: {active: number; onJump: (p: number) => void}) {
  return (
    <aside className={`pointer-events-none fixed right-[2.6vw] top-1/2 z-20 hidden -translate-y-1/2 transition-opacity duration-700 md:block ${active === CHAPTERS.length - 1 ? 'opacity-0' : 'opacity-100'}`} aria-label="章节">
      <ol className="flex flex-col items-end gap-[15px]">
        {CHAPTERS.map((c, i) => (
          <li key={c.id}>
            <button data-hot onClick={() => onJump(c.anchor)} className="pointer-events-auto group flex cursor-pointer items-center gap-3 py-1" aria-label={c.rail} aria-current={i === active}>
              <span
                className={`halo whitespace-nowrap font-mono text-label uppercase transition-all duration-500 ${
                  i === active ? 'translate-x-0 opacity-90' : 'translate-x-2 opacity-0 group-hover:translate-x-0 group-hover:opacity-60'
                }`}
              >
                {c.rail}
              </span>
              <span className={`block h-px bg-pearl transition-all duration-500 ${i === active ? 'w-7 opacity-100' : 'w-3 opacity-45 group-hover:w-5 group-hover:opacity-80'}`} />
            </button>
          </li>
        ))}
      </ol>
    </aside>
  );
}

/** bottom-right chapter counter with a hairline progress (width written per frame by App) */
export const Counter = forwardRef<HTMLDivElement, {active: number}>(function Counter({active}, barRef) {
  return (
    <div className="pointer-events-none fixed bottom-6 right-5 z-20 flex items-center gap-4 md:bottom-9 md:right-[4.2vw]">
      <span className="halo font-mono text-[13px] tabular-nums tracking-[0.06em]">
        {CHAPTERS[active].num}
        <span className="mx-1.5 text-pearl/45">/</span>
        <span className="text-pearl/55">{String(CHAPTERS.length).padStart(2, '0')}</span>
      </span>
      <span className="relative hidden h-px w-24 bg-pearl/22 md:block">
        <span ref={barRef} className="absolute inset-y-0 left-0 block w-full origin-left bg-pearl" style={{transform: 'scaleX(0)'}} />
      </span>
    </div>
  );
});

export const ScrollCue = forwardRef<HTMLDivElement>(function ScrollCue(_, ref) {
  return (
    <div ref={ref} className="pointer-events-none fixed bottom-6 left-5 z-20 flex items-center gap-4 md:bottom-9 md:left-[4.2vw]">
      <span className="relative block h-10 w-px overflow-hidden bg-pearl/25">
        <span className="cue-line absolute inset-0 bg-pearl" />
      </span>
      <span className="halo font-mono text-label uppercase text-pearl/85">向下滚动 · 开始下降</span>
    </div>
  );
});

/** live altitude / depth of the camera, bottom-left (text + marker written per frame by App) */
export const Gauge = forwardRef<HTMLDivElement>(function Gauge(_, ref) {
  return (
    <div ref={ref} className="halo pointer-events-none fixed bottom-6 left-5 z-20 flex items-center gap-4 md:bottom-9 md:left-[4.2vw]" style={{opacity: 0}} aria-hidden>
      <span className="relative block h-[60px] w-[7px]">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <span key={i} className="absolute left-0 h-px bg-pearl/45" style={{top: i * 10, width: i % 3 === 0 ? 7 : 4}} />
        ))}
        <span className="absolute left-0 top-[40px] h-px w-[7px] bg-[#7fd0ff]" />
        <span data-d className="absolute -left-[3px] top-[2px] block h-[5px] w-[5px] rounded-full bg-pearl" />
      </span>
      <span className="flex flex-col gap-1">
        <span data-l className="font-mono text-label uppercase text-pearl/70">海拔</span>
        <span data-v className="font-mono text-[18px] tabular-nums tracking-[0.02em]">0 m</span>
      </span>
    </div>
  );
});

/** custom cursor: a ring that swells over controls */
export function Cursor() {
  const ring = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const [enabled] = useState(() => typeof window !== 'undefined' && matchMedia('(hover: hover) and (pointer: fine)').matches);
  useEffect(() => {
    if (!enabled) return;
    document.body.classList.add('custom-cursor');
    let x = innerWidth / 2;
    let y = innerHeight / 2;
    let rx = x;
    let ry = y;
    let raf = 0;
    const move = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      const t = e.target as HTMLElement | null;
      ring.current?.classList.toggle('hot', !!t?.closest('[data-hot],button,a'));
    };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      rx += (x - rx) * 0.2;
      ry += (y - ry) * 0.2;
      if (ring.current) ring.current.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      if (dot.current) dot.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };
    window.addEventListener('pointermove', move);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move);
      document.body.classList.remove('custom-cursor');
    };
  }, [enabled]);
  if (!enabled) return null;
  return (
    <>
      <div ref={ring} className="cursor" aria-hidden />
      <div ref={dot} className="cursor-dot" aria-hidden />
    </>
  );
}

export function Loader({progress, ready}: {progress: number; ready: boolean}) {
  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#06182c] text-pearl transition-opacity duration-[1200ms] ease-out ${ready ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
      aria-hidden={ready}
    >
      <Mark size={40} className="text-pearl/90" />
      <span className="mt-5 font-sans text-[24px] font-[560] tracking-[0.08em]">{BRAND}</span>
      <span className="mt-9 h-px w-44 overflow-hidden bg-pearl/15">
        <span className="block h-full bg-pearl/80 transition-[width] duration-500" style={{width: `${Math.round(progress * 100)}%`}} />
      </span>
      <span className="mt-4 font-mono text-label uppercase text-pearl/55">正在生成地形与海洋</span>
    </div>
  );
}
