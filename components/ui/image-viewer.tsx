"use client";

/**
 * A picture that opens full screen, morphing from where it sits: the technique of
 * easyui's MorphingDialog (easyui.site/components/morphing-dialog), one shared
 * `layoutId` between the thumbnail and the open view, moved with its springMorph
 * token. easyui has no image viewer, so this is that dialog with an image in it
 * instead of a card. Modal like the app's Sheet: focus goes in and comes back, Tab
 * stays inside, Escape and a tap on the backdrop close it, the page does not scroll
 * behind it.
 */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Download, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { motionTransitions } from "@/lib/motion-tokens";

export interface ImageViewerProps {
  src: string;
  /** Says what the picture is, for screen readers (the file name, the sender). */
  alt: string;
  /** Shown over the open picture, e.g. the sender and the time. */
  caption?: ReactNode;
  /** « Télécharger » in the open view. */
  onDownload?: () => void;
  /** The thumbnail's box: size and corners. */
  className?: string;
  /** The picture could not be drawn: show something else instead. */
  onError?: () => void;
}

export function ImageViewer({
  src,
  alt,
  caption,
  onDownload,
  className,
  onError,
}: ImageViewerProps) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const layoutId = useId();
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : motionTransitions.springMorph;
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        aria-haspopup="dialog"
        aria-label={`Agrandir l’image : ${alt}`}
        className={cn(
          "focus-ring relative block overflow-hidden bg-black/10",
          !loaded && "animate-pulse motion-reduce:animate-none",
          className,
        )}
      >
        {!open && (
          <motion.img
            layoutId={layoutId}
            transition={transition}
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={onError}
            className="size-full object-cover"
          />
        )}
      </button>

      <Viewer open={open} onClose={close} label={alt}>
        <motion.img
          layoutId={layoutId}
          transition={transition}
          src={src}
          alt={alt}
          className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
        />
        <div className="absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent px-3 pb-8 pt-[calc(0.75rem+var(--safe-top))] text-white">
          <div className="min-w-0 flex-1 text-sm">{caption}</div>
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="focus-ring flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-white/15"
            >
              <Download className="size-4" aria-hidden />
              Télécharger
            </button>
          )}
          <button
            type="button"
            onClick={close}
            aria-label="Fermer"
            className="focus-ring grid size-10 place-items-center rounded-lg hover:bg-white/15"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
      </Viewer>
    </>
  );
}

function Viewer({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      back?.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  const trapTab = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const nodes = panel.current?.querySelectorAll<HTMLElement>("button");
    if (!nodes?.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (
      e.shiftKey &&
      (document.activeElement === first ||
        document.activeElement === panel.current)
    ) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          tabIndex={-1}
          onKeyDown={trapTab}
          onClick={onClose}
          initial={{ backgroundColor: "rgba(0,0,0,0)" }}
          animate={{ backgroundColor: "rgba(0,0,0,0.9)" }}
          exit={{ backgroundColor: "rgba(0,0,0,0)" }}
          className="fixed inset-0 z-[90] flex items-center justify-center p-3 pb-[calc(0.75rem+var(--safe-bottom))] pt-[calc(4rem+var(--safe-top))] outline-none sm:p-8 sm:pt-20"
        >
          {/* a tap on the picture or the bar does not close it; on the dark around it does */}
          <div className="contents" onClick={(e) => e.stopPropagation()}>
            {children}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
