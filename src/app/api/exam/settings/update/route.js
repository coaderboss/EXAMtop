// src/app/api/exam/settings/update/route.js
import { NextResponse } from "next/server";
import { adminDb } from "../../../../../lib/firebaseAdmin";
import { verifyTestOwnerOrAdmin } from "../../../../../lib/authGuard";
import { invalidateServerExamCache } from "../../../../../lib/serverExamCache";
import {
  toUtcIsoTimestamp,
  resolveCloseDateRaw,
  validateScheduleWindow,
} from "../../../../../lib/scheduleEngine";

export const dynamic = "force-dynamic";

function isValidKey(val) {
  return typeof val === "string" && val.length > 0 && !/[.#$[\]/]/.test(val);
}

export async function POST(req) {
  try {
    const body = await req.json().catch(() => null);
    const {
      testId,
      legacyKey,
      code,
      settings = {},
      questions,
    } = body || {};

    const cleanTestId = testId ? String(testId).trim() : "";
    const cleanLegacyKey = legacyKey ? String(legacyKey).trim() : "";

    if (!cleanTestId && !cleanLegacyKey) {
      return NextResponse.json(
        { success: false, message: "Missing testId or legacyKey." },
        { status: 400 },
      );
    }

    if (
      (cleanTestId && !isValidKey(cleanTestId)) ||
      (cleanLegacyKey && !isValidKey(cleanLegacyKey))
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid test identifier format." },
        { status: 400 },
      );
    }

    const authResult = await verifyTestOwnerOrAdmin(
      req,
      cleanTestId || cleanLegacyKey,
      cleanLegacyKey || cleanTestId,
    );
    if (!authResult.authorized) {
      return NextResponse.json(
        { success: false, message: authResult.message },
        { status: authResult.status },
      );
    }

    const targetId = cleanTestId || cleanLegacyKey;
    const metaSnap = await adminDb.ref(`tests_metadata/${targetId}`).once("value");
    const isSplitArch = metaSnap.exists();
    let existingRecord = isSplitArch ? metaSnap.val() || {} : null;
    const legacyTarget = cleanLegacyKey || cleanTestId;

    if (!isSplitArch) {
      const legacySnap = await adminDb.ref(`tests/${legacyTarget}`).once("value");
      if (!legacySnap.exists()) {
        return NextResponse.json(
          { success: false, message: "Exam record not found." },
          { status: 404 },
        );
      }
      existingRecord = legacySnap.val() || {};
    }

    // Build strictly validated settings patch
    const cleanPatch = {};

    if (settings.duration !== undefined) {
      const dur = Number(settings.duration);
      if (!Number.isFinite(dur) || dur < 1 || dur > 1440) {
        return NextResponse.json(
          { success: false, message: "Duration must be between 1 and 1440 minutes." },
          { status: 400 },
        );
      }
      cleanPatch.duration = Math.round(dur);
    }

    if (settings.negMarking !== undefined) {
      const neg = Number(settings.negMarking);
      if (!Number.isFinite(neg) || neg < 0 || neg > 100) {
        return NextResponse.json(
          { success: false, message: "Negative marking must be between 0 and 100." },
          { status: 400 },
        );
      }
      cleanPatch.negMarking = Number(neg.toFixed(2));
    }

    if (settings.resultVis !== undefined) {
      const allowedVis = new Set(["manual", "instant", "scheduled"]);
      const vis =
        settings.resultVis === "hidden" ? "manual" : String(settings.resultVis);
      if (!allowedVis.has(vis)) {
        return NextResponse.json(
          { success: false, message: "Invalid result visibility option." },
          { status: 400 },
        );
      }
      cleanPatch.resultVis = vis;
      if (vis === "scheduled") {
        const pubIso = toUtcIsoTimestamp(settings.resultPublishTime);
        if (!pubIso) {
          return NextResponse.json(
            {
              success: false,
              message: "Please provide a valid scheduled result publish date & time.",
            },
            { status: 400 },
          );
        }
        cleanPatch.resultPublishTime = pubIso;
      } else {
        cleanPatch.resultPublishTime = null;
      }
    }

    if (settings.radarVisible !== undefined) {
      cleanPatch.radarVisible = Boolean(settings.radarVisible);
    }
    if (settings.radarNote !== undefined) {
      cleanPatch.radarNote = String(settings.radarNote || "").slice(0, 140);
    }
    if (settings.openDate !== undefined || settings.closeDate !== undefined) {
      const mergedOpen =
        settings.openDate !== undefined
          ? settings.openDate
          : existingRecord?.openDate || "";
      const mergedClose =
        settings.closeDate !== undefined
          ? settings.closeDate
          : resolveCloseDateRaw(existingRecord);

      const winCheck = validateScheduleWindow({
        openDate: mergedOpen,
        closeDate: mergedClose,
        requireFutureClose: false,
      });
      if (!winCheck.valid) {
        return NextResponse.json(
          { success: false, message: winCheck.error },
          { status: 400 },
        );
      }
      if (settings.openDate !== undefined) {
        cleanPatch.openDate = winCheck.openIso;
      }
      if (settings.closeDate !== undefined) {
        cleanPatch.closeDate = winCheck.closeIso;
        cleanPatch.expiryDate = winCheck.closeIso;
      }
    }
    if (settings.directEntry !== undefined) {
      cleanPatch.directEntry = Boolean(settings.directEntry);
    }
    if (settings.isActive !== undefined) {
      cleanPatch.isActive = Boolean(settings.isActive);
    }
    if (settings.released !== undefined) {
      cleanPatch.released = Boolean(settings.released);
    }
    if (settings.ranksPublished !== undefined) {
      cleanPatch.ranksPublished = Boolean(settings.ranksPublished);
    }
    if (settings.scoreVis !== undefined) {
      const sv = String(settings.scoreVis);
      if (sv === "show" || sv === "hide") {
        cleanPatch.scoreVis = sv;
      }
    }

    // Passing / Qualification Cutoff Pipeline (Optional: "none" | "marks" | "percent")
    if (settings.passingMode !== undefined) {
      const mode = String(settings.passingMode);
      if (mode !== "none" && mode !== "marks" && mode !== "percent") {
        return NextResponse.json(
          { success: false, message: "Invalid passing cutoff mode." },
          { status: 400 },
        );
      }
      cleanPatch.passingMode = mode;
      if (mode === "none") {
        cleanPatch.passingValue = null;
      } else {
        const rawVal = settings.passingValue;
        const val =
          rawVal === "" || rawVal === null || rawVal === undefined
            ? NaN
            : Number(rawVal);
        if (!Number.isFinite(val)) {
          return NextResponse.json(
            { success: false, message: "Please provide a valid passing cutoff value." },
            { status: 400 },
          );
        }
        if (mode === "percent" && (val < 0 || val > 100)) {
          return NextResponse.json(
            { success: false, message: "Passing percentage must be between 0 and 100." },
            { status: 400 },
          );
        }
        cleanPatch.passingValue = Number(val.toFixed(2));
      }
    } else if (settings.passingValue !== undefined && settings.passingValue === null) {
      cleanPatch.passingMode = "none";
      cleanPatch.passingValue = null;
    }

    const hasQuestionsUpdate = Array.isArray(questions);
    if (hasQuestionsUpdate) {
      if (questions.length === 0 || questions.length > 500) {
        return NextResponse.json(
          { success: false, message: "Questions count must be between 1 and 500." },
          { status: 400 },
        );
      }
      cleanPatch.questionCount = questions.length;
    }

    if (Object.keys(cleanPatch).length === 0 && !hasQuestionsUpdate) {
      return NextResponse.json(
        { success: false, message: "No valid settings provided." },
        { status: 400 },
      );
    }

    let resolvedCode = code ? String(code).trim().toUpperCase() : "";

    const updates = {};
    if (isSplitArch) {
      if (!resolvedCode && existingRecord?.code) {
        resolvedCode = String(existingRecord.code).trim().toUpperCase();
      }
      for (const [k, v] of Object.entries(cleanPatch)) {
        updates[`tests_metadata/${targetId}/${k}`] = v;
      }
      if (hasQuestionsUpdate) {
        updates[`test_questions/${targetId}/questions`] = questions;
      }
    } else {
      if (!resolvedCode && existingRecord?.code) {
        resolvedCode = String(existingRecord.code).trim().toUpperCase();
      }
      for (const [k, v] of Object.entries(cleanPatch)) {
        updates[`tests/${legacyTarget}/${k}`] = v;
      }
      if (hasQuestionsUpdate) {
        updates[`tests/${legacyTarget}/questions`] = questions;
      }
    }

    await adminDb.ref().update(updates);

    // Invalidate all coalesced server caches for this exam
    invalidateServerExamCache(`eval_paper:${targetId}`);
    invalidateServerExamCache(`leaderboard_bundle:${targetId}`);
    if (resolvedCode) {
      invalidateServerExamCache(`fetch_code:${resolvedCode}`);
    }

    return NextResponse.json({
      success: true,
      updatedSettings: cleanPatch,
      isSplitArch,
    });
  } catch (error) {
    console.error("Examiner Settings Update API Error:", error);
    return NextResponse.json(
      { success: false, message: "Server Error updating settings." },
      { status: 500 },
    );
  }
}
