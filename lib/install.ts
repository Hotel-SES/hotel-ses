/** How this device can install the app. */
export type InstallState =
  | "none" // already installed, or this browser cannot
  | "prompt" // the browser offers it: one button
  | "ios" // iPhone / iPad: by hand, from Safari's share menu
  | "menu"; // its prompt was declined: the browser's own menu still installs it

export function installState(device: { installed: boolean; ios: boolean; offered: boolean; declined: boolean }): InstallState {
  if (device.installed) return "none";
  if (device.ios) return "ios";
  if (device.offered) return "prompt";
  return device.declined ? "menu" : "none";
}
