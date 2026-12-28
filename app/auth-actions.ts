"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { authEmail, normalizeUsername, passwordProblem, temporaryPasswordExpired } from "@/lib/accounts";
import { isRole } from "@/lib/roles";
import { afterSignIn, homeFor, PASSWORD_PATH } from "@/lib/routes";
import { db, record } from "@/lib/server/actions-kit";
import { getSession } from "@/lib/server/session";
import { createAdminClient } from "@/utils/supabase/admin";

export type FormState = { error: string } | null;

const WRONG_CREDENTIALS = "Identifiant ou mot de passe incorrect.";

export async function signInWithForm(_prev: FormState, formData: FormData): Promise<FormState> {
  const username = normalizeUsername(String(formData.get("username") ?? ""));
  const password = String(formData.get("password") ?? "");
  if (!username || !password) return { error: "Saisissez votre identifiant et votre mot de passe." };

  const supabase = await db();
  const { data, error } = await supabase.auth.signInWithPassword({ email: authEmail(username), password });
  if (error || !data.user) {
    if (error?.code !== "user_banned") return { error: WRONG_CREDENTIALS };
    const { data: waiting } = await createAdminClient().from("staff").select("id").eq("username", username).not("approval_requested_at", "is", null).maybeSingle();
    return { error: waiting ? "Ce compte attend la validation des RH." : "Ce compte est désactivé. Contactez l’administrateur." };
  }
  const app = data.user.app_metadata ?? {};
  if (!isRole(app.role)) {
    await supabase.auth.signOut();
    return { error: "Ce compte n’a accès à aucun espace. Contactez l’administrateur." };
  }
  if (app.must_change_password === true && temporaryPasswordExpired(app.temporary_password_expires_at)) {
    await supabase.auth.signOut();
    return { error: "Ce mot de passe temporaire a expiré. Demandez-en un nouveau au responsable informatique." };
  }
  revalidatePath("/", "layout");
  redirect(app.must_change_password === true ? PASSWORD_PATH : (afterSignIn(formData.get("next")) ?? "/"));
}

export async function signOut() {
  const supabase = await db();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  return { success: true as const };
}

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getSession();
  if (!session) redirect("/login");

  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  const problem = passwordProblem(next);
  if (problem) return { error: problem };
  if (next !== confirm) return { error: "Les deux mots de passe ne correspondent pas." };

  const supabase = await db();
  if (!session.mustChangePassword) {
    if (!current) return { error: "Saisissez votre mot de passe actuel." };
    if (current === next) return { error: "Choisissez un mot de passe différent de l’actuel." };
    const { error } = await supabase.auth.signInWithPassword({ email: authEmail(session.username), password: current });
    if (error) return { error: "Mot de passe actuel incorrect." };
  }

  const { error: updateError } = await supabase.auth.updateUser({ password: next });
  if (updateError) {
    console.error("Failed to change password:", updateError);
    return { error: updateError.code === "same_password" ? "Choisissez un mot de passe différent de l’actuel." : "Impossible de changer le mot de passe." };
  }

  if (session.mustChangePassword) {
    const admin = createAdminClient();
    const { data: user, error: readError } = await admin.auth.admin.getUserById(session.userId);
    if (readError || !user.user) return { error: "Mot de passe changé, mais le compte n’a pas pu être mis à jour." };
    await admin.auth.admin.updateUserById(session.userId, { app_metadata: { ...user.user.app_metadata, must_change_password: false, temporary_password_expires_at: null } });
    await admin.from("staff").update({ must_change_password: false }).eq("user_id", session.userId);
    await supabase.auth.refreshSession();
  }

  await record("account.password_change");
  revalidatePath("/", "layout");
  redirect(homeFor(session.rights));
}
