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

function getAdminRoles(): string[] {
  return parseList(process.env.ADMIN_ROLES ?? process.env.HUB_ADMIN_ROLES);
}

export function isAdminCheck(userId: string, roles: string[]): boolean {
  const adminIds = getAdminIds();
  if (adminIds.includes(userId)) return true;

  const adminRoles = getAdminRoles();
  if (adminRoles.length === 0) return false;

  return roles.some((r) => adminRoles.some((t) => roleKey(t) === roleKey(r)));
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
    if (!isAdminCheck(session.userId, roles) && getAdminRoles().length > 0) {
      const guildId = process.env.DISCORD_GUILD_ID;
      if (guildId && process.env.DISCORD_BOT_TOKEN) {
        try {
          const member = await fetchGuildMemberByBot(session.userId, guildId);
          roles = mapRoleIdsToNames(member.roles);
        } catch {
          // Fall back to session roles
        }
      }
    }
    if (!isAdminCheck(session.userId, roles)) {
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
