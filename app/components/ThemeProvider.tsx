"use client";

import { useEffect, type ReactNode } from "react";
import { MotionConfig } from "framer-motion";
import { watchTheme } from "@/lib/theme";

export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => watchTheme(), []);
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
