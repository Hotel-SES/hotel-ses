"use client";

import { startTransition, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardList, History } from "lucide-react";
import { dropFloorReportDraft, markFloorReportRead } from "@/app/floor-report-actions";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { ReportForm } from "@/components/features/floor-report/ReportForm";
import { ReportView } from "@/components/features/floor-report/ReportView";
import { BackLink, Line, Lines, ShowMore } from "@/components/features/PageParts";
import { EmptyState, PageStack } from "@/components/features/Panel";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { formatDayTitle, formatLongDay } from "@/lib/calendar";
import { formatTime } from "@/lib/datetime";
import { FLOOR_REPORT_PATH, emptyReport, type FloorReport, type SignedDay } from "@/lib/floor-report";
import type { LostItem } from "@/lib/lost-items";
import type { HotelRoom } from "@/utils/roomsData";

const PAGE = 30;

export function FloorReportClient({ day, isToday, reports, past, items, rooms, mayReturn }: { day: string; isToday: boolean; reports: FloorReport[]; past: SignedDay[]; items: LostItem[]; rooms: HotelRoom[] | null; mayReturn: boolean }) {
  const router = useRouter();
  const { run, refused, flash } = useActions();
  const [correcting, setCorrecting] = useState(false);
  const [round, setRound] = useState(0);
  const [pastOpen, setPastOpen] = useState(false);
  const draft = reports.find((r) => r.status === "DRAFT") ?? null;
  const signed = reports.filter((r) => r.status === "SIGNED");
  const latest = signed[0];
  const writing = rooms !== null && (draft !== null || !latest || correcting);
  const latestId = latest?.id;

  useEffect(() => {
    if (latestId !== undefined) void markFloorReportRead();
  }, [latestId]);

  const restart = useCallback(() => {
    window.scrollTo({ top: 0 });
    startTransition(() => {
      router.refresh();
      setCorrecting(false);
      setRound((n) => n + 1);
    });
  }, [router]);
  const onStale = useCallback(
    (problem: string) => {
      flash("danger", problem);
      restart();
    },
    [flash, restart]
  );
  const drop = () =>
    run(async () => {
      const res = await dropFloorReportDraft(day);
      if (!res.success) return refused(res, res.error || "La correction n’a pas été abandonnée.");
      restart();
    });
  const openPast = () => setPastOpen(true);

  return (
    <>
      {!isToday && (
        <div className="mb-3 print:hidden">
          <BackLink href={FLOOR_REPORT_PATH}>Aujourd’hui</BackLink>
        </div>
      )}
      {writing ? (
        <ReportForm
          key={round}
          day={day}
          initial={draft?.content ?? latest?.content ?? emptyReport()}
          savedAt={draft?.updated_at ?? null}
          corrects={latest ?? null}
          rooms={rooms}
          items={items}
          onStale={onStale}
          onSigned={restart}
          onDrop={drop}
          onPast={openPast}
        />
      ) : latest ? (
        <ReportView versions={signed} items={items} mayReturn={mayReturn} onCorrect={rooms ? () => setCorrecting(true) : undefined} onPast={openPast} />
      ) : (
        <PageStack>
          <EmptyState
            icon={<ClipboardList aria-hidden />}
            title={isToday ? "Pas encore de rapport aujourd’hui" : `Aucun rapport signé le ${formatLongDay(day)}`}
            description={isToday ? "Il s’affiche ici dès que la gouvernante le signe." : undefined}
          />
          <Button variant="outline" size="touch" className="self-center" onClick={openPast} leftIcon={<History className="size-4" aria-hidden />}>
            Rapports passés
          </Button>
        </PageStack>
      )}
      <PastReports open={pastOpen} past={past} onClose={() => setPastOpen(false)} />
    </>
  );
}

function PastReports({ open, past, onClose }: { open: boolean; past: SignedDay[]; onClose: () => void }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <ResponsiveSheet open={open} onOpenChange={(o) => !o && onClose()} title="Rapports passés">
      {past.length ? (
        <>
          <Lines>
            {past.slice(0, shown).map((r) => (
              <Line
                key={r.day}
                href={`${FLOOR_REPORT_PATH}?jour=${r.day}`}
                title={`${formatDayTitle(r.day)} ${r.day.slice(0, 4)}`}
                detail={[`Signé à ${formatTime(r.signed_at)}`, r.signed_name, r.version > 1 && "corrigé"].filter(Boolean).join(" · ")}
                chevron
              />
            ))}
          </Lines>
          <ShowMore left={past.length - shown} onClick={() => setShown((n) => n + PAGE)} />
        </>
      ) : (
        <p className="text-sm text-fg-muted">Aucun rapport signé pour l’instant.</p>
      )}
    </ResponsiveSheet>
  );
}
