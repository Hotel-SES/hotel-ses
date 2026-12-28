export type InstallState =
  | "none"
  | "prompt"
  | "ios"
  | "menu";

export function installState(device: { installed: boolean; ios: boolean; offered: boolean; declined: boolean }): InstallState {
  if (device.installed) return "none";
  if (device.ios) return "ios";
  if (device.offered) return "prompt";
  return device.declined ? "menu" : "none";
}
