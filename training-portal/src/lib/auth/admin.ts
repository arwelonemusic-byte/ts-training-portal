import { NextResponse } from "next/server";
import { getSession, type SessionPayload } from "./session";
import { fetchGuildMemberByBot, mapRoleIdsToNames } from "./discord";

export interface AdminActor {
  userId: string;
  displayName: string;
  isDevMock?: boolean;
}

const roleKey = (r: string) => r.toLowerCase().replace(/[\s_-]+/g, "");

function parseList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function getAdminIds(): string[] {
  return parseList(process.env.ADMIN_IDS ?? process.env.HUB_ADMIN_IDS);
}

/** Role names, or Discord role IDs (any role, not only those in DISCORD_ROLE_MAP). */
function getAdminRoles(): string[] {
  return parseList(process.env.ADMIN_ROLES ?? process.env.HUB_ADMIN_ROLES);
}

const isRoleId = (entry: string) => /^\d{17,20}$/.test(entry);

/**
 * `roles` are the member's role names (from DISCORD_ROLE_MAP); `roleIds` are
 * their raw Discord role IDs, needed for ADMIN_ROLES entries given as IDs.
 */
export function isAdminCheck(userId: string, roles: string[], roleIds: string[] = []): boolean {
  const adminIds = getAdminIds();
  if (adminIds.includes(userId)) return true;

  const adminRoles = getAdminRoles();
  if (adminRoles.length === 0) return false;

  return adminRoles.some((entry) =>
    isRoleId(entry)
      ? roleIds.includes(entry)
      : roles.some((r) => roleKey(entry) === roleKey(r)),
  );
}

function isDevMockAllowed(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_MOCK_MODE === "true"
  );
}

async function safeGetSession(): Promise<SessionPayload | null> {
  try {
    return await getSession();
  } catch {
    return null;
  }
}

export async function getAdminActor(): Promise<AdminActor | null> {
  const session = await safeGetSession();
  if (session) {
    let roles = session.roles ?? [];
    let roleIds: string[] = [];
    // Roles are checked live, so taking a role away in Discord takes effect
    // on the next request.
    if (!isAdminCheck(session.userId, roles) && getAdminRoles().length > 0) {
      const guildId = process.env.DISCORD_GUILD_ID;
      if (guildId && process.env.DISCORD_BOT_TOKEN) {
        try {
          const member = await fetchGuildMemberByBot(session.userId, guildId);
          roleIds = member.roles;
          roles = mapRoleIdsToNames(member.roles);
        } catch {
          // Fall back to session roles
        }
      }
    }
    if (!isAdminCheck(session.userId, roles, roleIds)) {
      return null;
    }
    return {
      userId: session.userId,
      displayName: session.displayName || session.username,
    };
  }

  if (isDevMockAllowed()) {
    return {
      userId: "mock",
      displayName: "Админ (Dev)",
      isDevMock: true,
    };
  }

  return null;
}

export async function requireAdmin(): Promise<
  { actor: AdminActor } | { error: NextResponse }
> {
  const actor = await getAdminActor();
  if (actor) {
    return { actor };
  }

  const session = await safeGetSession();
  if (!session) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  return {
    error: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
  };
}
