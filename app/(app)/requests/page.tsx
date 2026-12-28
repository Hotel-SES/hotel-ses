import type { Metadata } from "next";
import { RequestsPage } from "./RequestsPage";
import { ALL_KINDS } from "@/lib/request-kinds";

export const metadata: Metadata = { title: ALL_KINDS };

/** The three types together: where the dashboard and the analyses lead. */
export default function Page() {
  return <RequestsPage />;
}
