"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition, type FormEvent, type PointerEvent, type ReactNode } from "react";
import { CircleCheck, Eraser, Minus, Plus, UserPlus } from "lucide-react";
import { HotelLogo } from "@/components/app/HotelLogo";
import { Button } from "@/components/ui/button";
import { ADDRESS_MAX, CHECKIN_LANGUAGES, CHILDREN_MAX, DOCUMENT_TYPES, EMPTY_GUEST, GROUP_MAX, LONGEST_STAY_DAYS, NAME_MAX, SIGNATURE_HEIGHT, SIGNATURE_WIDTH, addDays, checkParty, countryOptions, isSignature, latestAdultBirth, signaturePath, type CheckinLanguage, type GuestDraft, type GuestField, type GuestProblems, type Point } from "@/lib/checkin";
import { CHECKIN_TEXT } from "@/lib/checkin-text";
import type { HotelIdentity } from "@/lib/hotel";
import { cn } from "@/lib/utils";
import { submitGuestForm } from "./actions";

const CONTROL = "focus-ring h-12 w-full min-w-0 rounded-lg border bg-surface px-3 text-base text-fg disabled:opacity-60";
type ControlProps = { id: string; "aria-invalid": true | undefined; "aria-describedby": string | undefined; className: string; disabled: boolean };
const never = () => () => {};

export function GuestFormPage({ hotel, code, open, language: first, today }: { hotel: HotelIdentity; code: string; open: boolean; language: CheckinLanguage; today: string }) {
  const [language, setLanguage] = useState(first);
  const [short, setShort] = useState("");
  const [state, setState] = useState<"form" | "received" | "closed">(open ? "form" : "closed");
  const t = CHECKIN_TEXT[language];
  const dir = language === "ar" ? "rtl" : "ltr";
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  useEffect(() => {
    if (state === "received") heading.current?.focus();
  }, [state]);

  return (
    <main id="main" lang={language} dir={dir} className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 pb-12 pt-[calc(1.5rem+var(--safe-top))]">
      <header className="flex items-center gap-3">
        <HotelLogo hotel={hotel} className="size-12 rounded-xl text-xl" />
        <p className="min-w-0 flex-1 text-base font-semibold">{hotel.name}</p>
        <select aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value as CheckinLanguage)} className="focus-ring h-11 shrink-0 rounded-lg border border-border-strong bg-surface px-2 text-base">
          {CHECKIN_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {CHECKIN_TEXT[l].name}
            </option>
          ))}
        </select>
      </header>

      {state === "form" ? (
        <Form key={code} hotel={hotel} code={code} language={language} today={today} onClosed={() => setState("closed")} onReceived={(c) => {
            setShort(c);
            setState("received");
            window.scrollTo(0, 0);
          }} />
      ) : (
        <section className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface px-5 py-10 text-center shadow-card">
          {state === "received" && <CircleCheck className="size-12 text-success" aria-hidden />}
          <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">
            {state === "received" ? t.doneTitle : t.closedTitle}
          </h1>
          {state === "received" && (
            <p className="my-3 flex flex-col gap-1">
              <span className="text-sm text-fg-muted">{t.yourCode}</span>
              <span dir="ltr" className="font-mono text-5xl font-semibold tracking-[0.2em]">
                {short}
              </span>
            </p>
          )}
          <p className="text-fg-secondary">{state === "received" ? t.done : t.closed}</p>
          {state === "received" && (
            <Button variant="outline" size="lg" className="mt-4" onClick={() => setState("form")}>
              {t.another}
            </Button>
          )}
        </section>
      )}
    </main>
  );
}

type FormProps = { hotel: HotelIdentity; code: string; language: CheckinLanguage; today: string; onClosed: () => void; onReceived: (code: string) => void };

function Form({ hotel, code, language, today, onClosed, onReceived }: FormProps) {
  const t = CHECKIN_TEXT[language];
  const id = useId();
  const nextKey = useRef(1);
  const [people, setPeople] = useState<{ key: number; draft: GuestDraft; problems: GuestProblems }[]>([{ key: 0, draft: EMPTY_GUEST, problems: {} }]);
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const [consent, setConsent] = useState(false);
  const [missing, setMissing] = useState({ signature: false, consent: false });
  const [notice, setNotice] = useState<"check" | "busy" | "failed" | null>(null);
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const ready = useSyncExternalStore(never, () => true, () => false);
  const countries = useMemo(() => (ready ? countryOptions(language) : []), [ready, language]);
  const lead = people[0].draft;

  const set = (key: number, field: GuestField, value: string | number) =>
    setPeople((list) => list.map((p) => (p.key === key ? { ...p, draft: { ...p.draft, [field]: value }, problems: { ...p.problems, [field]: undefined } } : p)));
  const show = (found: GuestProblems[]) => {
    setPeople((list) => list.map((p, i) => ({ ...p, problems: found[i] ?? {} })));
    setNotice("check");
    requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const drafts = people.map((p) => p.draft);
    const signature = signaturePath(strokes);
    const signed = isSignature(signature);
    const checked = checkParty(drafts, today);
    setMissing({ signature: !signed, consent: !consent });
    if ("problems" in checked || !signed || !consent) return show("problems" in checked ? checked.problems : []);
    setNotice(null);
    start(async () => {
      const res = await submitGuestForm(code, language, drafts, signature, consent).catch(() => ({ state: "failed" as const }));
      if (res.state === "received") onReceived(res.code);
      else if (res.state === "closed") onClosed();
      else if (res.state === "problems") show(res.problems);
      else setNotice(res.state);
    });
  };

  const fieldOf = (person: (typeof people)[number]) => (name: GuestField, label: string, control: (props: ControlProps) => ReactNode, optional = false) => {
    const problem = person.problems[name];
    const field = `${id}-${person.key}-${name}`;
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor={field} className="text-sm font-medium text-fg-secondary">
          {label} {optional && <span className="font-normal text-fg-muted">({t.optional})</span>}
        </label>
        {control({
          id: field,
          "aria-invalid": problem ? true : undefined,
          "aria-describedby": problem ? `${field}-problem` : undefined,
          className: cn(CONTROL, problem ? "border-danger" : "border-border-strong"),
          disabled: pending,
        })}
        {problem && (
          <p id={`${field}-problem`} className="text-sm text-danger">
            {t[problem]}
          </p>
        )}
      </div>
    );
  };

  const identity = (person: (typeof people)[number], own: boolean) => {
    const field = fieldOf(person);
    const { draft, key } = person;
    return (
      <>
        {field("last_name", t.lastName, (p) => (
          <input {...p} dir="auto" autoComplete={own ? "family-name" : "off"} maxLength={NAME_MAX} value={draft.last_name} onChange={(e) => set(key, "last_name", e.target.value)} />
        ))}
        {field("first_name", t.firstName, (p) => (
          <input {...p} dir="auto" autoComplete={own ? "given-name" : "off"} maxLength={NAME_MAX} value={draft.first_name} onChange={(e) => set(key, "first_name", e.target.value)} />
        ))}
        {field("birth_date", t.birthDate, (p) => (
          <input {...p} type="date" autoComplete={own ? "bday" : "off"} min="1900-01-01" max={latestAdultBirth(today)} value={draft.birth_date} onChange={(e) => set(key, "birth_date", e.target.value)} />
        ))}
        {field("nationality", t.nationality, (p) => (
          <select {...p} value={draft.nationality} onChange={(e) => set(key, "nationality", e.target.value)}>
            <option value="">{t.choose}</option>
            {countries.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        ))}
        {field("document_type", t.documentType, (p) => (
          <select {...p} value={draft.document_type} onChange={(e) => set(key, "document_type", e.target.value)}>
            {DOCUMENT_TYPES.map((d) => (
              <option key={d} value={d}>
                {t.documents[d]}
              </option>
            ))}
          </select>
        ))}
        {field("document_number", t.documentNumber, (p) => (
          <input {...p} dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={30} value={draft.document_number} onChange={(e) => set(key, "document_number", e.target.value)} />
        ))}
      </>
    );
  };

  const leadField = fieldOf(people[0]);
  return (
    <form ref={form} onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.welcome}</h1>
        <p className="mt-1 text-fg-secondary">{t.intro}</p>
      </div>

      {identity(people[0], true)}
      {leadField("home_address", t.address, (p) => (
        <input {...p} dir="auto" autoComplete="street-address" maxLength={ADDRESS_MAX} value={lead.home_address} onChange={(e) => set(0, "home_address", e.target.value)} />
      ))}
      {leadField(
        "departure_date",
        t.departure,
        (p) => (
          <input {...p} type="date" autoComplete="off" min={today} max={addDays(today, LONGEST_STAY_DAYS)} value={lead.departure_date} onChange={(e) => set(0, "departure_date", e.target.value)} />
        ),
        true
      )}
      {leadField(
        "phone",
        t.phone,
        (p) => (
          <input {...p} type="tel" dir="ltr" autoComplete="tel" maxLength={30} value={lead.phone} onChange={(e) => set(0, "phone", e.target.value)} />
        ),
        true
      )}

      {people.slice(1).map((person, i) => (
        <fieldset key={person.key} className="flex min-w-0 flex-col gap-5 rounded-xl border border-border bg-surface p-4">
          <legend className="sr-only">{`${t.adultLabel} ${i + 2}`}</legend>
          <div className="flex items-center justify-between gap-3">
            <p className="font-semibold" aria-hidden>{`${t.adultLabel} ${i + 2}`}</p>
            <Button variant="ghost" size="touch" disabled={pending} aria-label={`${t.remove} : ${t.adultLabel} ${i + 2}`} onClick={() => setPeople((list) => list.filter((p) => p.key !== person.key))}>
              {t.remove}
            </Button>
          </div>
          {identity(person, false)}
        </fieldset>
      ))}
      {people.length < GROUP_MAX && (
        <div>
          <p className="mb-2 text-sm text-fg-muted">{t.companions}</p>
          <Button
            variant="outline"
            size="lg"
            className="w-full justify-center"
            disabled={pending}
            leftIcon={<UserPlus className="size-4" aria-hidden />}
            onClick={() => {
              const key = nextKey.current++;
              setPeople((list) => [...list, { key, draft: EMPTY_GUEST, problems: {} }]);
              requestAnimationFrame(() => document.getElementById(`${id}-${key}-last_name`)?.focus());
            }}
          >
            {t.addAdult}
          </Button>
        </div>
      )}

      <div role="group" aria-labelledby={`${id}-children`} className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p id={`${id}-children`} className="text-sm font-medium text-fg-secondary">
            {t.children}
          </p>
          <p className="text-sm text-fg-muted">{t.childrenHint}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="outline" size="lg" className="px-4" aria-label={t.fewer} disabled={pending || lead.child_count === 0} onClick={() => set(0, "child_count", lead.child_count - 1)}>
            <Minus className="size-4" aria-hidden />
          </Button>
          <span className="w-8 text-center text-lg font-semibold tabular-nums" aria-live="polite">
            {lead.child_count}
          </span>
          <Button variant="outline" size="lg" className="px-4" aria-label={t.more} disabled={pending || lead.child_count === CHILDREN_MAX} onClick={() => set(0, "child_count", lead.child_count + 1)}>
            <Plus className="size-4" aria-hidden />
          </Button>
        </div>
      </div>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">{t.privacyTitle}</h2>
        <p className="mt-1 text-sm text-fg-secondary">{t.privacy(hotel.name)}</p>
        <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3 text-sm font-medium">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0"
            checked={consent}
            disabled={pending}
            aria-invalid={missing.consent || undefined}
            aria-describedby={missing.consent ? `${id}-consent` : undefined}
            onChange={(e) => {
              setConsent(e.target.checked);
              setMissing((m) => ({ ...m, consent: false }));
            }}
          />
          {t.consent}
        </label>
        {missing.consent && (
          <p id={`${id}-consent`} className="mt-1 text-sm text-danger">
            {t.consentMissing}
          </p>
        )}
      </section>

      <div>
        <div className="flex min-h-10 items-center justify-between gap-3">
          <p id={`${id}-signature`} className="text-sm font-medium text-fg-secondary">
            {t.signature}
          </p>
          {strokes.length > 0 && (
            <Button variant="ghost" size="touch" disabled={pending} leftIcon={<Eraser className="size-4" aria-hidden />} onClick={() => setStrokes([])}>
              {t.clear}
            </Button>
          )}
        </div>
        <SignaturePad
          strokes={strokes}
          onChange={(update) => {
            setStrokes(update);
            setMissing((m) => (m.signature ? { ...m, signature: false } : m));
          }}
          disabled={pending}
          invalid={missing.signature}
          labelledBy={`${id}-signature`}
          describedBy={`${id}-sign-here`}
        />
        <p id={`${id}-sign-here`} className={cn("mt-1.5 text-sm", missing.signature ? "text-danger" : "text-fg-muted")}>
          {t.signHere}
        </p>
      </div>

      <p role="alert" className={cn("text-sm text-danger", !notice && "sr-only")}>
        {notice && t[notice]}
      </p>
      <Button type="submit" size="lg" className="w-full justify-center" isLoading={pending} loadingText={t.sending}>
        {t.submit}
      </Button>
    </form>
  );
}

function SignaturePad({ strokes, onChange, disabled, invalid, labelledBy, describedBy }: { strokes: Point[][]; onChange: (update: (strokes: Point[][]) => Point[][]) => void; disabled: boolean; invalid: boolean; labelledBy: string; describedBy: string }) {
  const drawing = useRef(false);
  const at = (e: PointerEvent<SVGSVGElement>): Point => {
    const box = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - box.left) / box.width) * SIGNATURE_WIDTH, ((e.clientY - box.top) / box.height) * SIGNATURE_HEIGHT];
  };
  const stop = () => {
    drawing.current = false;
  };
  return (
    <svg
      role="img"
      tabIndex={-1}
      viewBox={`0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={cn("block w-full touch-none rounded-lg border bg-surface text-fg outline-none", invalid ? "border-danger" : "border-border-strong")}
      onPointerDown={(e) => {
        if (disabled || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = true;
        const point = at(e);
        onChange((s) => [...s, [point]]);
      }}
      onPointerMove={(e) => {
        if (!drawing.current || !e.isPrimary) return;
        const point = at(e);
        onChange((s) => {
          const last = s.at(-1);
          const before = last?.at(-1);
          if (!last || !before || Math.hypot(point[0] - before[0], point[1] - before[1]) < 4 || s.reduce((n, stroke) => n + stroke.length, 0) >= 2000) return s;
          return [...s.slice(0, -1), [...last, point]];
        });
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
    >
      <path d={signaturePath(strokes)} fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
