"use client";

import { useState } from "react";
import { HandHelping, PackageSearch, Pencil, Plus, Undo2 } from "lucide-react";
import { keepLostItem } from "@/app/lost-item-actions";
import { SearchField } from "@/components/features/Forms";
import { LostItemSheet } from "@/components/features/lost-items/LostItemSheet";
import { LostItemSummary } from "@/components/features/lost-items/LostItemSummary";
import { ReturnSheet } from "@/components/features/lost-items/ReturnSheet";
import { Card, CardGrid, ShowMore, SummaryLine } from "@/components/features/PageParts";
import { EmptyState, PageStack } from "@/components/features/Panel";
import { Button } from "@/components/ui/button";
import { TabBar } from "@/components/ui/tab-bar";
import { useActions } from "@/hooks/useActions";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { formatDate } from "@/lib/datetime";
import { plural } from "@/lib/format";
import type { LostItem } from "@/lib/lost-items";
import { matchesWords } from "@/lib/search";

const FILTERS = { onglet: "a-rendre" };
const PAGE = 24;

export function LostItemsClient({ kept, returned, mayAdd, mayReturn }: { kept: LostItem[]; returned: LostItem[]; mayAdd: boolean; mayReturn: boolean }) {
  const { run, refused, flash, isPending } = useActions();
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const tab = filters.onglet === "rendus" ? "rendus" : "a-rendre";
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [form, setForm] = useState<{ item?: LostItem } | null>(null);
  const [returning, setReturning] = useState<LostItem | null>(null);
  const list = tab === "rendus" ? returned : kept;
  const found = search.trim() ? list.filter((i) => matchesWords([i.object, i.found_where, i.left_where, i.returned_to].join(" "), search)) : list;
  const keep = (item: LostItem) =>
    run(async () => {
      const res = await keepLostItem(item.id);
      if (!res.success) refused(res, res.error || "L’objet n’a pas été remis dans la liste.");
      else flash("success", `${item.object} : de nouveau à rendre.`);
    });

  return (
    <PageStack>
      <SummaryLine
        action={
          mayAdd && (
            <Button size="touch" onClick={() => setForm({})} leftIcon={<Plus className="size-4" aria-hidden />}>
              Ajouter un objet
            </Button>
          )
        }
      >
        {kept.length ? `${plural(kept.length, "objet")} à rendre` : "Aucun objet à rendre"}
      </SummaryLine>
      <TabBar
        label="Objets trouvés"
        tabs={[
          { id: "a-rendre", label: "À rendre", count: kept.length },
          { id: "rendus", label: "Rendus" },
        ]}
        value={tab}
        onChange={(onglet) => {
          setShown(PAGE);
          setFilters({ onglet });
        }}
      />
      <SearchField label="Rechercher un objet" placeholder="Objet, chambre ou lieu" value={search} onChange={setSearch} autoComplete="off" />
      {found.length ? (
        <div>
          <CardGrid>
            {found.slice(0, shown).map((item) => (
              <Card
                key={item.id}
                footer={
                  item.returned_at
                    ? mayReturn && (
                        <Button variant="ghost" size="touch" disabled={isPending} onClick={() => keep(item)} aria-label={`Remettre à rendre : ${item.object}`} leftIcon={<Undo2 className="size-4" aria-hidden />}>
                          Remettre à rendre
                        </Button>
                      )
                    : (mayReturn || mayAdd) && (
                        <div className="flex gap-2">
                          {mayReturn && (
                            <Button size="lg" className="flex-1 justify-center px-3 text-sm" onClick={() => setReturning(item)} aria-label={`Rendre au client : ${item.object}`} leftIcon={<HandHelping className="size-4" aria-hidden />}>
                              Rendre au client
                            </Button>
                          )}
                          {mayAdd && (
                            <Button variant="outline" size="lg" className="justify-center px-3 text-sm" onClick={() => setForm({ item })} aria-label={`Modifier : ${item.object}`} leftIcon={<Pencil className="size-4" aria-hidden />}>
                              Modifier
                            </Button>
                          )}
                        </div>
                      )
                }
              >
                <LostItemSummary item={item} />
                <span className="mt-2 block text-sm text-fg-muted">{["Trouvé le", formatDate(item.created_at), item.created_by && `· ${item.created_by.full_name}`].filter(Boolean).join(" ")}</span>
                {item.returned_at && <span className="block text-sm font-medium text-success">{[`Remis à ${item.returned_to}`, `le ${formatDate(item.returned_at)}`, item.returned_by && `par ${item.returned_by.full_name}`].filter(Boolean).join(" ")}</span>}
              </Card>
            ))}
          </CardGrid>
          <ShowMore left={found.length - shown} onClick={() => setShown((n) => n + PAGE)} />
        </div>
      ) : (
        <EmptyState icon={<PackageSearch aria-hidden />} title={search.trim() ? "Aucun objet trouvé pour cette recherche" : tab === "rendus" ? "Aucun objet rendu" : "Aucun objet à rendre"} />
      )}
      {form && <LostItemSheet item={form.item} onClose={() => setForm(null)} />}
      {returning && <ReturnSheet item={returning} onClose={() => setReturning(null)} />}
    </PageStack>
  );
}
