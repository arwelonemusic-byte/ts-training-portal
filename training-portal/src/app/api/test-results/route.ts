import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getTestResultsForUser, upsertTestResult } from "@/lib/db";
import { sendTestPassedWebhook } from "@/lib/discord/webhook";
import { assignRolesToMember } from "@/lib/auth/discord";
import { getAdminActor } from "@/lib/auth/admin";
import type { RoleTier } from "@/data/training";
import { getManualByTestId, getMergedCatalog } from "@/lib/cms/store";
import { resultKey } from "@/lib/progress";
import { isAnswerCorrect, selectedKeysOf } from "@/lib/cms/testValidation";

/** Local dev without Discord: tests are graded but nothing is saved or sent. */
const IS_DEV_MOCK =
  process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_MOCK_MODE === "true";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const results = await getTestResultsForUser(session.userId);
    return NextResponse.json({ results });
  } catch (e) {
    console.error("Failed to fetch test results:", e);
    return NextResponse.json({ results: {} });
  }
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session && !IS_DEV_MOCK) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    testId?: unknown;
    answers?: unknown;
  } | null;
  const testId = typeof body?.testId === "string" ? body.testId : "";
  const answers =
    body?.answers && typeof body.answers === "object"
      ? (body.answers as Record<string, unknown>)
      : {};

  const manual = testId ? await getManualByTestId(testId) : null;
  if (!manual?.test || (manual.status === "draft" && !(await getAdminActor()))) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  const { questions, passThreshold } = manual.test;

  // Grade answers server-side
  const details = questions.map((q) => {
    const selectedKeys = selectedKeysOf(q, answers[String(q.id)]);
    const selectedTexts = q.options
      .filter((o) => selectedKeys.includes(o.key))
      .map((o) => o.text);
    return {
      questionId: q.id,
      question: q.question,
      multiple: q.multiple === true,
      selectedKeys,
      selectedTexts,
      isCorrect: isAnswerCorrect(q, selectedKeys),
    };
  });

  const score = details.filter((d) => d.isCorrect).length;
  const total = questions.length;
  const passed = score >= passThreshold;
  const response = {
    testId,
    title: manual.title,
    manualSlug: manual.slug,
    score,
    total,
    passed,
    details,
  };

  if (!session) {
    return NextResponse.json(response);
  }

  // Persist result (non-fatal — DB may not be configured yet)
  try {
    await upsertTestResult(session.userId, testId, score, total, passed);
  } catch (e) {
    console.error("Failed to persist test result:", e);
  }

  // Fire webhook if passed (fire-and-forget)
  if (passed) {
    // Determine if this test completes the entire tier
    let allTiers: RoleTier[] = [];
    try {
      const catalog = await getMergedCatalog({ includeDrafts: false });
      allTiers = catalog.tabs.flatMap((t) => t.tiers);
    } catch (e) {
      console.error("Failed to load catalog for tier completion:", e);
    }

    const tier = allTiers.find((t) => t.manuals.some((m) => m.testId === testId));

    let tierCompleted = false;
    if (tier) {
      // Get existing results to check if other tests in this tier are already passed
      let existingResults: Record<string, { passed: boolean }> = {};
      try {
        existingResults = await getTestResultsForUser(session.userId);
      } catch {
        // DB not available — assume not completed
      }
      // Only manuals that actually have a quiz count toward tier completion
      const testableManuals = tier.manuals.filter((m) => Boolean(m.testId));
      tierCompleted = testableManuals.every(
        (m) => m.testId === testId || existingResults[resultKey(m)]?.passed,
      );
    }

    // Check if user already has the role this tier grants (i.e. a refresh/revisit)
    const isRefresh = tier?.grantsRole
      ? session.roles.includes(tier.grantsRole)
      : false;

    // Auto-assign this tier's Discord roles via the bot (only tiers that opt in
    // via botRoles; SL/PL and extras stay manual). Failures are non-fatal and
    // fall back to the "granted by admin" messaging + no ✅ reaction.
    let rolesGranted = false;
    if (tierCompleted && !isRefresh && tier?.botRoles?.length) {
      const guildId = process.env.DISCORD_GUILD_ID;
      if (guildId) {
        try {
          rolesGranted = await assignRolesToMember(session.userId, guildId, tier.botRoles);
        } catch (e) {
          console.error("Failed to auto-assign roles:", e);
        }
      }
    }

    // Defer the webhook (message + ✅ reaction) via after() so it runs on the
    // platform's waitUntil rather than as untracked work after the response —
    // otherwise the serverless instance can freeze mid-flight and drop the
    // trailing reaction call (message posts, but the ✅ never lands).
    after(async () => {
      try {
        await sendTestPassedWebhook({
          userId: session.userId,
          username: session.displayName,
          testId,
          testTitle: manual.title,
          tierCompleted,
          tierTitle: tier?.title ?? testId,
          requiresInGameConfirmation: tier?.requiresInGameConfirmation ?? false,
          isRefresh,
          rolesGranted,
        });
      } catch (e) {
        console.error("Failed to send webhook:", e);
      }
    });
  }

  return NextResponse.json(response);
}
