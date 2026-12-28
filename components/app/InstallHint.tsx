import { ArrowRight, Share, SquarePlus } from "lucide-react";

export function InstallHint() {
  return (
    <span role="img" aria-label="Partager, puis Sur l’écran d’accueil" className="flex items-center gap-2 text-fg [&>svg]:size-5">
      <Share aria-hidden />
      <ArrowRight className="text-fg-muted" aria-hidden />
      <SquarePlus aria-hidden />
    </span>
  );
}
