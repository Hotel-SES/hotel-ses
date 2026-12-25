"use client";

import { useState } from "react";
import type { Staff } from "@/utils/roomsData";
import { approveStaffMember, refuseStaffMember } from "@/app/actions";
import { useJobs } from "@/components/app/HotelLists";
import { Card, CardGrid, PersonRow, Section } from "@/components/features/PageParts";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";

/** « À valider »: the people a chef added. Their account opens once accepted; refused, they are removed. */
export function AwaitingPeople({ people }: { people: readonly Staff[] }) {
  const jobs = useJobs();
  const { run, refused, flash, isPending } = useActions();
  /** The person whose « Refuser » asks for a second click. */
  const [refusing, setRefusing] = useState<number | null>(null);
  if (!people.length) return null;
  const decide = (member: Staff, accept: boolean) =>
    run(async () => {
      const res = accept ? await approveStaffMember(member.id) : await refuseStaffMember(member.id);
      if (!res.success) return refused(res, res.error || "Action impossible.");
      flash("success", accept ? `${member.full_name} peut se connecter. Son chef est prévenu.` : `${member.full_name} : refusé(e). Son chef est prévenu.`);
    });
  return (
    <Section title="À valider" count={people.length}>
      <CardGrid>
        {people.map((s) => (
          <Card
            key={s.id}
            className="py-3.5"
            footer={
              refusing === s.id ? (
                <div className="flex gap-2 [&>*]:flex-1 [&>*]:justify-center">
                  <Button variant="outline" size="touch" disabled={isPending} onClick={() => setRefusing(null)}>
                    Annuler
                  </Button>
                  <Button variant="destructive" size="touch" disabled={isPending} onClick={() => decide(s, false)}>
                    Oui, refuser
                  </Button>
                </div>
              ) : (
                <div className="flex gap-2 [&>*]:flex-1 [&>*]:justify-center">
                  <Button variant="outline" size="touch" disabled={isPending} onClick={() => setRefusing(s.id)}>
                    Refuser
                  </Button>
                  <Button variant="primary" size="touch" disabled={isPending} onClick={() => decide(s, true)}>
                    Accepter
                  </Button>
                </div>
              )
            }
          >
            <PersonRow avatar={<Avatar src={avatarSrc({ username: s.username, staffId: s.id })} name={s.full_name} size="md" />} name={s.full_name} detail={jobs.label(s.role)} />
          </Card>
        ))}
      </CardGrid>
    </Section>
  );
}
