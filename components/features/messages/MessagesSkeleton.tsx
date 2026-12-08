import { Bone } from "@/components/app/PortalSkeleton";
import { cn } from "@/lib/utils";

/**
 * The messenger's shape while it loads (/messages, /messages/<id>): the rail, the
 * list and a conversation, at the same sizes as MessagesView, so nothing jumps when
 * it arrives. `thread` draws the open conversation (on a phone, in place of the list).
 */
export function MessagesSkeleton({ thread }: { thread: boolean }) {
  return (
    <div className="grid h-full min-h-0 grid-cols-1 overflow-hidden bg-surface pb-[var(--safe-bottom)] pt-[var(--safe-top)] md:grid-cols-[4rem_minmax(20rem,28rem)_minmax(0,1fr)]" aria-busy="true" aria-live="polite">
      <span className="sr-only">Chargement des discussions…</span>
      <div className="hidden flex-col items-center gap-3 border-r border-border bg-surface-raised py-3 md:flex" aria-hidden>
        {/* the back arrow, Discussions, Réunions */}
        {Array.from({ length: 3 }, (_, i) => (
          <Bone key={i} className="size-10 rounded-full" />
        ))}
      </div>

      <div className={cn("min-h-0 flex-col border-border md:flex md:border-r", thread ? "hidden" : "flex")} aria-hidden>
        <div className="flex h-16 items-center gap-3 px-4">
          <Bone className="h-6 w-36" />
          <span className="flex-1" />
          <Bone className="size-10" />
        </div>
        <div className="px-3 pb-2">
          <Bone className="h-10 w-full" />
        </div>
        <div className="flex gap-2 px-3 pb-3">
          {/* Toutes, Non lues, Groupes */}
          {[16, 20, 20].map((w, i) => (
            <Bone key={i} className="h-8 rounded-full" style={{ width: `${w * 4}px` }} />
          ))}
        </div>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex h-[4.5rem] items-center gap-3 px-5">
            <Bone className="size-12 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Bone className="h-3.5 w-2/5" />
              <Bone className="h-3 w-3/4" />
            </div>
          </div>
        ))}
      </div>

      <div className={cn("min-h-0 flex-col md:flex", thread ? "flex" : "hidden")} aria-hidden>
        {thread ? (
          <ThreadSkeleton />
        ) : (
          <div className="grid flex-1 place-items-center bg-surface-raised">
            <Bone className="size-20 rounded-full" />
          </div>
        )}
      </div>
    </div>
  );
}

/** A conversation while it loads, inside the messenger (switching keeps the list). */
export function ThreadSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col" aria-busy="true" aria-live="polite">
      <span className="sr-only">Chargement de la discussion…</span>
      <div className="flex h-16 shrink-0 items-center gap-3 bg-surface-raised px-4" aria-hidden>
        <Bone className="size-10 shrink-0 rounded-full" />
        <div className="flex flex-col gap-1.5">
          <Bone className="h-3.5 w-32" />
          <Bone className="h-3 w-24" />
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-end gap-3 bg-bg px-4 py-4 md:px-[5%]" aria-hidden>
        {[
          ["start", "w-2/3", "h-14"],
          ["end", "w-1/2", "h-10"],
          ["start", "w-1/2", "h-10"],
          ["end", "w-3/5", "h-16"],
          ["start", "w-2/5", "h-10"],
        ].map(([side, w, h], i) => (
          <Bone key={i} className={cn("rounded-2xl", w, h, side === "end" ? "self-end" : "self-start")} />
        ))}
      </div>
      <div className="border-t border-border bg-surface px-4 py-2" aria-hidden>
        <Bone className="h-12 w-full rounded-xl" />
      </div>
    </div>
  );
}
