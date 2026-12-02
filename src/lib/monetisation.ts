import { publicEnv } from "@/lib/env";

/** Whether paid memberships are switched on. The free launch keeps this off (see docs/monetisation.md). */
export function isMonetisationEnabled(): boolean {
  return publicEnv.NEXT_PUBLIC_MONETISATION_ENABLED;
}
