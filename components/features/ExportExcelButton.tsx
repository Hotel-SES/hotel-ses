"use client";

import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isIOS } from "@/components/app/install";
import { useFlash } from "@/components/app/notice";
import type { WorkbookSheet } from "@/lib/requests-workbook";

/** Downloads a workbook made in the browser from what the page already shows. */
export function ExportExcelButton({ fileName, sheets }: { /** Without its extension. */ fileName: string; sheets: () => WorkbookSheet[] }) {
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
    <Button variant="secondary" size="sm" isLoading={busy} onClick={download} leftIcon={<FileSpreadsheet className="size-4" aria-hidden />}>
      Exporter en Excel
    </Button>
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
