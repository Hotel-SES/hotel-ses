"use client";

import { useEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatWallDate, hotelParts, pad2 } from "@/lib/datetime";
import { HOTEL_NAME } from "@/lib/roles";
import { PRINTING } from "@/lib/theme";

/**
 * A page as a report on paper or in a PDF (the browser's « Enregistrer en PDF »):
 * vector, so text stays sharp and searchable. While it prints, the page takes the
 * light theme (dark on white, whatever the person uses on screen), `fileName` becomes
 * the document title (the PDF's suggested name) and `PrintHeader` shows when it was
 * exported. Works the same from the button and from Ctrl+P. While it lasts, <html> carries
 * `PRINTING`: the theme watcher and the unread count in the title leave the page alone.
 * The print rules are in app/globals.css (`[data-print-report]`).
 */
export function usePrintReport(fileName: string): string | null {
  const [exportedAt, setExportedAt] = useState<string | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    let theme: string | null = null;
    let title = "";
    const before = () => {
      // a second beforeprint before afterprint (some browsers send one per preview) must
      // not take the light theme and the file name for the page's own
      if (root.hasAttribute(PRINTING)) return;
      theme = root.getAttribute("data-theme");
      title = document.title;
      root.setAttribute(PRINTING, "");
      root.setAttribute("data-theme", "light");
      document.title = fileName;
      const now = hotelParts(Date.now());
      flushSync(() => setExportedAt(`${formatWallDate(now)} à ${pad2(now.hour)}:${pad2(now.minute)}`));
    };
    const after = () => {
      if (!root.hasAttribute(PRINTING)) return;
      if (theme) root.setAttribute("data-theme", theme);
      root.removeAttribute(PRINTING);
      document.title = title;
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [fileName]);
  return exportedAt;
}

/** The button: opens the browser's print dialog, where « Enregistrer en PDF » is a destination. */
export function ExportPdfButton({ className }: { className?: string }) {
  return (
    <Button variant="secondary" size="sm" onClick={() => window.print()} leftIcon={<FileDown className="size-4" aria-hidden />} className={className}>
      Exporter en PDF
    </Button>
  );
}

/** Top of the printed report only (hidden on screen): the hotel, the title, what it covers, when. */
export function PrintHeader({ title, children, exportedAt }: { title: string; children?: ReactNode; exportedAt: string | null }) {
  return (
    <header data-print-report className="hidden border-b border-border pb-3 print:block">
      <p className="text-xs text-fg-muted">{HOTEL_NAME}</p>
      <h1 className="mt-1 text-xl font-semibold tracking-tight">{title}</h1>
      {children && <div className="mt-1 text-sm text-fg-secondary">{children}</div>}
      {exportedAt && <p className="mt-1 text-xs text-fg-muted">Exporté le {exportedAt}</p>}
    </header>
  );
}
