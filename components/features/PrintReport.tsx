"use client";

import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { formatWallDate, hotelParts, pad2 } from "@/lib/datetime";
import { PRINTING } from "@/lib/theme";

export function usePrintReport(fileName: string): string | null {
  const [exportedAt, setExportedAt] = useState<string | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    let title = "";
    const before = () => {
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
