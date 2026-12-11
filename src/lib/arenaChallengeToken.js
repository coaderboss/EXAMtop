// src/lib/arenaChallengeToken.js
/**
 * Server-Only AES-256-GCM Sealed Challenge Tokens for Practice Arena
 * Prevents pre-answer solution leaks in DevTools Network tab, cross-user replays,
 * and client XP spoofing while remaining 100% stateless across serverless cold starts.
 */
import crypto from "node:crypto";

const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

function deriveKeyBytes() {
  const rawSecret =
    process.env.ARENA_HMAC_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY ||
    process.env.GEMINI_API_KEY;
  if (!rawSecret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Arena challenge encryption secret is unconfigured in production.",
      );
    }
    return crypto
      .createHash("sha256")
      .update("examitop_arena_dev_only_fallback_key")
      .digest();
  }
  return crypto.createHash("sha256").update(String(rawSecret)).digest();
}

export function generateChallengeId() {
  return crypto.randomBytes(12).toString("hex");
}

/**
 * Encrypts & authenticates a Practice Arena answer key into an opaque token bound to `uid`.
 */
export function sealArenaChallenge({
  cid,
  uid,
  mode = "ai",
  difficulty = "standard",
  correctIndex,
  solution = "",
}) {
  const challengeId = String(cid || generateChallengeId());
  const cleanUid = String(uid || "").trim();
  if (!cleanUid) {
    throw new Error("Cannot seal challenge without authenticated UID.");
  }
  const safeCorrect = Number(correctIndex);
  if (!Number.isInteger(safeCorrect) || safeCorrect < 0 || safeCorrect > 3) {
    throw new Error("Invalid correctIndex for challenge seal.");
  }

  const payload = JSON.stringify({
    cid: challengeId,
    uid: cleanUid,
    mode: String(mode || "ai"),
    diff: String(difficulty || "standard"),
    ans: safeCorrect,
    sol: String(solution || "").slice(0, 5000),
    exp: Date.now() + TOKEN_TTL_MS,
  });

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveKeyBytes(), iv);
  const encrypted = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    challengeId,
    challengeToken: [
      iv.toString("base64url"),
      tag.toString("base64url"),
      encrypted.toString("base64url"),
    ].join("."),
  };
}

/**
 * Verifies AES-GCM auth tag, expiry, and `uid` ownership, returning decrypted answer payload.
 */
export function openArenaChallenge(challengeToken, expectedUid) {
  const raw = String(challengeToken || "").trim();
  const parts = raw.split(".");
  if (parts.length !== 3) {
    return { valid: false, error: "Malformed challenge token." };
  }

  try {
    const iv = Buffer.from(parts[0], "base64url");
    const tag = Buffer.from(parts[1], "base64url");
    const ciphertext = Buffer.from(parts[2], "base64url");

    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
      return { valid: false, error: "Invalid challenge envelope." };
    }

    const decipher = crypto.createDecipheriv("aes-256-gcm", deriveKeyBytes(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(decrypted);

    if (!parsed || typeof parsed !== "object") {
      return { valid: false, error: "Invalid challenge payload." };
    }
    if (String(parsed.uid) !== String(expectedUid || "")) {
      return { valid: false, error: "Challenge token does not belong to current user." };
    }
    if (!Number.isFinite(parsed.exp) || Date.now() > parsed.exp) {
      return { valid: false, error: "Challenge expired. Draw a fresh problem." };
    }
    if (!Number.isInteger(parsed.ans) || parsed.ans < 0 || parsed.ans > 3) {
      return { valid: false, error: "Corrupted answer key." };
    }

    return {
      valid: true,
      challengeId: String(parsed.cid),
      mode: String(parsed.mode || "ai"),
      difficulty: String(parsed.diff || "standard"),
      correctIndex: parsed.ans,
      solution: String(parsed.sol || ""),
    };
  } catch {
    return { valid: false, error: "Challenge verification failed." };
  }
}
