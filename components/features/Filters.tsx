"use client";

import { useState, type ReactNode } from "react";
import { SearchField } from "@/components/features/Forms";
import { Button } from "@/components/ui/button";
import { SpringSelect } from "@/components/ui/spring-select";
import { SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

const CONTROL_H = "h-11 md:h-10";
const SEARCH_SIZE = "min-w-0 basis-full md:min-w-56 md:flex-1 md:basis-0";
const SELECT_SIZE = "min-w-0 basis-full md:w-52 md:flex-none md:basis-auto";

export function SearchInput({ value, onChange, placeholder, label }: { value: string; onChange: (value: string) => void; placeholder: string; label: string }) {
  return <SearchField label={label} placeholder={placeholder} value={value} onChange={onChange} className={SEARCH_SIZE} inputClassName={CONTROL_H} />;
}

export function SelectField<V extends string | number>({
  value,
  onChange,
  options,
  label,
}: {
  value: V;
  onChange: (value: V) => void;
  options: readonly { value: V; label: string }[];
  label: string;
}) {
  return (
    <div className={SELECT_SIZE}>
      <SpringSelect aria-label={label} value={value} onChange={onChange} options={options} triggerClassName={CONTROL_H} />
    </div>
  );
}

export function SearchAndFilters({ search, active, children, className }: { search: ReactNode; active: number; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(active > 0);
  return (
    <FilterBar className={className}>
      <div className="flex w-full gap-2">
        {search}
        <Button type="button" variant="outline" size="touch" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="h-11 shrink-0 md:h-10" leftIcon={<SlidersHorizontal className="size-4" aria-hidden />}>
          {active ? `Filtrer (${active})` : "Filtrer"}
        </Button>
      </div>
      {open && children}
    </FilterBar>
  );
}

export function FilterBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="toolbar" aria-label="Filtres" className={cn("flex flex-wrap items-center gap-2", className)}>
      {children}
    </div>
  );
}
