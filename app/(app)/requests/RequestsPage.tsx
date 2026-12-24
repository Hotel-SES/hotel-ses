import { requireRoute } from "@/lib/server/session";
import { REQUEST_KINDS, type RequestKind } from "@/lib/request-kinds";
import { loadHotelData } from "@/utils/loadHotelData";
import { RequestsClient } from "./RequestsClient";

/** The list of one type of request, or of all three (`kind` omitted). */
export async function RequestsPage({ kind }: { kind?: RequestKind }) {
  const session = await requireRoute(kind ? REQUEST_KINDS[kind].path : "/requests");
  const { reclamationsList, departmentsList } = await loadHotelData({ tickets: true, departments: true });
  return <RequestsClient role={session.role} kind={kind} tickets={reclamationsList} departments={departmentsList} />;
}
