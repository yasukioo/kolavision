import {forwardRef} from 'react';
import {CHAPTERS, LAYERS, LINKS, PLATFORM, PRODUCTS, type Chapter} from '../content';

// One fixed copy block per chapter. Opacity / transform / blur are written every frame from scroll
// progress (see App), so React renders these once.

function Eyebrow({children}: {children: React.ReactNode}) {
  return (
    <div className="halo mb-5 flex items-center gap-4 md:mb-7">
      <span className="h-px w-7 bg-pearl/80" />
      <span className="font-mono text-label uppercase text-pearl/90">{children}</span>
    </div>
  );
}

function HeroExtras({onDiscover}: {onDiscover: () => void}) {
  return (
    <div className="mt-8 flex flex-col items-start gap-6 md:mt-10">
      <button data-hot onClick={onDiscover} className="ulink halo pointer-events-auto flex cursor-pointer items-center gap-3 font-mono text-label uppercase text-pearl">
        穿过云层
        <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden>
          <path d="M5 0v11M1 7l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1" />
        </svg>
      </button>
    </div>
  );
}

function LayerList() {
  return (
    <dl className="mt-8 w-full max-w-[380px] md:mt-10">
      {LAYERS.map((n) => (
        <div key={n.tier} className="flex items-baseline gap-6 border-t border-pearl/22 py-3.5 last:border-b">
          <dt className="halo w-14 shrink-0 font-mono text-label uppercase text-pearl/65">{n.tier}</dt>
          <dd className="display halo text-[19px] leading-tight">{n.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const Block = forwardRef<HTMLDivElement, {c: Chapter; onDiscover: () => void}>(function Block({c, onDiscover}, ref) {
  const pos = c.place === 'low' ? 'md:bottom-[19vh] md:top-auto' : 'md:top-[26vh] md:bottom-auto';
  return (
    <div
      ref={ref}
      className={`copy-block pointer-events-none fixed inset-x-0 bottom-20 z-10 px-5 md:inset-x-auto md:left-[4.2vw] md:px-0 ${pos}`}
      style={{opacity: c.fadeIn ? 0 : 1}}
    >
      <Eyebrow>{c.eyebrow}</Eyebrow>
      <h2 className="display halo text-display-sm md:text-display">
        {c.line1}
        <br />
        <em>{c.line2}</em>
      </h2>
      <p className="halo mt-5 max-w-[30em] text-copy text-pearl/92 md:mt-7">{c.body}</p>
      {c.id === 'sky' && <HeroExtras onDiscover={onDiscover} />}
      {c.id === 'land' && <LayerList />}
    </div>
  );
});

export function CopyBlocks({refs, onDiscover}: {refs: React.MutableRefObject<(HTMLDivElement | null)[]>; onDiscover: () => void}) {
  return (
    <>
      <div className="copy-scrim pointer-events-none fixed inset-0 z-[5]" aria-hidden />
      {CHAPTERS.slice(0, 5).map((c, i) => (
        <Block
          key={c.id}
          c={c}
          onDiscover={onDiscover}
          ref={(el) => {
            refs.current[i] = el;
          }}
        />
      ))}
    </>
  );
}

/** the closing card: a frosted glass panel on the right, the submarine hangs to its left */
export const Platform = forwardRef<HTMLDivElement, {onTop: () => void}>(function Platform({onTop}, ref) {
  return (
    <section
      ref={ref}
      aria-label={`${PLATFORM} 智能仿真平台`}
      className="glass-card pointer-events-none fixed inset-x-[4vw] bottom-[3vh] top-[34vh] z-10 overflow-y-auto rounded-[22px] md:inset-x-auto md:bottom-[9vh] md:left-auto md:right-[5vw] md:top-[13vh] md:w-[min(560px,44vw)]"
      style={{opacity: 0, visibility: 'hidden'}}
    >
      <div className="flex min-h-full flex-col justify-start md:justify-center px-6 py-7 md:px-[2.6vw] md:py-[4vh]">
        <div className="font-mono text-label uppercase text-pearl/70">Intelligent Simulation Platform</div>
        <h2 className="display mt-3 text-[34px] leading-[1.05] md:mt-4 md:text-[46px]">{PLATFORM}</h2>
        <p className="display mt-1.5 text-[16px] text-pearl/75 md:text-[19px]">智能仿真平台 · 视景 / 仿真 / 工具 / 互操作 / AI</p>
        <ul className="mt-5 grid grid-cols-1 gap-x-6 md:mt-7 md:grid-cols-2">
          {PRODUCTS.map((p) => (
            <li key={p.name} className="border-t border-pearl/18 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-sans text-[15px] font-[560] tracking-[0.01em]">{p.name}</span>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-pearl/60">{p.role}</span>
              </div>
              <p className="mt-1 hidden text-[12.5px] leading-snug text-pearl/68 md:block">{p.note}</p>
            </li>
          ))}
        </ul>
        <div className="pointer-events-auto mt-6 flex flex-wrap gap-2.5 md:mt-8">
          {LINKS.contact && (
            <a data-hot href={LINKS.contact} className="tide-btn flex items-center gap-3 rounded-[10px] px-5 py-3.5 font-mono text-[11px] uppercase tracking-[0.16em]">
              联系我们
              <svg className="arrow" width="11" height="11" viewBox="0 0 11 11" aria-hidden>
                <path d="M1 10L10 1M3 1h7v7" fill="none" stroke="currentColor" strokeWidth="1.1" />
              </svg>
            </a>
          )}
          {LINKS.repo && (
            <a data-hot href={LINKS.repo} className="chip flex items-center gap-3 rounded-[10px] px-5 py-3.5 font-mono text-[11px] uppercase tracking-[0.16em]">
              GitHub
            </a>
          )}
          <button data-hot onClick={onTop} className="chip flex cursor-pointer items-center gap-3 rounded-[10px] px-5 py-3.5 font-mono text-[11px] uppercase tracking-[0.16em]">
            回到云端
            <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden>
              <path d="M5 12V1M1 5l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1" />
            </svg>
          </button>
        </div>
        <p className="mt-4 font-mono text-[9.5px] uppercase leading-relaxed tracking-[0.12em] text-pearl/45">本页三维场景为浏览器内 WebGL 实时演示，并非产品实机画面。</p>
      </div>
    </section>
  );
});
