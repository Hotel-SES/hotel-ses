"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BedDouble, ClipboardList, ClipboardPlus, CornerDownLeft, History, Loader2, Map as MapIcon, Search, Settings, UserRound } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { MD_UP, useMediaQuery } from "@/hooks/useMediaQuery";
import { searchApp } from "@/app/search-actions";
import { matchesWords, type SearchHits } from "@/lib/search";
import { TOUR_EVENT } from "@/lib/tour";
import { CLEANING_LABEL, isOutOfService } from "@/lib/rooms";
import { ALL_KINDS } from "@/lib/request-kinds";
import { TICKET_STATUS } from "@/lib/tickets";
import { cn } from "@/lib/utils";
import { useProblems, useServices } from "./HotelLists";
import type { NavTabItem } from "./nav";
import { useRights } from "./RightsProvider";
import { OPEN_DISPATCH_EVENT } from "./QuickDispatch";
import { can } from "@/lib/permissions";

/** Not pages: what « Actions » runs (go() below). */
const NEW_REQUEST_HREF = "#new-request";
const RECENT_KEY = "ses-search-recent";
const RECENT_MAX = 5;
type Recent = { id: string; kind: "room" | "request" | "person"; title: string; detail?: string; href: string };
const RECENT_ICON: Record<Recent["kind"], ReactNode> = {
  room: <BedDouble aria-hidden />,
  request: <ClipboardList aria-hidden />,
  person: <UserRound aria-hidden />,
};

function readRecent(): Recent[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? (list as Recent[]).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

/** Keeps a room, request or person just opened from the search, newest first (this device). */
function rememberRecent(hit: { id: string; title: string; detail?: string; href: string }) {
  const kind = hit.id.split(":")[0];
  if (kind !== "room" && kind !== "request" && kind !== "person") return;
  try {
    const next = [{ id: hit.id, kind, title: hit.title, detail: hit.detail, href: hit.href }, ...readRecent().filter((r) => r.id !== hit.id)].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // storage blocked: nothing kept
  }
}

/** One line of the results: what it is, where it goes. */
interface Hit {
  id: string;
  group: string;
  icon: ReactNode;
  title: string;
  detail?: string;
  href: string;
}

const EMPTY: SearchHits = { rooms: [], requests: [], people: [] };
const TOUR_HREF = "#tour";
/** Wait this long after the last key before asking the server. */
const DEBOUNCE_MS = 180;

/** Whether the keyboard is in a field: « / » types there, it does not open the search. */
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/**
 * The search of the top bar: pages, rooms, requests and people, each only for those
 * who may open them (app/search-actions.ts). Opens with the button, ⌘K / Ctrl+K, or
 * « / ». The arrows move through the results, Entrée opens one (the WAI-ARIA combobox
 * pattern: the focus stays in the field, the active option is announced).
 */
export function CommandSearch({ pages, tour }: { pages: NavTabItem[]; tour: boolean }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e.target)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-tour="search"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K /"
        className="focus-ring flex size-10 items-center justify-center gap-2 rounded-xl text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg lg:w-56 lg:justify-start lg:border lg:border-border lg:bg-surface lg:px-3"
      >
        <Search className="size-5 shrink-0 lg:size-4" aria-hidden />
        <span className="sr-only lg:not-sr-only lg:flex-1 lg:text-left lg:text-sm">Rechercher</span>
        <kbd className="hidden rounded border border-border px-2 font-mono text-xs text-fg-muted lg:inline">Ctrl K</kbd>
      </button>
      <Sheet open={open} onOpenChange={setOpen}>{open && <SearchPanel pages={pages} tour={tour} close={() => setOpen(false)} />}</Sheet>
    </>
  );
}

function SearchPanel({ pages, tour, close }: { pages: NavTabItem[]; tour: boolean; close: () => void }) {
  const desktop = useMediaQuery(MD_UP);
  const router = useRouter();
  const problems = useProblems();
  const services = useServices();
  const uid = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; hits: SearchHits }>({ query: "", hits: EMPTY });
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const asked = useRef(0);

  // ask the server once typing pauses; an answer to an older query is dropped
  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const ticket = ++asked.current;
    const t = setTimeout(() => {
      setLoading(true);
      searchApp(q)
        .then((hits) => ticket === asked.current && setFound({ query: q, hits }))
        .catch((error) => console.error("Search failed:", error))
        .finally(() => ticket === asked.current && setLoading(false));
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  const canDispatch = can(useRights(), "requests.dispatch");
  // the panel mounts when the search opens, so a choice made a moment ago is there
  const [recent] = useState<Recent[]>(readRecent);

  const hits = useMemo<Hit[]>(() => {
    const q = query.trim();
    const allPages = [
      ...pages,
      { id: "/settings", label: "Paramètres", icon: <Settings aria-hidden /> } as NavTabItem,
      // not a page: starts the guided tour again (go() below), when the tour is on
      ...(tour ? [{ id: TOUR_HREF, label: "Visite guidée", icon: <MapIcon aria-hidden /> } as NavTabItem] : []),
    ];
    const pageHits: Hit[] = (q ? allPages.filter((p) => matchesWords(p.label, q)) : allPages).map((p) => ({ id: `page:${p.id}`, group: "Pages", icon: p.icon, title: p.label, href: p.id }));
    if (!q)
      return [
        ...recent.map((r) => ({ id: r.id, group: "Récents", icon: RECENT_ICON[r.kind] ?? <History aria-hidden />, title: r.title, detail: r.detail, href: r.href })),
        ...(canDispatch ? [{ id: "action:new-request", group: "Actions", icon: <ClipboardPlus aria-hidden />, title: "Créer une demande", href: NEW_REQUEST_HREF }] : []),
        ...pageHits,
      ];
    // results of the query on screen only: while the next answer comes, the earlier one stays if it still applies
    const server = found.query && q.startsWith(found.query) ? found.hits : EMPTY;
    return [
      ...pageHits,
      ...server.rooms.map((r) => ({
        id: `room:${r.id}`,
        group: "Chambres",
        icon: <BedDouble aria-hidden />,
        title: `Chambre ${r.room_number}`,
        detail: `${r.is_occupied ? "Occupée" : "Libre"} · ${isOutOfService(r) ? "Hors service" : CLEANING_LABEL[r.cleaning_status]}`,
        href: `/rooms/${encodeURIComponent(r.room_number)}`,
      })),
      ...server.requests.map((t) => ({
        id: `request:${t.id}`,
        group: ALL_KINDS,
        icon: <ClipboardList aria-hidden />,
        title: `Chambre ${t.room_number} · ${problems.label(t)}`,
        detail: `${TICKET_STATUS[t.status].label} · ${services.name(t.department)}${t.description ? ` · ${t.description}` : ""}`,
        href: `/requests/${t.id}`,
      })),
      ...server.people.map((p) => ({
        id: `person:${p.id}`,
        group: p.directory === "staff" ? "Personnel" : "Comptes",
        icon: <UserRound aria-hidden />,
        title: p.full_name,
        detail: `${p.role} · ${services.name(p.department)}`,
        href: p.directory === "staff" ? `/staff?q=${encodeURIComponent(p.full_name)}` : `/admin/accounts?q=${encodeURIComponent(p.username ?? p.full_name)}`,
      })),
    ];
  }, [query, found, pages, tour, problems, services, recent, canDispatch]);

  const current = Math.min(active, Math.max(hits.length - 1, 0));
  const optionId = (i: number) => `${uid}-option-${i}`;

  // keep the active option in view as the arrows move
  useEffect(() => {
    list.current?.querySelector(`[id="${optionId(current)}"]`)?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  const go = useCallback(
    (hit: Hit | undefined) => {
      if (!hit) return;
      close();
      rememberRecent(hit);
      if (hit.href === TOUR_HREF) window.dispatchEvent(new Event(TOUR_EVENT));
      else if (hit.href === NEW_REQUEST_HREF) window.dispatchEvent(new Event(OPEN_DISPATCH_EVENT));
      else router.push(hit.href);
    },
    [close, router]
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!hits.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + hits.length) % hits.length);
    } else if (e.key === "Home" && hits.length) {
      setActive(0);
    } else if (e.key === "End" && hits.length) {
      setActive(hits.length - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(hits[current]);
    }
  };

  const q = query.trim();
  const waiting = Boolean(q) && (loading || found.query !== q);
  let lastGroup = "";

  return (
    <SheetContent
      side={desktop ? "center" : "top"}
      showClose={false}
      initialFocus={input}
      className={cn("flex flex-col overflow-hidden border-border bg-surface text-fg", desktop ? "mb-auto mt-[12dvh] max-w-xl" : "max-w-none pt-[var(--safe-top)]")}
    >
      <SheetTitle className="sr-only">Rechercher</SheetTitle>
      <div className="flex items-center gap-3 border-b border-border px-4">
        {waiting ? <Loader2 className="size-4 shrink-0 animate-spin text-fg-muted" aria-hidden /> : <Search className="size-4 shrink-0 text-fg-muted" aria-hidden />}
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded
          aria-controls={`${uid}-list`}
          aria-autocomplete="list"
          aria-activedescendant={hits.length ? optionId(current) : undefined}
          aria-label="Rechercher une page, une chambre, un problème ou une personne"
          placeholder="Page, chambre, problème, personne…"
          value={query}
          maxLength={60}
          enterKeyHint="go"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-fg-muted [&::-webkit-search-cancel-button]:hidden"
        />
        <button type="button" onClick={close} className="focus-ring rounded-md px-2 py-1 text-sm text-fg-muted hover:bg-surface-hover hover:text-fg">
          {desktop ? <kbd className="font-mono text-xs">Échap</kbd> : "Fermer"}
        </button>
      </div>

      <div ref={list} id={`${uid}-list`} role="listbox" aria-label="Résultats" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        {hits.map((hit, i) => {
          const header = hit.group !== lastGroup ? hit.group : null;
          lastGroup = hit.group;
          return (
            <div key={hit.id} role="presentation">
              {header && (
                <div role="presentation" className="px-3 pb-1 pt-2 text-xs font-medium text-fg-muted">
                  {header}
                </div>
              )}
              <div
                id={optionId(i)}
                role="option"
                aria-selected={i === current}
                onPointerMove={() => i !== current && setActive(i)}
                onClick={() => go(hit)}
                className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm [&_svg]:size-4 [&_svg]:shrink-0", i === current ? "bg-surface-hover text-fg" : "text-fg-muted")}
              >
                <span className="text-fg-muted">{hit.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-fg">{hit.title}</span>
                  {hit.detail && <span className="block truncate text-xs text-fg-muted">{hit.detail}</span>}
                </span>
                {i === current && desktop && <CornerDownLeft className="text-fg-muted" aria-hidden />}
              </div>
            </div>
          );
        })}
        {q && !waiting && hits.length === 0 && <p className="px-3 py-8 text-center text-sm text-fg-muted">Rien ne correspond à « {q} ».</p>}
      </div>

      {desktop && (
        <div className="flex gap-4 border-t border-border px-4 py-2 text-xs text-fg-muted" aria-hidden>
          <span><kbd className="font-mono">↑↓</kbd> choisir</span>
          <span><kbd className="font-mono">Entrée</kbd> ouvrir</span>
          <span><kbd className="font-mono">Ctrl K</kbd> ou <kbd className="font-mono">/</kbd> pour revenir ici</span>
        </div>
      )}
      <p className="sr-only" aria-live="polite">{q && !waiting ? `${hits.length} résultat${hits.length > 1 ? "s" : ""}` : ""}</p>
    </SheetContent>
  );
}
