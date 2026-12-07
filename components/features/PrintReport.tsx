"use client";

import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatWallDate, hotelParts, pad2 } from "@/lib/datetime";
import { PRINTING } from "@/lib/theme";

/**
 * A page printed as a report, on paper or in a PDF (the browser's « Enregistrer en PDF »):
 * vector, so text stays sharp and searchable. Paper always takes the light theme (dark on
 * white), by CSS alone (app/globals.css: the dark tokens are screen-only), so the page on
 * screen keeps its theme while the print dialog is open. While it prints, `fileName`
 * becomes the document title (the PDF's suggested name), and the returned time says when
 * it was exported (hotel time). Works the same from the button and from Ctrl+P. While it
 * lasts, <html> carries `PRINTING`: the unread count in the title leaves the page alone. The report itself is the page's own (Analyses: AnalyticsReport); the
 * print rules are in app/globals.css (`.print-report`).
 */
export function usePrintReport(fileName: string): string | null {
  const [exportedAt, setExportedAt] = useState<string | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    let title = "";
    const before = () => {
      // a second beforeprint before afterprint (some browsers send one per preview) must
      // not take the file name for the page's own title
      if (root.hasAttribute(PRINTING)) return;
      title = document.title;
      root.setAttribute(PRINTING, "");
      document.title = fileName;
      const now = hotelParts(Date.now());
      flushSync(() => setExportedAt(`${formatWallDate(now)} à ${pad2(now.hour)}:${pad2(now.minute)}`));
    };
    const after = () => {
      if (!root.hasAttribute(PRINTING)) return;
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
