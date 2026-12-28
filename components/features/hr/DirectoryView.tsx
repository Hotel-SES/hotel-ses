"use client";

import { memo, useMemo, useState, type ReactNode } from "react";
import { CalendarDays, Pencil, Power, Trash2, UserMinus, UserPlus, Users } from "lucide-react";
import type { Staff } from "@/utils/roomsData";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { TabBar } from "@/components/ui/tab-bar";
import { EmptyState } from "@/components/features/Panel";
import { SearchAndFilters, SearchInput, SelectField } from "@/components/features/Filters";
import { Card, CardGrid, PersonRow, Section, SummaryLine } from "@/components/features/PageParts";
import { ChefBadge, ToneBadge } from "@/components/features/StatusBadges";
import { avatarSrc } from "@/lib/avatar";
import { SHIFT_STATUS, staffDepartment } from "./staff";
import { useJobs } from "@/components/app/HotelLists";

export type DutyTab = "ON" | "OFF" | "ALL";

/**
 * The staff, by service: a card per person, a tap opens what can be done. Search, tab
 * and service filter are controlled by the caller (kept in the URL).
 */
export const DirectoryView = memo(function DirectoryView({
  staff,
  rows,
  onShiftCount,
  tab,
  onTabChange,
  search,
  onSearchChange,
  department,
  onDepartmentChange,
  departmentOptions,
  departmentName,
  pending,
  onToggleShift,
  onMarkAbsent,
  onRemove,
  onEdit,
  onAdd,
}: {
  staff: readonly Staff[];
  /** `staff` after search, tab and department filter. */
  rows: Staff[];
  onShiftCount: number;
  /** Undefined while searching: a search looks at everyone. */
  tab: DutyTab | undefined;
  onTabChange: (tab: DutyTab) => void;
  search: string;
  onSearchChange: (value: string) => void;
  department: string;
  onDepartmentChange: (value: string) => void;
  /** In the hotel's order: the groups follow it. */
  departmentOptions: readonly { value: string; label: string }[];
  departmentName: (code?: string | null) => string;
  pending: boolean;
  onToggleShift: (member: Staff) => void;
  onMarkAbsent: (member: Staff) => void;
  onRemove: (member: Staff) => void;
  onEdit: (member: Staff) => void;
  onAdd: () => void;
}) {
  const jobs = useJobs();
  const offCount = staff.length - onShiftCount;
  const groups = useMemo(() => {
    const byService = new Map<string, Staff[]>();
    for (const s of rows) byService.set(staffDepartment(s), [...(byService.get(staffDepartment(s)) ?? []), s]);
    const order = departmentOptions.map((o) => o.value);
    return [...byService]
      .map(([code, people]) => ({ code, people: people.sort((a, b) => Number(b.is_supervisor === true) - Number(a.is_supervisor === true) || a.full_name.localeCompare(b.full_name, "fr")) }))
      .sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
  }, [rows, departmentOptions]);

  const [openId, setOpenId] = useState<number | null>(null);
  const opened = staff.find((s) => s.id === openId);

  return (
    <>
      <div className="flex flex-col gap-3">
        <SummaryLine
          action={
            <>
              <ButtonLink href="/staff/shifts" variant="ghost" size="touch" leftIcon={<CalendarDays className="size-4" aria-hidden />} className="max-sm:px-2">
                Horaires
              </ButtonLink>
              <Button variant="outline" size="touch" onClick={onAdd} leftIcon={<UserPlus className="size-4" aria-hidden />}>
                Ajouter
              </Button>
            </>
          }
        >
          {onShiftCount} en service<span className="max-sm:hidden"> · {offCount} hors service</span>
        </SummaryLine>
        <TabBar<DutyTab>
          label="Personnel"
          value={tab}
          onChange={onTabChange}
          tabs={[
            { id: "ON", label: "En service", count: onShiftCount },
            { id: "OFF", label: "Hors service", count: offCount },
            { id: "ALL", label: "Tous", count: staff.length },
          ]}
        />
        <SearchAndFilters active={department === "ALL" ? 0 : 1} search={<SearchInput label="Rechercher un employé" placeholder="Nom ou fonction" value={search} onChange={onSearchChange} />}>
          <SelectField label="Service" value={department} onChange={onDepartmentChange} options={departmentOptions} />
        </SearchAndFilters>
      </div>

      {rows.length === 0 && <EmptyState icon={<Users />} title="Personne à afficher" />}
      {groups.map(({ code, people }) => (
        <Section key={code} title={departmentName(code)}>
          <CardGrid>
            {people.map((s) => (
              <Card key={s.id} className="py-3.5" onClick={() => setOpenId(s.id)}>
                <PersonRow avatar={<Avatar src={avatarSrc({ username: s.username, staffId: s.id })} name={s.full_name} size="md" />} name={s.full_name} detail={jobs.label(s.role)} trailing={s.is_supervisor && <ChefBadge />} />
              </Card>
            ))}
          </CardGrid>
        </Section>
      ))}

      <ResponsiveSheet open={opened !== undefined} onOpenChange={(open) => !open && setOpenId(null)} title={opened?.full_name ?? ""} description={opened && jobs.label(opened.role)}>
        {opened && <PersonSheet member={opened} service={departmentName(staffDepartment(opened))} pending={pending} close={() => setOpenId(null)} {...{ onToggleShift, onMarkAbsent, onRemove, onEdit }} />}
      </ResponsiveSheet>
    </>
  );
});

function PersonSheet({
  member,
  service,
  pending,
  close,
  onToggleShift,
  onMarkAbsent,
  onRemove,
  onEdit,
}: {
  member: Staff;
  service: string;
  pending: boolean;
  close: () => void;
  onToggleShift: (member: Staff) => void;
  onMarkAbsent: (member: Staff) => void;
  onRemove: (member: Staff) => void;
  onEdit: (member: Staff) => void;
}) {
  const state = SHIFT_STATUS[member.shift_status] ?? { label: member.shift_status, tone: "neutral" as const };
  const button = (label: string, icon: ReactNode, action: (m: Staff) => void, variant: "outline" | "secondary" | "ghost" = "outline") => (
    <Button
      variant={variant}
      size="lg"
      className="w-full justify-center"
      disabled={pending}
      leftIcon={icon}
      onClick={() => {
        close();
        action(member);
      }}
    >
      {label}
    </Button>
  );
  return (
    <div className="flex flex-col gap-4">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <ToneBadge tone={state.tone}>{state.label}</ToneBadge>
        {member.is_supervisor && <ChefBadge />}
        <span className="text-fg-muted">{service}</span>
      </p>
      {member.phone_number && (
        <p className="text-sm">
          <a href={`tel:${member.phone_number.replace(/\s/g, "")}`} className="focus-ring rounded font-medium tabular-nums underline-offset-4 hover:underline">
            {member.phone_number}
          </a>
        </p>
      )}
      <div className="flex flex-col gap-2">
        {button(member.shift_status === "ON_SHIFT" ? "Terminer le service" : "Commencer le service", <Power className="size-4" aria-hidden />, onToggleShift, "secondary")}
        {button("Déclarer absent", <UserMinus className="size-4" aria-hidden />, onMarkAbsent)}
        {button("Modifier", <Pencil className="size-4" aria-hidden />, onEdit)}
        {button("Supprimer", <Trash2 className="size-4 text-danger" aria-hidden />, onRemove, "ghost")}
      </div>
    </div>
  );
}
