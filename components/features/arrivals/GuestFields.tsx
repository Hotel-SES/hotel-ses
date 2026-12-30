"use client";

import { useId, useMemo } from "react";
import { Field, TextInput } from "@/components/features/Forms";
import { ADDRESS_MAX, CHILDREN_MAX, DOCUMENT_TYPES, NAME_MAX, countryOptions, type GuestDraft, type GuestProblems } from "@/lib/checkin";
import { CHECKIN_TEXT } from "@/lib/checkin-text";
import { cn } from "@/lib/utils";

const FR = CHECKIN_TEXT.fr;
const SELECT = "focus-ring h-11 w-full min-w-0 rounded-lg border border-border-strong bg-surface px-3 text-base text-fg md:text-sm";

export function GuestFields({ draft, problems, lead, onChange }: { draft: GuestDraft; problems: GuestProblems; lead: boolean; onChange: (draft: GuestDraft) => void }) {
  const id = useId();
  const countries = useMemo(() => countryOptions("fr"), []);
  const set = (field: keyof GuestDraft) => (e: { target: { value: string } }) => onChange({ ...draft, [field]: field === "child_count" ? Number(e.target.value) : e.target.value });
  const props = (field: keyof GuestDraft) => ({
    id: `${id}-${field}`,
    value: draft[field],
    onChange: set(field),
    "aria-invalid": problems[field] ? (true as const) : undefined,
    autoComplete: "off",
    className: problems[field] ? "border-danger" : undefined,
  });
  const field = (name: keyof GuestDraft, label: string) => ({ label, htmlFor: `${id}-${name}`, hint: problems[name] && FR[problems[name]] });
  const select = (name: keyof GuestDraft) => ({ ...props(name), className: cn(SELECT, problems[name] && "border-danger") });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field {...field("last_name", FR.lastName)}>
        <TextInput {...props("last_name")} dir="auto" maxLength={NAME_MAX} />
      </Field>
      <Field {...field("first_name", FR.firstName)}>
        <TextInput {...props("first_name")} dir="auto" maxLength={NAME_MAX} />
      </Field>
      <Field {...field("birth_date", FR.birthDate)}>
        <TextInput {...props("birth_date")} type="date" min="1900-01-01" />
      </Field>
      <Field {...field("nationality", FR.nationality)}>
        <select {...select("nationality")}>
          <option value="">{FR.choose}</option>
          {countries.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>
      <Field {...field("document_type", FR.documentType)}>
        <select {...select("document_type")}>
          {DOCUMENT_TYPES.map((d) => (
            <option key={d} value={d}>
              {FR.documents[d]}
            </option>
          ))}
        </select>
      </Field>
      <Field {...field("document_number", FR.documentNumber)}>
        <TextInput {...props("document_number")} maxLength={30} />
      </Field>
      {lead && (
        <>
          <Field {...field("home_address", `${FR.address} (${FR.optional})`)}>
            <TextInput {...props("home_address")} dir="auto" maxLength={ADDRESS_MAX} />
          </Field>
          <Field {...field("phone", `${FR.phone} (${FR.optional})`)}>
            <TextInput {...props("phone")} type="tel" maxLength={30} />
          </Field>
          <Field {...field("departure_date", `${FR.departure} (${FR.optional})`)}>
            <TextInput {...props("departure_date")} type="date" />
          </Field>
          <Field {...field("child_count", "Enfants")}>
            <TextInput {...props("child_count")} type="number" inputMode="numeric" min={0} max={CHILDREN_MAX} />
          </Field>
        </>
      )}
    </div>
  );
}
