"use client";

import { useId, useState } from "react";
import { Check } from "lucide-react";
import { Field, TextArea } from "@/components/features/Forms";
import { RequestPhotos } from "@/components/features/RequestPhotos";
import { Button } from "@/components/ui/button";
import { kindWords } from "@/lib/request-kinds";
import { RESOLUTION_NOTE_MAX } from "@/lib/tickets";

export function ResolveForm({ department, requestId, count = 1, pending, onResolve }: { department: string; requestId?: number; count?: number; pending: boolean; onResolve: (note: string) => void }) {
  const id = useId();
  const [note, setNote] = useState("");
  const usual = kindWords(department).done;
  const add = (answer: string) => setNote((typed) => (!typed.trim() || usual.includes(typed) ? answer : `${typed.trim()} ${answer}`));
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (note.trim()) onResolve(note.trim());
      }}
    >
      <div className="flex flex-wrap gap-2">
        {usual.map((answer) => (
          <Button key={answer} variant={note === answer ? "primary" : "outline"} size="touch" aria-pressed={note === answer} onClick={() => add(answer)}>
            {answer}
          </Button>
        ))}
      </div>
      <Field label="Ce qui a été fait" htmlFor={id}>
        <TextArea id={id} required maxLength={RESOLUTION_NOTE_MAX} placeholder={kindWords(department).doneExample} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {requestId !== undefined && <RequestPhotos requestId={requestId} kinds={["proof"]} only />}
      <Button type="submit" variant="success" size="lg" className="w-full justify-center" disabled={!note.trim()} isLoading={pending} loadingText="Enregistrement" leftIcon={<Check className="size-4" aria-hidden />}>
        {count > 1 ? `Marquer les ${count} comme résolues` : "Marquer comme résolue"}
      </Button>
    </form>
  );
}
