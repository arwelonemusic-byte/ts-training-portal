import type { Manual, RoleTier } from "@/data/training";

export type TierStatus = "locked" | "available" | "completed";

/** Test results are stored under the test's id, not the article's slug. */
export function resultKey(manual: Manual): string {
  return manual.testId ?? manual.id;
}

/**
 * A card is locked until the player has every required role. It counts as
 * passed when the player already holds the role it stands for, or has passed
 * every test in it.
 */
export function getTierStatus(
  tier: RoleTier,
  roles: string[],
  results: Record<string, { passed: boolean }>,
): TierStatus {
  if (!tier.requiredRoles.every((role) => roles.includes(role))) return "locked";
  if (tier.grantsRole && roles.includes(tier.grantsRole)) return "completed";

  const testable = tier.manuals.filter((m) => Boolean(m.testId));
  if (testable.length === 0) return "available";
  return testable.every((m) => results[resultKey(m)]?.passed) ? "completed" : "available";
}
