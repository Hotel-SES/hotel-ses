import { adminClient } from "./accounts_lib.mjs";
import { refreshDemoData } from "./demo_refresh_lib.mjs";

console.log("Demo data:");
await refreshDemoData(adminClient());
