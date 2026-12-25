"use client";

import { HotelTimeNote } from "@/components/app/HotelTimeNote";
import { useId, useState, type ReactNode } from "react";
import { Ellipsis, History, Search, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SpringSelect, type SpringSelectProps } from "@/components/ui/spring-select";
import { OTHER_PROBLEM, PROBLEM_LABEL_MAX, PROBLEM_LABEL_MIN, tidyLabel } from "@/lib/problems";
import { useProblems, useServices } from "@/components/app/HotelLists";
import { cn } from "@/lib/utils";
import { categoryIcon } from "@/lib/icons";
import { INPUT_ICON } from "@/lib/styles";
import { DAY_MS, toHotelDateTimeValue } from "@/lib/datetime";
import { firstServiceOf, KIND_ORDER, REQUEST_KINDS, requestKind, type RequestKind } from "@/lib/request-kinds";
import { TICKET_PRIORITY, TICKET_STATUS } from "@/lib/tickets";
import type { Reclamation } from "@/utils/roomsData";
import { DateTimeField } from "./DateTimeField";

/* ───────────── field primitives (same look in every form) ───────────── */

const control =
  "focus-ring w-full rounded-lg border border-border-strong bg-surface px-3 text-base text-fg placeholder:text-fg-muted disabled:cursor-not-allowed disabled:opacity-60 md:text-sm";

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-fg-secondary">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-fg-muted">{hint}</p>}
    </div>
  );
}

export function TextInput(props: React.ComponentProps<"input">) {
  return <input {...props} className={cn(control, "h-11", props.className)} />;
}

/**
 * A search box: the magnifier inside, its label for screen readers. The one search
 * field of the app (toolbars, the messenger, pickers); `className` sizes the box,
 * `inputClassName` the field (its height).
 */
export function SearchField({
  label,
  value,
  onChange,
  className,
  inputClassName,
  ...input
}: { label: string; value: string; onChange: (value: string) => void; className?: string; inputClassName?: string } & Omit<React.ComponentProps<"input">, "value" | "onChange" | "className" | "type">) {
  return (
    <label className={cn("relative block", className)}>
      <span className="sr-only">{label}</span>
      <Search className={INPUT_ICON} aria-hidden />
      <input type="search" {...input} value={value} onChange={(e) => onChange(e.target.value)} className={cn(control, "h-11 pl-9", inputClassName)} />
    </label>
  );
}

export function TextArea(props: React.ComponentProps<"textarea">) {
  return <textarea rows={3} {...props} className={cn(control, "min-h-24 py-2.5", props.className)} />;
}

/** Form select: easyui SpringSelect (themed list, portal, full keyboard support). */
export function Select<V extends string>(props: SpringSelectProps<V> & { value: V; onChange: (value: V) => void }) {
  return <SpringSelect {...props} />;
}

/** Segmented single choice (priority, status, theme). */
export function Segmented<V extends string>({
  value,
  onChange,
  options,
  label,
  hideLabel = false,
}: {
  value: V;
  onChange: (v: V) => void;
  options: readonly { value: V; label: string; tone?: "danger" | "warning"; icon?: ReactNode }[];
  label: string;
  /** Keep the label for screen readers only (when a surrounding row already shows it). */
  hideLabel?: boolean;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className={hideLabel ? "sr-only" : "mb-1.5 text-sm font-medium text-fg-secondary"}>{label}</legend>
      <div className="flex gap-1 rounded-lg border border-border bg-surface-raised p-1">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.value)}
              className={cn(
                "focus-ring inline-flex min-h-10 min-w-0 flex-auto items-center justify-center gap-1.5 rounded-md px-1 text-sm font-medium transition-colors [&>svg]:size-4 [&>svg]:shrink-0",
                active
                  ? o.tone === "danger"
                    ? "bg-danger-subtle text-danger shadow-card"
                    : o.tone === "warning"
                      ? "bg-warning-subtle text-warning shadow-card"
                      : "bg-surface text-fg shadow-card"
                  : "text-fg-muted hover:text-fg"
              )}
            >
              {o.icon}
              <span className="truncate">{o.label}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/* ───────────── ticket forms ───────────── */

export type Priority = Reclamation["priority"];
/** The problem a form names: a code of the list, or « Autre » with its words. */
export interface ProblemChoice {
  department: string;
  category: string;
  /** The words with « Autre »; null for a problem of the list. */
  otherProblem: string | null;
}

export interface NewTicketInput extends ProblemChoice {
  description: string;
  priority: Priority;
  room?: string;
}

// Labels and tones from lib/tickets; least urgent first, so the default is the first choice.
export const PRIORITIES = (["STANDARD", "HIGH", "EMERGENCY"] as const).map((value) => {
  const { label, tone } = TICKET_PRIORITY[value];
  return { value, label, tone: tone === "danger" || tone === "warning" ? tone : undefined };
});

/* ───────────── shared ticket-form parts ───────────── */

/**
 * Type + service + problem state: changing the type moves to its first service, changing
 * the service resets the problem to its first choice. The services offered are those that receive requests (« Configuration »); without
 * `defaultDepartment` the form starts on the first of them. `initial` keeps an existing
 * request's problem (and its « Autre » words) when editing it. `blank`: no problem is chosen until someone does.
 */
export function useTicketSubject(defaultDepartment?: string, initial?: { category: string; otherProblem?: string | null }, { blank = false }: { blank?: boolean } = {}) {
  const problems = useProblems();
  const services = useServices();
  const [department, setDepartment] = useState(() => defaultDepartment || services.first());
  const [category, setCategory] = useState(() => initial?.category ?? (blank ? "" : problems.first(department)));
  const [otherProblem, setOtherProblem] = useState(initial?.otherProblem ?? "");
  const changeDepartment = (dept: string) => {
    setDepartment(dept);
    setCategory(blank ? "" : problems.first(dept));
  };
  // an edited request keeps its service, even one that no longer receives requests
  const offered = services.options(defaultDepartment);
  const kind = requestKind(department);
  const changeKind = (next: RequestKind) => {
    const first = next === kind ? undefined : firstServiceOf(next, offered);
    if (first) changeDepartment(first);
  };
  const isOther = category === OTHER_PROBLEM;
  /** What the form sends. */
  const choice = (): ProblemChoice => ({ department, category, otherProblem: isOther ? tidyLabel(otherProblem) : null });
  /** Clears the « Autre » words after a send. */
  const reset = () => setOtherProblem("");
  return {
    department,
    category,
    setCategory,
    changeDepartment,
    otherProblem,
    setOtherProblem,
    isOther,
    choice,
    reset,
    options: problems.options(department, initial?.category),
    kind,
    changeKind,
    kinds: KIND_ORDER.filter((k) => firstServiceOf(k, offered)).map((k) => ({ value: k, label: REQUEST_KINDS[k].label })),
    /** The services of this type: a choice only for a réclamation. */
    services: offered.filter((s) => requestKind(s.value) === kind),
  };
}

export function DepartmentIssueFields({ id, subject }: { id: string; subject: ReturnType<typeof useTicketSubject> }) {
  const pickService = subject.services.length > 1;
  return (
    <>
      {subject.kinds.length > 1 && <Segmented label="Type" value={subject.kind} onChange={subject.changeKind} options={subject.kinds} />}
      <div className={cn("grid grid-cols-1 gap-4", pickService && "sm:grid-cols-2")}>
        {pickService && (
          <Field label="Service concerné" htmlFor={`${id}-dept`}>
            <Select id={`${id}-dept`} value={subject.department} options={subject.services} onChange={subject.changeDepartment} />
          </Field>
        )}
        <Field label="Problème" htmlFor={`${id}-cat`}>
          <Select id={`${id}-cat`} value={subject.category} options={subject.options} onChange={subject.setCategory} />
        </Field>
      </div>
      <OtherProblemField id={id} subject={subject} />
    </>
  );
}

type TicketSubject = ReturnType<typeof useTicketSubject>;

function OtherProblemField({ id, subject }: { id: string; subject: TicketSubject }) {
  if (!subject.isOther) return null;
  return (
    <Field label="Précisez le problème" htmlFor={`${id}-other`} hint="Un nom court : il apparaît dans les listes, la chambre et les analyses.">
      <TextInput
        id={`${id}-other`}
        required
        minLength={PROBLEM_LABEL_MIN}
        maxLength={PROBLEM_LABEL_MAX}
        placeholder="ex. Odeur d’humidité"
        value={subject.otherProblem}
        onChange={(e) => subject.setOtherProblem(e.target.value)}
      />
    </Field>
  );
}

/** Problems shown before « Voir tout »: with it, three rows of two on a phone. */
const TILES = 5;
const TILE = "focus-ring flex min-h-20 min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-center text-sm font-medium leading-tight transition-colors [&>svg]:size-5";

/** The problem, in one tap: the first of the service's list (« Configuration » sets the order), then all of them. */
export function ProblemTiles({ id, subject, missing }: { id: string; subject: TicketSubject; missing: boolean }) {
  const [all, setAll] = useState(false);
  const { options, category } = subject;
  const folded = !all && options.length > TILES + 1;
  return (
    <>
      <fieldset className="min-w-0" aria-describedby={missing ? `${id}-missing` : undefined}>
        <legend className="mb-1.5 text-sm font-medium text-fg-secondary">Problème</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(folded ? options.slice(0, TILES) : options).map((o) => {
            const Icon = categoryIcon(o.value);
            const active = o.value === category;
            return (
              <button key={o.value} type="button" aria-pressed={active} onClick={() => subject.setCategory(o.value)} className={cn(TILE, active ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface-raised text-fg hover:bg-surface-hover")}>
                <Icon aria-hidden />
                <span className="line-clamp-2">{o.label}</span>
              </button>
            );
          })}
          {folded && (
            <button type="button" onClick={() => setAll(true)} className={cn(TILE, "border-border bg-surface-raised text-fg-secondary hover:bg-surface-hover")}>
              <Ellipsis aria-hidden />
              Voir tout
            </button>
          )}
        </div>
        {missing && !category && (
          <p id={`${id}-missing`} role="alert" className="mt-2 text-sm text-danger">
            Choisissez le problème.
          </p>
        )}
      </fieldset>
      <OtherProblemField id={id} subject={subject} />
    </>
  );
}

/** Priority and details, folded until needed (open when one is already set). */
export function MoreFields({
  id,
  priority,
  setPriority,
  description,
  setDescription,
  placeholder,
}: {
  id: string;
  priority: Priority;
  setPriority: (priority: Priority) => void;
  description: string;
  setDescription: (description: string) => void;
  placeholder: string;
}) {
  const [open, setOpen] = useState(priority !== "STANDARD" || description !== "");
  if (!open)
    return (
      <Button type="button" variant="ghost" size="touch" onClick={() => setOpen(true)} className="self-start">
        + Détails, urgent
      </Button>
    );
  return (
    <>
      <Segmented label="Priorité" value={priority} onChange={setPriority} options={PRIORITIES} />
      <Field label="Détails" htmlFor={`${id}-desc`}>
        <TextArea id={`${id}-desc`} placeholder={placeholder} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
    </>
  );
}

export function RoomNumberField({ id, value, onChange, optional = false }: { id: string; value: string; onChange: (value: string) => void; optional?: boolean }) {
  return (
    <Field label="Numéro de chambre" htmlFor={`${id}-room`} hint={optional ? "Facultatif" : undefined}>
      <TextInput id={`${id}-room`} inputMode="numeric" autoComplete="off" className="h-14 text-center text-2xl font-semibold tabular-nums placeholder:font-normal md:text-2xl" required={!optional} placeholder="ex. 1031" value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/** Form submit that sends, then clears the free-text fields when the send succeeded. */
export function submitThenReset(send: () => Promise<boolean> | boolean, reset: () => void) {
  return async (e: React.FormEvent) => {
    e.preventDefault();
    if (await send()) reset();
  };
}

/* ───────────── new ticket ───────────── */

/** New ticket form. Owns its state, so typing never re-renders the portal. */
export function NewTicketForm({
  onSubmit,
  pending,
  withRoom = false,
  kind,
}: {
  onSubmit: (input: NewTicketInput) => Promise<boolean> | boolean;
  pending?: boolean;
  /** Show a room number field (when not opened from a room). */
  withRoom?: boolean;
  /** Its type, already chosen; without it the form asks. */
  kind?: RequestKind;
}) {
  const id = useId();
  const services = useServices();
  const subject = useTicketSubject(kind && firstServiceOf(kind, services.options()), undefined, { blank: true });
  const [missing, setMissing] = useState(false);
  const [room, setRoom] = useState("");
  const [priority, setPriority] = useState<Priority>("STANDARD");
  const [description, setDescription] = useState("");

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={submitThenReset(
        () => {
          setMissing(!subject.category);
          return subject.category !== "" && onSubmit({ ...subject.choice(), description: description.trim(), priority, room: room.trim() || undefined });
        },
        () => {
          setDescription("");
          setRoom("");
          subject.reset();
        }
      )}
    >
      {withRoom && <RoomNumberField id={id} value={room} onChange={setRoom} />}
      {!kind && subject.kinds.length > 1 && <Segmented label="Type" value={subject.kind} onChange={subject.changeKind} options={subject.kinds} />}
      {subject.services.length > 1 && (
        <Field label="Service concerné" htmlFor={`${id}-dept`}>
          <Select id={`${id}-dept`} value={subject.department} options={subject.services} onChange={subject.changeDepartment} />
        </Field>
      )}
      <ProblemTiles key={subject.department} id={id} subject={subject} missing={missing} />
      <MoreFields id={id} priority={priority} setPriority={setPriority} description={description} setDescription={setDescription} placeholder="Qu’a signalé le client ?" />
      <Button type="submit" variant="primary" size="lg" isLoading={pending} loadingText="Envoi" leftIcon={<Send className="size-4" aria-hidden />} className="w-full justify-center">
        Envoyer
      </Button>
    </form>
  );
}

export type PastStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED";
export interface PastIncidentInput extends ProblemChoice {
  description: string;
  createdAt: string;
  status: PastStatus;
  room?: string;
}

// Labels from lib/tickets. Tones differ from the badges on purpose: "Resolved" is the neutral default here.
const PAST_STATUSES = [
  { value: "RESOLVED", label: TICKET_STATUS.RESOLVED.label },
  { value: "IN_PROGRESS", label: TICKET_STATUS.IN_PROGRESS.label, tone: "warning" },
  { value: "OPEN", label: TICKET_STATUS.OPEN.label, tone: "danger" },
] as const;

/** Three days ago in hotel time ("YYYY-MM-DDTHH:mm"), rounded down to 5 minutes to match the minute list. */
function defaultPastIncidentDate(): string {
  const fiveMinutes = 5 * 60_000;
  return toHotelDateTimeValue(Math.floor((Date.now() - 3 * DAY_MS) / fiveMinutes) * fiveMinutes);
}

/** Backfill a past incident with its real date. */
export function PastIncidentForm({
  onSubmit,
  pending,
  withRoom = false,
}: {
  onSubmit: (input: PastIncidentInput) => Promise<boolean> | boolean;
  pending?: boolean;
  withRoom?: boolean;
}) {
  const id = useId();
  const subject = useTicketSubject();
  const [room, setRoom] = useState("");
  const [createdAt, setCreatedAt] = useState(() => defaultPastIncidentDate());
  const [status, setStatus] = useState<PastStatus>("RESOLVED");
  const [description, setDescription] = useState("");

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={submitThenReset(
        () => onSubmit({ ...subject.choice(), description: description.trim(), createdAt, status, room: room.trim() || undefined }),
        () => {
          setDescription("");
          setRoom("");
          subject.reset();
        }
      )}
    >
      <div className={cn("grid grid-cols-1 gap-4", withRoom && "sm:grid-cols-2")}>
        {withRoom && <RoomNumberField id={id} value={room} onChange={setRoom} />}
        <DateTimeField id={`${id}-date`} label="Date et heure" value={createdAt} onChange={setCreatedAt} maxDate={new Date()} required />
      </div>
      <HotelTimeNote className="-mt-2" />
      <DepartmentIssueFields id={id} subject={subject} />
      <Segmented label="Statut" value={status} onChange={setStatus} options={PAST_STATUSES} />
      <Field label="Détails" htmlFor={`${id}-desc`}>
        <TextArea id={`${id}-desc`} required placeholder={"Que s’est-il passé ?"} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Button type="submit" variant="secondary" size="lg" isLoading={pending} loadingText="Enregistrement" leftIcon={<History className="size-4" aria-hidden />} className="w-full justify-center">
        Saisir un incident passé
      </Button>
    </form>
  );
}
