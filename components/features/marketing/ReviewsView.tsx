"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Send } from "lucide-react";
import type { Reclamation } from "@/utils/roomsData";
import { createReviewRequest } from "@/app/actions";
import { useProblems, useServices } from "@/components/app/HotelLists";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { useRights } from "@/components/app/RightsProvider";
import { Field, ProblemTiles, RoomNumberField, Select, TextArea, useTicketSubject } from "@/components/features/Forms";
import { CardGrid, Line, Lines, Section, SummaryLine } from "@/components/features/PageParts";
import { EmptyState, PageStack } from "@/components/features/Panel";
import { RequestCard } from "@/components/features/RequestCard";
import { TicketStatusBadge } from "@/components/features/StatusBadges";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { formatIncidentDate, plural } from "@/lib/format";
import { can } from "@/lib/permissions";
import { firstServiceOf } from "@/lib/request-kinds";
import { isOpenTicket, roomNameOf } from "@/lib/tickets";

/** The réclamations noted from guest reviews: those still open, then the resolved ones. */
export function ReviewsView({ tickets }: { tickets: Reclamation[] }) {
  const router = useRouter();
  const catalog = useProblems();
  const services = useServices();
  const mayOpen = can(useRights(), "requests.view");
  const [creating, setCreating] = useState(false);
  const open = tickets.filter(isOpenTicket);
  const resolved = tickets.filter((t) => !isOpenTicket(t));
  return (
    <PageStack>
      <SummaryLine
        action={
          <Button variant="primary" size="touch" onClick={() => setCreating(true)} leftIcon={<Plus className="size-4" aria-hidden />}>
            Nouvelle réclamation
          </Button>
        }
      >
        {tickets.length > 0 && plural(open.length, "ouverte")}
      </SummaryLine>
      {tickets.length === 0 && <EmptyState title="Aucune réclamation" description="Un client se plaint dans un avis ? Notez-le ici : le service concerné est prévenu." />}
      {open.length > 0 && (
        <Section title="Ouvertes" count={open.length}>
          <CardGrid>
            {open.map((t) => (
              <RequestCard key={t.id} ticket={t} onOpen={mayOpen ? () => router.push(`/requests/${t.id}`, { scroll: false }) : undefined} person={`${services.name(t.department)} · ${t.assigned_to?.full_name ?? "À prendre"}`} />
            ))}
          </CardGrid>
        </Section>
      )}
      {resolved.length > 0 && (
        <Section title="Résolues" count={resolved.length}>
          <Lines>
            {resolved.map((t) => (
              <Line
                key={t.id}
                href={mayOpen ? `/requests/${t.id}` : undefined}
                title={catalog.label(t)}
                detail={`${roomNameOf(t)} · ${formatIncidentDate(t.resolved_at).formatted}`}
                trailing={<TicketStatusBadge status={t.status} />}
                chevron={mayOpen}
              />
            ))}
          </Lines>
        </Section>
      )}
      <ResponsiveSheet open={creating} onOpenChange={setCreating} title="Nouvelle réclamation" description="Le problème qu’un client signale dans son avis.">
        <ReviewForm onSent={() => setCreating(false)} />
      </ResponsiveSheet>
    </PageStack>
  );
}

function ReviewForm({ onSent }: { onSent: () => void }) {
  const id = useId();
  const services = useServices();
  const { runForResult, refused, flash, isPending } = useActions();
  const subject = useTicketSubject(firstServiceOf("complaint", services.options()), undefined, { blank: true });
  const [room, setRoom] = useState("");
  const [description, setDescription] = useState("");
  const [missing, setMissing] = useState(false);
  const send = async () => {
    setMissing(!subject.category);
    if (!subject.category) return;
    await runForResult(async () => {
      const res = await createReviewRequest({ ...subject.choice(), roomNumber: room, description });
      if (!res.success) {
        refused(res, res.error || "Impossible d’envoyer la réclamation.");
        return false;
      }
      flash("success", `Réclamation envoyée : ${services.name(subject.department)}.`);
      onSent();
      return true;
    });
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      {subject.services.length > 1 && (
        <Field label="Service concerné" htmlFor={`${id}-dept`}>
          <Select id={`${id}-dept`} value={subject.department} options={subject.services} onChange={subject.changeDepartment} />
        </Field>
      )}
      <ProblemTiles id={id} subject={subject} missing={missing} />
      <Field label="Ce que dit le client" htmlFor={`${id}-desc`} hint="Facultatif">
        <TextArea id={`${id}-desc`} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <RoomNumberField id={id} value={room} onChange={setRoom} optional />
      <Button type="submit" variant="primary" size="lg" isLoading={isPending} loadingText="Envoi" leftIcon={<Send className="size-4" aria-hidden />} className="w-full justify-center">
        Envoyer
      </Button>
    </form>
  );
}
