"use client";

import { useId, useState } from "react";
import { Pencil, Plus, StickyNote, Trash2 } from "lucide-react";
import { addNote, editNote, removeNote } from "@/app/note-actions";
import { Field, TextArea } from "@/components/features/Forms";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { formatDate, formatDateTime, formatTime } from "@/lib/datetime";
import { plural } from "@/lib/format";
import { NOTE_MAX, type RequestNote } from "@/lib/notes";
import { cn } from "@/lib/utils";

const ON_CARD = 2;
const BOX = "rounded-lg border border-warning/30 bg-warning-subtle";

const byAge = (notes: readonly RequestNote[]) => [...notes].sort((a, b) => a.id - b.id);

export function NotesPreview({ notes, className }: { notes?: readonly RequestNote[]; className?: string }) {
  if (!notes?.length) return null;
  const shown = byAge(notes).slice(-ON_CARD);
  const left = notes.length - shown.length;
  return (
    <span className={cn("flex gap-2 px-2.5 py-2 text-sm text-fg", BOX, className)}>
      <StickyNote className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="sr-only">{plural(notes.length, "note")} du chef : </span>
        {shown.map((note) => (
          <span key={note.id} className="line-clamp-2 break-words [&+&]:mt-1">
            {note.body}
          </span>
        ))}
        {left > 0 && <span className="mt-1 block text-fg-muted">+ {plural(left, "autre note", "autres notes")}</span>}
      </span>
    </span>
  );
}

function NoteForm({ label, start = "", pending, onSave, onCancel }: { label: string; start?: string; pending: boolean; onSave: (body: string) => void; onCancel?: () => void }) {
  const id = useId();
  const [body, setBody] = useState(start);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (body.trim()) onSave(body.trim());
      }}
    >
      <Field label={label} htmlFor={id}>
        <TextArea id={id} autoFocus rows={2} className="min-h-16" required maxLength={NOTE_MAX} placeholder="ex. Prendre le produit anti-fourmis" value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="outline" size="touch" onClick={onCancel}>
            Annuler
          </Button>
        )}
        <Button type="submit" size="touch" disabled={!body.trim()} isLoading={pending} loadingText="Enregistrement">
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

export function RequestNotes({ requestId, notes = [], mayWrite, writing = false }: { requestId: number; notes?: readonly RequestNote[]; mayWrite: boolean; writing?: boolean }) {
  const id = useId();
  const { runForResult, refused, isPending } = useActions();
  const [open, setOpen] = useState<number | "new" | null>(writing ? "new" : null);
  const [removing, setRemoving] = useState<number | null>(null);
  if (!notes.length && !mayWrite) return null;

  const save = async (action: () => Promise<{ success: boolean; error?: string }>) => {
    const done = await runForResult(async () => {
      const res = await action();
      if (!res.success) refused(res, res.error || "Impossible d’enregistrer la note.");
      return res.success;
    });
    if (done) {
      setOpen(null);
      setRemoving(null);
    }
  };

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-2">
      <h3 id={`${id}-title`} className="text-sm font-medium text-fg">
        Notes du chef {notes.length > 0 && <span className="font-normal text-fg-muted">({notes.length})</span>}
      </h3>
      {notes.length > 0 && (
        <ul className="flex flex-col gap-2">
          {byAge(notes).map((note) =>
            open === note.id ? (
              <li key={note.id}>
                <NoteForm label="Modifier la note" start={note.body} pending={isPending} onSave={(body) => void save(() => editNote(note.id, body))} onCancel={() => setOpen(null)} />
              </li>
            ) : (
              <li key={note.id} className={cn("flex items-start gap-1 py-2 pl-3 pr-1", BOX)}>
                <div className="min-w-0 flex-1 py-0.5">
                  <p className="whitespace-pre-line break-words text-sm">{note.body}</p>
                  <p className="mt-0.5 text-xs text-fg-muted">
                    {note.created_by && `${note.created_by.full_name} · `}
                    <time dateTime={note.created_at} title={formatDateTime(note.created_at)}>
                      {formatDate(note.created_at).slice(0, 5)} · {formatTime(note.created_at)}
                    </time>
                    {note.edited_at && " · modifiée"}
                  </p>
                </div>
                {mayWrite &&
                  (removing === note.id ? (
                    <Button variant="destructive" size="touch" disabled={isPending} onClick={() => void save(() => removeNote(note.id))} onBlur={() => setRemoving(null)}>
                      Supprimer ?
                    </Button>
                  ) : (
                    <>
                      <Button variant="ghost" size="icon" aria-label={`Modifier la note : ${note.body}`} onClick={() => setOpen(note.id)}>
                        <Pencil className="size-4" aria-hidden />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`Supprimer la note : ${note.body}`} onClick={() => setRemoving(note.id)}>
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </>
                  ))}
              </li>
            )
          )}
        </ul>
      )}
      {mayWrite &&
        (open === "new" ? (
          <NoteForm label="Nouvelle note" pending={isPending} onSave={(body) => void save(() => addNote(requestId, body))} onCancel={() => setOpen(null)} />
        ) : (
          <Button variant="outline" size="touch" className="w-full justify-center" onClick={() => setOpen("new")} leftIcon={<Plus className="size-4" aria-hidden />}>
            Ajouter une note
          </Button>
        ))}
    </section>
  );
}
