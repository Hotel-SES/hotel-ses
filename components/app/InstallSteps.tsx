import { Share, SquarePlus } from "lucide-react";

/** Installing by hand on an iPhone or iPad: Safari has no prompt a page can open. */
export function InstallSteps() {
  return (
    <ol className="flex flex-col gap-1.5 text-sm text-fg-muted">
      <li className="flex items-center gap-2">
        <Share className="size-4 shrink-0 text-fg" aria-hidden /> Touchez Partager dans Safari
      </li>
      <li className="flex items-center gap-2">
        <SquarePlus className="size-4 shrink-0 text-fg" aria-hidden /> Choisissez « Sur l’écran d’accueil »
      </li>
    </ol>
  );
}
