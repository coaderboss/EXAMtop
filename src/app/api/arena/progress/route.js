// src/app/api/arena/progress/route.js
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  verifyCaller,
  extractClientIp,
  isValidFirebaseKey,
} from "@/lib/authGuard";
import { SlidingWindowRateLimiter } from "@/lib/authBootstrapEngine";
import {
  MAX_ARENA_BOOKMARKS,
  computeArenaRank,
  normalizeArenaProfile,
} from "@/lib/arenaEngine";

export const dynamic = "force-dynamic";

const progressLimiter = new SlidingWindowRateLimiter({ maxKeys: 2048 });

function sanitizeBookmarkInput(raw, existingId) {
  if (!raw || typeof raw !== "object") return null;
  const question = String(raw.question || "").trim().slice(0, 3500);
  if (!question) return null;

  const options = Array.isArray(raw.options)
    ? raw.options.slice(0, 4).map((o) => String(o ?? "").trim().slice(0, 1000))
    : [];
  const correctIndex = Number(raw.correctIndex);
  const safeCorrect =
    Number.isInteger(correctIndex) && correctIndex >= 0 && correctIndex <= 3
      ? correctIndex
      : 0;

  return {
    id: String(raw.id || existingId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64),
    examTarget: String(raw.examTarget || "Practice").trim().slice(0, 48),
    subject: String(raw.subject || "General").trim().slice(0, 48),
    chapter: String(raw.chapter || "").trim().slice(0, 100),
    question,
    options,
    correctIndex: safeCorrect,
    solution: String(raw.solution || "").trim().slice(0, 4000),
    savedAt: new Date().toISOString(),
  };
}

export async function POST(req) {
  try {
    const authCheck = await verifyCaller(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.message || "Unauthorized access blocked" },
        { status: authCheck.status || 401 },
      );
    }

    if (!adminDb) {
      return NextResponse.json(
        { error: "Database service unavailable." },
        { status: 500 },
      );
    }

    const callerUid = String(authCheck.callerUid || "").trim();
    if (!isValidFirebaseKey(callerUid)) {
      return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
    }

    const rate = progressLimiter.consume(
      `prog:${callerUid}:${extractClientIp(req)}`,
      { maxRequests: 45, windowMs: 60_000 },
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many progress requests. Please wait." },
        { status: 429 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "get").trim();
    const profileRef = adminDb.ref(`arena_profiles/${callerUid}`);

    if (action === "get") {
      const snap = await profileRef.once("value");
      const raw = snap.exists() ? snap.val() || {} : {};
      const profile = normalizeArenaProfile(raw);
      const rank = computeArenaRank(profile.xp);
      const bookmarks = Array.isArray(raw.bookmarks) ? raw.bookmarks.filter(Boolean) : [];

      return NextResponse.json({
        success: true,
        profile,
        rank,
        bookmarks,
      });
    }

    if (action === "record_sprint") {
      const sprintScore = Math.floor(Number(body?.sprintScore) || 0);
      if (sprintScore < 0 || sprintScore > 200) {
        return NextResponse.json(
          { error: "Invalid sprint score." },
          { status: 400 },
        );
      }

      let updated = null;
      await profileRef.transaction((current) => {
        const existing = current && typeof current === "object" ? current : {};
        const prevBest = Math.max(0, Math.floor(Number(existing.sprintBestScore) || 0));
        const nextBest = Math.max(prevBest, sprintScore);
        updated = {
          ...existing,
          ...normalizeArenaProfile(existing),
          sprintBestScore: nextBest,
          updatedAt: new Date().toISOString(),
        };
        return updated;
      });

      const profile = normalizeArenaProfile(updated);
      return NextResponse.json({
        success: true,
        profile,
        rank: computeArenaRank(profile.xp),
      });
    }

    if (action === "bookmark_add") {
      const cleanItem = sanitizeBookmarkInput(body?.bookmark, `bm_${Date.now()}`);
      if (!cleanItem) {
        return NextResponse.json(
          { error: "Invalid bookmark payload." },
          { status: 400 },
        );
      }

      let nextBookmarks = [];
      await profileRef.transaction((current) => {
        const existing = current && typeof current === "object" ? current : {};
        const list = Array.isArray(existing.bookmarks) ? existing.bookmarks.filter(Boolean) : [];
        const filtered = list.filter((b) => b.id !== cleanItem.id && b.question !== cleanItem.question);
        nextBookmarks = [cleanItem, ...filtered].slice(0, MAX_ARENA_BOOKMARKS);
        return {
          ...existing,
          ...normalizeArenaProfile(existing),
          bookmarks: nextBookmarks,
        };
      });

      return NextResponse.json({ success: true, bookmarks: nextBookmarks });
    }

    if (action === "bookmark_remove") {
      const targetId = String(body?.bookmarkId || "").trim();
      if (!targetId) {
        return NextResponse.json({ error: "Missing bookmarkId." }, { status: 400 });
      }

      let nextBookmarks = [];
      await profileRef.transaction((current) => {
        const existing = current && typeof current === "object" ? current : {};
        const list = Array.isArray(existing.bookmarks) ? existing.bookmarks.filter(Boolean) : [];
        nextBookmarks = list.filter((b) => b.id !== targetId);
        return {
          ...existing,
          bookmarks: nextBookmarks,
        };
      });

      return NextResponse.json({ success: true, bookmarks: nextBookmarks });
    }

    return NextResponse.json(
      { error: "Unsupported progress action." },
      { status: 400 },
    );
  } catch (error) {
    console.error("Arena Progress API error:", error);
    return NextResponse.json(
      { error: "Failed to sync arena progress." },
      { status: 500 },
    );
  }
}
