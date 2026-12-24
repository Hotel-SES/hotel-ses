"use client";

import { useMemo, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { splitLinks } from "@/lib/links";
import { splitMentions } from "@/lib/mentions";
import { cn } from "@/lib/utils";

const NOBODY: readonly string[] = [];

/** Plain text with its web addresses as links: other sites open in a new tab, this app's pages in place. `mentions`: the names tagged in it, set off. */
export function LinkedText({ text, className, mentions = NOBODY }: { text: string; className?: string; mentions?: readonly string[] }) {
  const router = useRouter();
  const parts = useMemo(() => splitLinks(text).flatMap((p): { text: string; href?: string; name?: string }[] => (p.href || !mentions.length ? [p] : splitMentions(p.text, mentions))), [text, mentions]);

  const open = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
    e.stopPropagation();
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const url = new URL(href);
    if (url.origin !== window.location.origin) return;
    e.preventDefault();
    router.push(url.pathname + url.search + url.hash);
  };

  return parts.map((p, i) =>
    p.href ? (
      <a
        key={i}
        href={p.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => open(e, p.href!)}
        className={cn("text-[var(--link,var(--brand))] underline decoration-current/40 underline-offset-2 [overflow-wrap:anywhere] [@media(hover:hover)]:hover:decoration-current", className)}
      >
        {p.text}
      </a>
    ) : p.name ? (
      <span key={i} className="font-semibold text-[var(--link,var(--brand))]">
        {p.text}
      </span>
    ) : (
      p.text
    )
  );
}
