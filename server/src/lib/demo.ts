import { env } from "../config/env";

/**
 * Whether a session belongs to the shared demo reader. Centralised so the unconfigured case
 * cannot be got wrong twice: `DEMO_USER_EMAIL` defaults to empty, and an empty address must
 * never match the empty string a provider could hand back.
 */
export function isDemoUser(email: string | undefined): boolean {
  return !!env.DEMO_USER_EMAIL && email === env.DEMO_USER_EMAIL;
}
