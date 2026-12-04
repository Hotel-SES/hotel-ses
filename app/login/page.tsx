import { loadHotelIdentity } from "@/lib/server/hotel";
import { LoginForm } from "./LoginForm";

/** Sign-in, under the hotel's name and logo (read before anyone signs in). */
export default async function LoginPage() {
  return <LoginForm hotel={await loadHotelIdentity()} />;
}
