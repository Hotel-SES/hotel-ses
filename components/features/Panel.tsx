import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Card surface used for every section of every portal. */
export function Panel({
  title,
  description,
  actions,
  icon,
  className,
  actionsClassName,
  bodyClassName,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  className?: string;
  /** e.g. `w-full sm:w-auto`: a toolbar that spans the header on a phone */
  actionsClassName?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  const hasHeader = title || description || actions;
  return (
    <section className={cn("min-w-0 rounded-xl border border-border bg-surface shadow-card", className)}>
      {hasHeader && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 border-b border-border px-card py-3.5">
          <div className="flex min-w-0 items-start gap-2.5">
            {icon && <span className="mt-0.5 grid size-5 shrink-0 place-items-center text-fg-muted [&>svg]:size-[18px]">{icon}</span>}
            <div className="min-w-0">
              {title && <h2 className="text-[15px] font-semibold leading-6 tracking-tight">{title}</h2>}
              {description && <p className="mt-0.5 text-sm text-fg-muted">{description}</p>}
            </div>
          </div>
          {/* never wider than the header: on a phone the buttons wrap instead of spilling out */}
          {actions && <div className={cn("flex max-w-full flex-wrap items-center gap-2", actionsClassName)}>{actions}</div>}
        </header>
      )}
      <div className={cn("p-card", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Vertical rhythm for a portal view: same gaps everywhere. */
export function PageStack({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("flex flex-col gap-section", className)}>{children}</div>;
}

export function EmptyState({ icon, title, description }: { icon?: ReactNode; title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      {icon && <span className="grid size-10 place-items-center rounded-full bg-surface-hover text-fg-muted [&>svg]:size-5">{icon}</span>}
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="max-w-sm text-sm text-fg-muted">{description}</p>}
    </div>
  );
}
