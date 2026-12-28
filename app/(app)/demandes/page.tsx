import type { Metadata } from "next";
import { RequestsPage } from "../requests/RequestsPage";
import { REQUEST_KINDS } from "@/lib/request-kinds";

export const metadata: Metadata = { title: REQUEST_KINDS.demand.plural };

export default function Page() {
  return <RequestsPage kind="demand" />;
}
