"use client";

import { type CSSProperties, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { ArrowLeft, House } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { APP_NAME, pageTitle } from "@/lib/brand";

/*
 * The 404 page, after easyui « Not Found » (easyui.site/components/not-found): a
 * frosted-glass folder over a big « 404 », with pointer parallax on a computer.
 * Adapted to Maho: French, the app's monochrome tokens instead of easyui's
 * orange and blue (so it follows the light and dark themes): a quiet surface panel,
 * the digits in ink (the brightest thing, as easyui's white), the app's buttons and
 * next/link. It renders inside the app shell (which owns <main>), so it is a section.
 */

// The illustration is drawn on a 460 × 360 stage and scaled to its box. Local
// coordinates start at the artwork's centre; the whole group is turned 8°.
const W = 460;
const H = 360;
const CX = 230;
const CY = 185;
const TILT = 8;

const GLASS = { x: -151, y: -31, w: 288, h: 142 };
/** Folder outline (tab on the top left), in glass-local px. */
const FOLDER = "M12 0H64Q72 0 78 6L90 20Q94 26 102 26H276Q288 26 288 38V130Q288 142 276 142H12Q0 142 0 130V12Q0 0 12 0Z";
/** « 4 »: outline and its triangular counter (even-odd). */
const FOUR = "M76 0H110V102H124V134H110V154H76V134H0V102ZM76 46V102H36Z";
/** « 0 »: ellipse and its counter (even-odd), centred on (-6, -40). */
const ZERO = "M-69 -40a63 77 0 1 0 126 0a63 77 0 1 0 -126 0ZM-43 -40a37 49 0 1 1 74 0a37 49 0 1 1 -74 0Z";
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

// The glass, as real CSS so it can fall back to an opaque fill where backdrop-filter
// is missing. Colours come from the theme: surface panel, ink digits, surface glass.
const CSS = `
.hs404-glass{background:linear-gradient(180deg,var(--surface-raised) 0%,var(--surface) 100%);}
@supports ((-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px))){
  .hs404-glass{
    background:linear-gradient(180deg,color-mix(in srgb,var(--surface) 45%,transparent) 0%,color-mix(in srgb,var(--surface) 70%,transparent) 100%);
    -webkit-backdrop-filter:blur(6px) saturate(1.1);
    backdrop-filter:blur(6px) saturate(1.1);
    transition:-webkit-backdrop-filter .4s ease,backdrop-filter .4s ease;
  }
  @media (hover:hover) and (pointer:fine){
    .hs404-hero:hover .hs404-glass{-webkit-backdrop-filter:blur(3px) saturate(1.1);backdrop-filter:blur(3px) saturate(1.1);}
  }
}
`;

function Illustration() {
  const reduce = useReducedMotion();
  const uid = useId().replace(/:/g, "");
  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / W);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // pointer parallax (a mouse only): each layer moves its own amount, for depth
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 90, damping: 18, mass: 0.6 });
  const sy = useSpring(my, { stiffness: 90, damping: 18, mass: 0.6 });
  useEffect(() => {
    if (reduce || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const move = (e: PointerEvent) => {
      mx.set((e.clientX / window.innerWidth - 0.5) * 2);
      my.set((e.clientY / window.innerHeight - 0.5) * 2);
    };
    const reset = () => {
      mx.set(0);
      my.set(0);
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", reset);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", reset);
    };
  }, [reduce, mx, my]);

  const panelX = useTransform(sx, (v) => v * -5);
  const panelY = useTransform(sy, (v) => v * -3);
  const textX = useTransform(sx, (v) => v * 4);
  const textY = useTransform(sy, (v) => v * 2.5);
  const glassX = useTransform(sx, (v) => v * 11);
  const glassY = useTransform(sy, (v) => v * 7);
  const markX = useTransform(sx, (v) => v * 16);
  const markY = useTransform(sy, (v) => v * 10);

  const spring = (delay: number) => (reduce ? { duration: 0 } : ({ type: "spring", duration: 0.9, bounce: 0.18, delay } as const));
  const layer = "absolute inset-0";
  const svgProps = { viewBox: `0 0 ${W} ${H}`, className: "absolute inset-0 h-full w-full overflow-visible", "aria-hidden": true } as const;
  const group = `translate(${CX} ${CY}) rotate(${TILT})`;
  const anchor: CSSProperties = { position: "absolute", left: CX, top: CY, width: 0, height: 0, transform: `rotate(${TILT}deg)` };

  return (
    <div
      ref={wrap}
      role="img"
      aria-label="Un dossier en verre dépoli devant le nombre 404"
      className="hs404-hero relative mx-auto w-full max-w-[280px] sm:max-w-[400px] lg:max-w-[460px]"
      style={{ aspectRatio: `${W} / ${H}`, opacity: scale === null ? 0 : 1 }}
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <svg width="0" height="0" className="absolute" aria-hidden>
        <defs>
          <clipPath id={`${uid}-folder`} clipPathUnits="objectBoundingBox">
            <path d={FOLDER} transform={`scale(${1 / GLASS.w} ${1 / GLASS.h})`} />
          </clipPath>
        </defs>
      </svg>

      <div className="absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${scale ?? 1})` }}>
        <motion.div
          className="absolute inset-0"
          animate={reduce ? undefined : { y: [0, -5, 0] }}
          transition={reduce ? undefined : { repeat: Infinity, duration: 6, ease: "easeInOut" }}
        >
          {/* 1 · the back panel, a raised surface with a hairline */}
          <motion.div className={layer} style={{ x: panelX, y: panelY }}>
            <motion.div className="absolute inset-0" initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring(0)}>
              <svg {...svgProps}>
                <defs>
                  <linearGradient id={`${uid}-panel`} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="var(--surface)" />
                    <stop offset="0.72" stopColor="var(--surface)" />
                    <stop offset="1" stopColor="var(--surface-raised)" />
                  </linearGradient>
                </defs>
                <g transform={group}>
                  <rect x={-140} y={-63} width={285} height={168} rx={9} fill={`url(#${uid}-panel)`} stroke="var(--border-hover)" strokeWidth={1} />
                </g>
              </svg>
            </motion.div>
          </motion.div>

          {/* 2 · the big 404, in ink: it reads on the panel and on the page */}
          <motion.div className={layer} style={{ x: textX, y: textY }}>
            <motion.div
              className="absolute inset-0"
              initial={reduce ? false : { opacity: 0, y: 22, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={spring(0.08)}
              style={{ transformOrigin: "50% 50%" }}
            >
              <svg {...svgProps} style={{ filter: "drop-shadow(0 6px 10px rgb(0 0 0 / 0.25))" }}>
                <g transform={group} fill="var(--text-primary)" stroke="var(--text-primary)" strokeWidth={6} strokeLinejoin="round">
                  <path d={FOUR} fillRule="evenodd" transform="translate(-177 -117)" />
                  <path d={ZERO} fillRule="evenodd" />
                  <path d={FOUR} fillRule="evenodd" transform="translate(45 -117)" />
                </g>
              </svg>
            </motion.div>
          </motion.div>

          {/* 3 · the frosted-glass folder */}
          <motion.div className={layer} style={{ x: glassX, y: glassY }}>
            <div style={anchor}>
              <motion.div
                style={{ position: "absolute", left: GLASS.x, top: GLASS.y, width: GLASS.w, height: GLASS.h }}
                initial={reduce ? false : { y: 30 }}
                animate={{ y: 0 }}
                whileHover={reduce ? undefined : { y: -6 }}
                transition={spring(0.2)}
              >
                {/* soft shadow under the glass */}
                <div
                  aria-hidden
                  style={{ position: "absolute", left: 14, right: 14, bottom: -10, height: 40, borderRadius: 24, background: "color-mix(in srgb, var(--text-primary) 22%, transparent)", filter: "blur(22px)" }}
                />
                <motion.div
                  className="hs404-glass"
                  style={{ position: "absolute", inset: 0, clipPath: `url(#${uid}-folder)`, WebkitClipPath: `url(#${uid}-folder)` }}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: reduce ? 0 : 0.5, delay: reduce ? 0 : 0.25, ease: EASE_OUT }}
                />
                {/* the glass's rim */}
                <svg width={GLASS.w} height={GLASS.h} viewBox={`0 0 ${GLASS.w} ${GLASS.h}`} className="pointer-events-none absolute inset-0" aria-hidden>
                  <defs>
                    <linearGradient id={`${uid}-rim`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="var(--text-primary)" stopOpacity="0.55" />
                      <stop offset="0.45" stopColor="var(--text-primary)" stopOpacity="0.15" />
                      <stop offset="1" stopColor="var(--text-primary)" stopOpacity="0.08" />
                    </linearGradient>
                  </defs>
                  <path d={FOLDER} fill="none" stroke={`url(#${uid}-rim)`} strokeWidth={1.2} />
                </svg>
              </motion.div>
            </div>
          </motion.div>

          {/* 4 · the cross */}
          <motion.div className={layer} style={{ x: markX, y: markY }}>
            <div style={anchor}>
              <motion.div
                style={{ position: "absolute", left: -33, top: 79, width: 56, height: 56 }}
                initial={reduce ? false : { scale: 0, rotate: -70 }}
                animate={{ scale: 1, rotate: 0 }}
                whileHover={reduce ? undefined : { rotate: 90 }}
                transition={reduce ? { duration: 0 } : { type: "spring", duration: 0.7, bounce: 0.35, delay: 0.5 }}
              >
                <svg viewBox="0 0 56 56" width="56" height="56" aria-hidden style={{ filter: "drop-shadow(0 4px 6px rgb(0 0 0 / 0.3))" }}>
                  <g transform="translate(28 28)" fill="var(--text-primary)">
                    <rect x={-23} y={-5.5} width={46} height={11} rx={5.5} transform="rotate(45)" />
                    <rect x={-23} y={-5.5} width={46} height={11} rx={5.5} transform="rotate(-45)" />
                  </g>
                </svg>
              </motion.div>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}

export function NotFound({
  title = "Cette page n’existe pas.",
  description = `Cette adresse n’existe pas dans ${APP_NAME}. Elle a peut-être été mal saisie ou déplacée.`,
  homeHref = "/",
  homeLabel = "Retour à mon espace",
  documentTitle = pageTitle("Page introuvable"),
}: {
  title?: string;
  /** The tab title. Set on the page's one <title>, where AppBadge adds the unread count. */
  documentTitle?: string;
  description?: ReactNode;
  homeHref?: string;
  homeLabel?: string;
}) {
  const reduce = useReducedMotion();
  const heading = useRef<HTMLHeadingElement>(null);
  // read after mount: the server cannot know it
  const [canGoBack, setCanGoBack] = useState(false);
  useEffect(() => {
    setCanGoBack(window.history.length > 1);
    heading.current?.focus({ preventScroll: true }); // screen readers announce the page
  }, []);
  // A not-found file takes no `metadata` export (only global-not-found does), and a
  // React <title> would add a second one beside the layout's: set the existing one.
  // On a full load Next streams the layout's metadata in after this runs, so keep it
  // set while the page is open (AppBadge watches the same way; its « (3) » prefix is kept).
  useEffect(() => {
    const apply = () => {
      if (document.title.replace(/^\(\d+\+?\) /, "") !== documentTitle) document.title = documentTitle;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }, [documentTitle]);

  const rise = (delay: number) =>
    reduce ? { initial: false as const } : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.6, delay, ease: EASE_OUT } };

  return (
    <section aria-labelledby="not-found-title" className="relative isolate flex w-full flex-1 flex-col items-center justify-center overflow-hidden px-1 py-4 text-center sm:px-8 sm:py-12">
      {/* ambient light */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div
          className="absolute left-1/2 top-[22%] h-[420px] w-[560px] max-w-[120vw] -translate-x-1/2 rounded-full"
          style={{ background: "radial-gradient(closest-side, color-mix(in srgb, var(--text-primary) 7%, transparent), transparent)", filter: "blur(30px)" }}
        />
      </div>

      <div className="flex w-full max-w-xl flex-col items-center">
        <Illustration />

        <motion.p {...rise(0.15)} className="mt-2 text-[11.5px] font-medium uppercase tracking-[0.22em] text-fg-subtle">
          Erreur 404
        </motion.p>
        <motion.h1
          ref={heading}
          id="not-found-title"
          tabIndex={-1}
          {...rise(0.22)}
          className="mt-3 bg-gradient-to-b from-fg to-fg-muted bg-clip-text text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] text-balance text-transparent outline-none sm:text-[42px]"
        >
          {title}
        </motion.h1>
        <motion.p {...rise(0.3)} className="mt-4 max-w-md text-[15px] leading-relaxed text-fg-muted sm:text-base">
          {description}
        </motion.p>

        <motion.div {...rise(0.38)} className="mt-8 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center">
          <ButtonLink href={homeHref} size="lg" leftIcon={<House className="size-4" aria-hidden />} className="justify-center">
            {homeLabel}
          </ButtonLink>
          {canGoBack && (
            <Button variant="outline" size="lg" onClick={() => window.history.back()} leftIcon={<ArrowLeft className="size-4" aria-hidden />} className="justify-center">
              Page précédente
            </Button>
          )}
        </motion.div>
      </div>
    </section>
  );
}
