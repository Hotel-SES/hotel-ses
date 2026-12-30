import { initBotId } from "botid/client/core";
import { GUEST_PATH } from "@/lib/checkin";

if (window.location.pathname.startsWith(GUEST_PATH)) initBotId({ protect: [{ path: `${GUEST_PATH}*`, method: "POST" }] });
