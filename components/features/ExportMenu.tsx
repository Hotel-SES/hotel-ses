"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, FileText, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OriginDropdown } from "@/components/ui/origin-dropdown";
import { MenuItem } from "@/components/features/PageParts";
import { isIOS } from "@/components/app/install";
import { useFlash } from "@/components/app/notice";
import type { WorkbookSheet } from "@/lib/requests-workbook";

/** « Exporter »: the page's requests as a workbook, or its report through the print dialog (« Enregistrer en PDF »). */
export function ExportMenu({ fileName, sheets, onSend }: { /** Without its extension. */ fileName: string; sheets: () => WorkbookSheet[]; /** « Envoyer »: to the direction or HR, inside the app. */ onSend?: () => void }) {
  const flash = useFlash();
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const { default: writeExcelFile } = await import("write-excel-file/browser");
      const blob = await writeExcelFile(sheets()).toBlob();
      await save(new File([blob], `${fileName}.xlsx`, { type: blob.type }));
    } catch (err) {
      console.error("Excel export failed:", err);
      flash("danger", "Le fichier Excel n’a pas pu être créé. Réessayez.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <OriginDropdown
      align="end"
      panelLabel="Exporter"
      panelClassName="p-1.5"
      trigger={({ open, toggle, panelId }) => (
        <Button variant="outline" size="touch" isLoading={busy} onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-controls={panelId} leftIcon={<Download className="size-4" aria-hidden />}>
          Exporter
        </Button>
      )}
    >
      {({ close }) => (
        <>
          <MenuItem icon={<FileText className="size-4" aria-hidden />} onClick={() => (close(), window.print())}>
            PDF
          </MenuItem>
          <MenuItem icon={<FileSpreadsheet className="size-4" aria-hidden />} onClick={() => (close(), void download())}>
            Excel
          </MenuItem>
          {onSend && (
            <MenuItem icon={<Send className="size-4" aria-hidden />} onClick={() => (close(), onSend())}>
              Envoyer
            </MenuItem>
          )}
        </>
      )}
    </OriginDropdown>
  );
}

async function save(file: File) {
  // an installed iPhone app opens a download in a page with no way back: the share sheet saves it instead
  if (isIOS() && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
