"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { sendReport } from "@/app/report-actions";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { PersonRow } from "@/components/features/PageParts";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CheckCircle } from "@/components/ui/check-circle";
import { useActions } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";
import { formatSpan } from "@/lib/calendar";
import { ROLE_BADGE, isRole } from "@/lib/roles";
import type { ReportReader } from "@/lib/server/reports";

/** « Envoyer le rapport »: who gets it, among the direction and HR. */
export function SendReportSheet({ open, onOpenChange, period, readers }: { open: boolean; onOpenChange: (open: boolean) => void; period: { from: string; to: string }; readers: readonly ReportReader[] }) {
  const { runForResult, refused, flash, isPending } = useActions();
  const [picked, setPicked] = useState<ReadonlySet<number>>(() => new Set(readers.length === 1 ? [readers[0].id] : []));
  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const send = () =>
    runForResult(async () => {
      const res = await sendReport({ from: period.from, to: period.to, staffIds: [...picked] });
      if (!res.success) {
        refused(res, res.error || "Impossible d’envoyer le rapport.");
        return false;
      }
      flash("success", `Rapport envoyé à ${res.data.names.join(", ")}.`);
      onOpenChange(false);
      return true;
    });
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Envoyer le rapport"
      description={formatSpan(period.from, period.to)}
      footer={
        <Button variant="primary" size="lg" className="w-full justify-center" disabled={!picked.size} isLoading={isPending} loadingText="Envoi" onClick={send} leftIcon={<Send className="size-4" aria-hidden />}>
          Envoyer
        </Button>
      }
    >
      <ul className="flex flex-col gap-1">
        {readers.map((r) => (
          <li key={r.id}>
            <button type="button" role="checkbox" aria-checked={picked.has(r.id)} onClick={() => toggle(r.id)} className="focus-ring flex min-h-14 w-full items-center rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-hover">
              <PersonRow
                avatar={<Avatar src={avatarSrc({ username: r.username, staffId: r.id })} name={r.full_name} size="md" />}
                name={r.full_name}
                detail={isRole(r.app_role) ? ROLE_BADGE[r.app_role].code : undefined}
                trailing={<CheckCircle checked={picked.has(r.id)} />}
              />
            </button>
          </li>
        ))}
      </ul>
    </ResponsiveSheet>
  );
}
