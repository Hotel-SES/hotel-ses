import { loadHotelIdentity } from "@/lib/server/hotel";
import { afterSignIn } from "@/lib/routes";
import { LoginForm } from "./LoginForm";

/** Sign-in, under the hotel's name and logo (read before anyone signs in). */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; ended?: string }> }) {
  const { next, ended } = await searchParams;
  return <LoginForm hotel={await loadHotelIdentity()} next={afterSignIn(next)} ended={ended === "1"} />;
}
