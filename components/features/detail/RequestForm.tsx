"use client";

import { useMemo, useState } from "react";
import type { Reclamation, Staff } from "@/utils/roomsData";
import { DepartmentIssueFields, Field, PRIORITIES, Segmented, Select, TextArea, useTicketSubject } from "@/components/features/Forms";
import { staffDepartment } from "@/components/features/hr/staff";
import type { TicketEditInput } from "@/hooks/useTicketMutations";
import { useServices } from "@/components/app/HotelLists";

type Assignee = Pick<Staff, "id" | "full_name" | "role">;

/**
 * The fields of a request: service, problem, priority, assignee and details, starting from
 * `ticket`. Its save button is in the frame's footer (`form={id}`).
 */
export function RequestForm({ id, ticket, staff, onSave }: { id: string; ticket: Reclamation; staff: readonly Staff[]; onSave: (input: TicketEditInput, assignee: Assignee | null) => void }) {
  const serviceName = useServices().name;
  const subject = useTicketSubject(ticket.department, { category: ticket.category, otherProblem: ticket.other_problem });
  const [priority, setPriority] = useState<Reclamation["priority"]>(ticket.priority);
  const [details, setDetails] = useState(ticket.description ?? "");
  const [assigneeId, setAssigneeId] = useState(ticket.assigned_staff_id ? String(ticket.assigned_staff_id) : "");

  // Staff of the chosen service, on-shift first; the current assignee stays listed even
  // when they belong to another service, so opening and saving never drops them.
  const assigneeOptions = useMemo(() => {
    const inDept = staff
      .filter((s) => staffDepartment(s) === subject.department)
      .sort((a, b) => Number(b.shift_status === "ON_SHIFT") - Number(a.shift_status === "ON_SHIFT") || a.full_name.localeCompare(b.full_name, "fr"));
    const options = [
      { value: "", label: "Non assignée" },
      ...inDept.map((s) => ({ value: String(s.id), label: s.shift_status === "ON_SHIFT" ? `${s.full_name} · en service` : s.full_name })),
    ];
    if (assigneeId && !options.some((o) => o.value === assigneeId)) {
      const current = staff.find((s) => String(s.id) === assigneeId);
      if (current) options.push({ value: assigneeId, label: `${current.full_name} · ${serviceName(current.department)}` });
    }
    return options;
  }, [staff, subject.department, assigneeId, serviceName]);

  return (
    <form
      id={id}
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const assignee = staff.find((s) => String(s.id) === assigneeId) ?? null;
        onSave({ ...subject.choice(), priority, description: details.trim() }, assignee && { id: assignee.id, full_name: assignee.full_name, role: assignee.role });
      }}
    >
      <DepartmentIssueFields id={id} subject={subject} />
      <Segmented label="Priorité" value={priority} onChange={setPriority} options={PRIORITIES} />
      <Field label="Assignée à" htmlFor={`${id}-assignee`}>
        <Select id={`${id}-assignee`} value={assigneeId} options={assigneeOptions} onChange={setAssigneeId} />
      </Field>
      <Field label="Détails" htmlFor={`${id}-desc`}>
        <TextArea id={`${id}-desc`} placeholder={"Qu’a signalé le client ?"} value={details} onChange={(e) => setDetails(e.target.value)} />
      </Field>
    </form>
  );
}
