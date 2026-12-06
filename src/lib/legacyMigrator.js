// src/lib/legacyMigrator.js
/**
 * Pure Legacy Monolithic Test -> Phase-3 Split Migration Engine
 * Converts embedded `tests/{dbKey}` entries into lightweight `tests_metadata`,
 * `test_questions/{id}/questions`, and `test_submissions/{id}` without data loss.
 */
import { isValidFirebaseKey } from "./securityValidators.js";

function toCleanArray(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.filter((item) => item && typeof item === "object");
  if (typeof raw === "object") {
    return Object.entries(raw)
      .filter(([, v]) => v && typeof v === "object")
      .map(([k, v]) => ({ __fbKey: k, ...v }));
  }
  return [];
}

function makeRollKey(rollVal) {
  if (!rollVal) return null;
  const clean = encodeURIComponent(String(rollVal).trim().toLowerCase()).replace(
    /\./g,
    "_"
  );
  if (!clean || clean === "noroll" || !isValidFirebaseKey(clean)) return null;
  return clean;
}

/**
 * Strips any keys whose value is `undefined` so Firebase RTDB update() never rejects.
 */
export function stripUndefinedDeep(obj) {
  if (Array.isArray(obj)) {
    return obj.map((v) => (v === undefined ? null : stripUndefinedDeep(v)));
  }
  if (obj && typeof obj === "object") {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out;
  }
  return obj;
}

/**
 * Transforms a single legacy `tests/{dbKey}` object into split Phase-3 nodes.
 */
export function splitLegacyTestToPhase3(dbKey, legacyObj) {
  if (!legacyObj || typeof legacyObj !== "object") {
    return { isGhostStub: true, dbKey: String(dbKey) };
  }

  const hasCoreIdentity = Boolean(
    legacyObj.title ||
      legacyObj.name ||
      legacyObj.code ||
      legacyObj.creatorUid ||
      legacyObj.questions
  );
  if (!hasCoreIdentity) {
    return { isGhostStub: true, dbKey: String(dbKey) };
  }

  const testId = String(legacyObj.id || dbKey).trim();
  const questionsArr = toCleanArray(legacyObj.questions).map((q) => {
    const clone = { ...q };
    delete clone.__fbKey;
    return clone;
  });

  const rawSubs = toCleanArray(legacyObj.submissions);
  const submissionsMap = {};
  const scoreIndex = {};
  const rollIndex = {};

  rawSubs.forEach((sub, idx) => {
    const cleanSub = { ...sub };
    const origKey = cleanSub.__fbKey;
    delete cleanSub.__fbKey;

    const uidCandidate =
      cleanSub.uid &&
      cleanSub.uid !== "anonymous" &&
      isValidFirebaseKey(String(cleanSub.uid).trim())
        ? String(cleanSub.uid).trim()
        : origKey && isValidFirebaseKey(String(origKey).trim())
        ? String(origKey).trim()
        : `legacy_${idx}`;

    let finalSubKey = uidCandidate;
    if (submissionsMap[finalSubKey]) {
      finalSubKey = isValidFirebaseKey(`${uidCandidate}_${idx}`)
        ? `${uidCandidate}_${idx}`
        : `legacy_${idx}`;
    }

    const numericScore = Number(cleanSub.score || 0);
    submissionsMap[finalSubKey] = {
      ...cleanSub,
      uid: cleanSub.uid || finalSubKey,
      studentUid: cleanSub.studentUid || cleanSub.uid || finalSubKey,
      isPublished:
        cleanSub.isPublished !== undefined
          ? Boolean(cleanSub.isPublished)
          : Boolean(legacyObj.released),
    };
    scoreIndex[finalSubKey] = Number.isFinite(numericScore)
      ? Number(numericScore.toFixed(2))
      : 0;

    const rKey = makeRollKey(cleanSub.roll || cleanSub.rollNo);
    if (rKey && !rollIndex[rKey]) {
      rollIndex[rKey] = finalSubKey;
    }
  });

  const metadata = {};
  for (const [k, v] of Object.entries(legacyObj)) {
    if (k === "questions" || k === "submissions" || v === undefined) continue;
    metadata[k] = v;
  }

  metadata.id = testId;
  metadata.title = String(legacyObj.title || legacyObj.name || "Untitled Assessment");
  metadata.code = String(legacyObj.code || legacyObj.examCode || testId).toUpperCase();
  metadata.isPhase3 = true;
  metadata.migratedFromLegacyKey = String(dbKey);
  metadata.questionCount = questionsArr.length;
  metadata.submissionCount = Object.keys(submissionsMap).length;
  if (metadata.radarVisible === undefined) {
    metadata.radarVisible = Boolean(legacyObj.radarActive === true);
  }

  return {
    isGhostStub: false,
    dbKey: String(dbKey),
    testId,
    metadata: stripUndefinedDeep(metadata),
    questions: stripUndefinedDeep(questionsArr),
    submissionsMap: stripUndefinedDeep(submissionsMap),
    scoreIndex,
    rollIndex,
  };
}

/**
 * Builds a deterministic, collision-safe migration plan from live RTDB snapshots.
 */
export function buildLegacyMigrationPlan({
  rawTestsVal = {},
  existingMetaVal = {},
  existingQuestionsVal = {},
  existingSubsVal = {},
} = {}) {
  const migrations = [];
  const ghostKeys = [];
  const alreadySplitKeys = [];

  for (const [dbKey, val] of Object.entries(rawTestsVal || {})) {
    const split = splitLegacyTestToPhase3(dbKey, val);
    if (split.isGhostStub) {
      ghostKeys.push({
        dbKey: String(dbKey),
        alreadyInMeta: Boolean(existingMetaVal?.[String(dbKey)]),
      });
      continue;
    }

    const { testId } = split;
    const metaAlreadyExists = Boolean(existingMetaVal?.[testId]);
    const questionsAlreadyExist = Boolean(
      existingQuestionsVal?.[testId]?.questions?.length
    );
    const existingSubMap = existingSubsVal?.[testId]?.submissions || {};
    const subsAlreadyExist = Object.keys(existingSubMap).length > 0;

    // If completely mirrored & already in split nodes with >= questions & subs, mark safe retire
    if (
      metaAlreadyExists &&
      questionsAlreadyExist &&
      (split.metadata.submissionCount === 0 || subsAlreadyExist)
    ) {
      alreadySplitKeys.push({ dbKey: String(dbKey), testId });
      continue;
    }

    migrations.push({
      ...split,
      preserveExistingMeta: metaAlreadyExists,
      preserveExistingQuestions: questionsAlreadyExist,
      mergeSubmissions: subsAlreadyExist,
    });
  }

  const totals = migrations.reduce(
    (acc, m) => {
      acc.tests += 1;
      acc.questions += m.questions.length;
      acc.submissions += Object.keys(m.submissionsMap).length;
      return acc;
    },
    { tests: 0, questions: 0, submissions: 0 }
  );

  return {
    migrations,
    ghostKeys,
    alreadySplitKeys,
    totals,
  };
}

/**
 * Verifies post-write integrity BEFORE retiring legacy `tests/{dbKey}` entries.
 * Throws descriptive errors if any question or submission count is missing.
 */
export function verifyMigratedIntegrity(
  plan,
  { afterMetaVal = {}, afterQuestionsVal = {}, afterSubsVal = {} } = {}
) {
  const verifiedRetireKeys = [];

  for (const item of plan.migrations || []) {
    const meta = afterMetaVal[item.testId];
    if (!meta || !meta.id) {
      throw new Error(`Missing tests_metadata/${item.testId} after write.`);
    }

    const qNode = afterQuestionsVal[item.testId];
    const actualQCount = Array.isArray(qNode?.questions)
      ? qNode.questions.filter(Boolean).length
      : qNode?.questions && typeof qNode.questions === "object"
      ? Object.keys(qNode.questions).length
      : 0;

    if (actualQCount < item.questions.length) {
      throw new Error(
        `Question count mismatch on ${item.testId}: expected >= ${item.questions.length}, got ${actualQCount}`
      );
    }

    const expectedSubCount = Object.keys(item.submissionsMap).length;
    const actualSubMap = afterSubsVal[item.testId]?.submissions || {};
    const actualSubCount = Array.isArray(actualSubMap)
      ? actualSubMap.filter(Boolean).length
      : Object.keys(actualSubMap).length;

    if (actualSubCount < expectedSubCount) {
      throw new Error(
        `Submission count mismatch on ${item.testId}: expected >= ${expectedSubCount}, got ${actualSubCount}`
      );
    }

    verifiedRetireKeys.push(item.dbKey);
  }

  for (const g of plan.ghostKeys || []) {
    verifiedRetireKeys.push(g.dbKey);
  }
  for (const s of plan.alreadySplitKeys || []) {
    verifiedRetireKeys.push(s.dbKey);
  }

  return Array.from(new Set(verifiedRetireKeys));
}
