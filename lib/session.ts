"use client";

import { signOut } from "@/app/auth-actions";

export async function signOutToLogin(): Promise<void> {
  try {
    await signOut();
  } catch (err) {
    console.warn("Sign-out request failed.", err);
  }
  window.location.assign("/login");
}
