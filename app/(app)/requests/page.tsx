import type { Metadata } from "next";
import { RequestsPage } from "./RequestsPage";
import { ALL_KINDS } from "@/lib/request-kinds";

export const metadata: Metadata = { title: ALL_KINDS };

export default function Page() {
  return <RequestsPage />;
}
