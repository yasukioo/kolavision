import {forwardRef, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {ARCH, CHAPTERS, CONTACT_EVENT, DEMO_VIDEOS, LAYERS, LINKS, PLATFORM, type Chapter} from '../content';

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

/** A tiled collection of screen recordings, over the held scene. Nothing plays or enlarges until the viewer asks. */
export const Demo = forwardRef<HTMLDivElement, {setVideo: (i: number, el: HTMLVideoElement | null) => void}>(function Demo({setVideo}, ref) {
  const c = CHAPTERS.find((x) => x.id === 'demo')!;
  const [expanded, setExpanded] = useState<number | null>(null);
  const lightboxVideo = useRef<HTMLVideoElement>(null);

  const tiles = useRef<(HTMLVideoElement | null)[]>([]);
  // where the tile was when it was enlarged, so the big player carries on from there
  const resume = useRef({time: 0, playing: false});

  const expand = (i: number) => {
    const v = tiles.current[i];
    resume.current = {time: v?.currentTime ?? 0, playing: !!v && !v.paused};
    tiles.current.forEach((t) => t?.pause());
    setExpanded(i);
  };

  useEffect(() => {
    if (expanded === null) return;
    const big = lightboxVideo.current;
    if (big) {
      big.currentTime = resume.current.time;
      if (resume.current.playing) big.play().catch(() => {});
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setExpanded(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  return (
    <section ref={ref} aria-label={c.eyebrow} className="demo pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-center px-4" style={{opacity: 0, visibility: 'hidden'}}>
      <div className="demo-box">
        <Eyebrow>{c.eyebrow}</Eyebrow>
        <h2 className="display halo text-[26px] leading-tight md:text-[34px]">
          {c.line1}
          <em>{c.line2}</em>
        </h2>
        <p className="halo mt-3 text-[13px] text-pearl/85">{c.body}</p>
        <div className="demo-grid pointer-events-auto mt-5">
          {DEMO_VIDEOS.map((v, i) => (
            <article key={v.id}>
              <h3 className="display halo mb-2 text-[17px] md:text-[19px]">{v.title}</h3>
              <div className="demo-tile">
                <video
                  ref={(el) => {
                    tiles.current[i] = el;
                    setVideo(i, el);
                  }}
                  className="demo-tile-video"
                  src={`${import.meta.env.BASE_URL}${v.src}`}
                  poster={v.poster ? `${import.meta.env.BASE_URL}${v.poster}` : undefined}
                  preload="none"
                  loop
                  playsInline
                  controls
                />
                <button data-hot onClick={() => expand(i)} className="demo-tile-expand cursor-pointer" aria-label={`放大查看：${v.title}`} title="放大">
                  <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
                    <path d="M1 5V1h4M13 5V1H9M1 9v4h4M13 9v4H9" />
                  </svg>
                </button>
              </div>
              <p className="demo-tile-body halo mt-2.5 text-pearl/85">{v.body}</p>
            </article>
          ))}
        </div>
      </div>

      {expanded !== null &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label={DEMO_VIDEOS[expanded].title} data-lenis-prevent onClick={() => setExpanded(null)} className="demo-lightbox fixed inset-0 z-50 flex touch-none items-center justify-center p-4 md:p-10">
            <div className="demo-lightbox-box" onClick={(e) => e.stopPropagation()}>
              <h3 className="display halo mb-3 text-[20px]">{DEMO_VIDEOS[expanded].title}</h3>
              <video
                ref={lightboxVideo}
                className="demo-lightbox-video"
                src={`${import.meta.env.BASE_URL}${DEMO_VIDEOS[expanded].src}`}
                poster={DEMO_VIDEOS[expanded].poster ? `${import.meta.env.BASE_URL}${DEMO_VIDEOS[expanded].poster}` : undefined}
                playsInline
                controls
                loop
              />
              <p className="halo mt-3 text-[13px] text-pearl/85">{DEMO_VIDEOS[expanded].body}</p>
              <button className="chip mt-3 cursor-pointer rounded-[9px] px-5 py-2.5 text-[12px]" onClick={() => setExpanded(null)}>
                关闭
              </button>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
});

/** 联系我们: opens the QR code over the page. It lives in <body>, outside the card's transform and zoom. */
function Contact() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(CONTACT_EVENT, show);
    return () => window.removeEventListener(CONTACT_EVENT, show);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <>
      <button data-hot onClick={() => setOpen(true)} className="tide-btn cursor-pointer rounded-[9px] px-4 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.14em]">
        联系我们
      </button>
      {open &&
        createPortal(
          // data-lenis-prevent + touch-none: the page does not scroll away underneath
          <div role="dialog" aria-modal="true" aria-label="扫码联系" data-lenis-prevent onClick={() => setOpen(false)} className="fixed inset-0 z-40 flex touch-none flex-col items-center justify-center gap-5 bg-[#03101c]/80 p-6">
            <img src={`${import.meta.env.BASE_URL}${LINKS.contactQr}`} alt="微信二维码" onClick={(e) => e.stopPropagation()} className="w-[min(300px,76vw)] rounded-[16px] bg-white" />
            <p className="text-[15px] text-pearl">微信扫码联系 {PLATFORM}</p>
            <p className="text-[12px] text-pearl/65">手机上可长按二维码识别</p>
            <button className="chip cursor-pointer rounded-[9px] px-5 py-2.5 text-[12px]">关闭</button>
          </div>,
          document.body,
        )}
    </>
  );
}

type Tone = 'violet' | 'blue' | 'green' | 'amber';

function Tier({tone, label, children}: {tone: Tone; label: string; children: React.ReactNode}) {
  return (
    <div className={`tier tier-${tone}`}>
      <span className="tier-tag">{label}</span>
      {children}
    </div>
  );
}

function Node({name, note}: {name: string; note: string}) {
  return (
    <div className="node">
      <span className="node-name">{name}</span>
      <span className="node-note">{note}</span>
    </div>
  );
}

/** vertical data flow between two tiers */
function Flow({label}: {label?: string}) {
  return (
    <div className={`flow ${label ? 'flow-labelled' : ''}`} aria-hidden={!label}>
      <span className="flow-line" />
      {label && <span className="flow-label">{label}</span>}
      {label && <span className="flow-line flow-up" />}
    </div>
  );
}

/**
 * The closing panel: the platform's layered architecture on frosted glass, the submarine hangs to its left.
 * The stack is scaled down as a whole when the panel is shorter than it, so nothing is ever cut off.
 */
export const Platform = forwardRef<HTMLDivElement, {onTop: () => void}>(function Platform({onTop}, ref) {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const b = box.current;
      const c = body.current;
      if (!b || !c) return;
      c.style.zoom = '1';
      c.style.zoom = String(Math.min(1, b.clientHeight / c.scrollHeight));
    };
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return (
    <section
      ref={ref}
      aria-label={`${PLATFORM} 智能仿真平台架构`}
      className="glass-card pointer-events-none fixed inset-x-[3vw] bottom-[2vh] top-[9vh] z-10 rounded-[22px] md:inset-x-auto md:bottom-[5vh] md:right-[4vw] md:top-[11vh] md:w-[min(600px,46vw)]"
      style={{opacity: 0, visibility: 'hidden'}}
    >
      <div ref={box} className="absolute inset-3 flex items-center justify-center overflow-hidden md:inset-5">
        <div ref={body} className="arch w-full">
          <header className="arch-head">
            <h2 className="font-sans text-[30px] font-[600] leading-none tracking-[0.02em]">{PLATFORM}</h2>
            <p className="display mt-2 text-[15px]">智能仿真平台</p>
          </header>
          <Flow />
          <Tier tone="violet" label={ARCH.ai.layer}>
            <Node name={ARCH.ai.name} note={ARCH.ai.note} />
          </Tier>
          <Flow />
          <Tier tone="blue" label={ARCH.engines.layer}>
            <div className="grid grid-cols-2 gap-2">
              {ARCH.engines.items.map((n) => (
                <Node key={n.name} {...n} />
              ))}
            </div>
          </Tier>
          <Flow />
          <Tier tone="green" label={ARCH.tools.layer}>
            <div className="grid grid-cols-2 gap-2">
              {ARCH.tools.items.map((n) => (
                <Node key={n.name} {...n} />
              ))}
            </div>
          </Tier>
          <Flow label={ARCH.link} />
          <Tier tone="amber" label={ARCH.bridge.layer}>
            <Node name={ARCH.bridge.name} note={ARCH.bridge.note} />
            <div className="mt-2 grid grid-cols-2 gap-2">
              {ARCH.external.map((n) => (
                <div key={n.name} className="node node-ext">
                  <span className="node-name">{n.name}</span>
                  <span className="node-note">{n.note}</span>
                </div>
              ))}
            </div>
          </Tier>
          <p className="pointer-events-auto mt-2 text-right text-[9.5px] text-pearl/45">
            战机模型：
            <a data-hot className="underline" href="https://sketchfab.com/3d-models/boeing-fa-18ef-super-hornet-f71e9fea01e24fea9b1b380161d21d38" target="_blank" rel="noreferrer">
              F/A-18E/F “Super Hornet” by andertan
            </a>
            ，
            <a data-hot className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
              CC BY 4.0
            </a>
            （已压缩、去除原贴图并重新着色）
          </p>
          <div className="pointer-events-auto mt-3 flex items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {LINKS.contactQr && <Contact />}
              {LINKS.repo && (
                <a data-hot href={LINKS.repo} className="chip rounded-[9px] px-4 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.14em]">
                  GitHub
                </a>
              )}
              <button data-hot onClick={onTop} className="chip cursor-pointer rounded-[9px] px-4 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.14em]">
                回到云端 ↑
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});
