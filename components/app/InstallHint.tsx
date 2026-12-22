import { Share } from "lucide-react";

/** Installing on an iPhone or iPad: Safari's share icon, then this entry (a page cannot open an install prompt there). */
export function InstallHint() {
  return (
    <p className="text-sm text-fg-muted">
      <Share className="inline size-4 align-text-bottom text-fg" role="img" aria-label="Partager" /> puis « Sur l’écran d’accueil »
    </p>
  );
}
