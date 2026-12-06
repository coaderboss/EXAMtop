export const PASSWORD_MIN_LEN = 8;
export const PASSWORD_MAX_LEN = 25;

export function evaluatePasswordPolicy(password) {
  const raw = typeof password === "string" ? password : "";
  const lengthValid = raw.length >= PASSWORD_MIN_LEN && raw.length <= PASSWORD_MAX_LEN;
  const hasUpper = /[A-Z]/.test(raw);
  const hasLower = /[a-z]/.test(raw);
  const hasNumber = /[0-9]/.test(raw);
  const hasSymbol = /[^A-Za-z0-9\s]/.test(raw);
  const noWhitespace = raw.length > 0 && !/\s/.test(raw);

  const checksPassed = [
    lengthValid,
    hasUpper,
    hasLower,
    hasNumber,
    hasSymbol,
  ].filter(Boolean).length;

  const ok = lengthValid && hasUpper && hasLower && hasNumber && hasSymbol && noWhitespace;

  let strengthLabel = "Empty";
  if (raw.length > 0) {
    if (!noWhitespace) {
      strengthLabel = "Invalid (spaces)";
    } else if (raw.length > PASSWORD_MAX_LEN) {
      strengthLabel = `Too long (max ${PASSWORD_MAX_LEN})`;
    } else if (ok && raw.length >= 12) {
      strengthLabel = "Very Strong";
    } else if (ok) {
      strengthLabel = "Strong";
    } else if (checksPassed >= 3) {
      strengthLabel = "Fair";
    } else {
      strengthLabel = "Weak";
    }
  }

  let error = "";
  if (raw.length === 0) {
    error = "Password is required.";
  } else if (/\s/.test(raw)) {
    error = "Password cannot contain spaces.";
  } else if (raw.length < PASSWORD_MIN_LEN) {
    error = `Password must be at least ${PASSWORD_MIN_LEN} characters.`;
  } else if (raw.length > PASSWORD_MAX_LEN) {
    error = `Password cannot exceed ${PASSWORD_MAX_LEN} characters.`;
  } else if (!hasUpper) {
    error = "Include at least one uppercase letter (A-Z).";
  } else if (!hasLower) {
    error = "Include at least one lowercase letter (a-z).";
  } else if (!hasNumber) {
    error = "Include at least one number (0-9).";
  } else if (!hasSymbol) {
    error = "Include at least one special symbol (e.g. !@#$%^&*).";
  }

  return {
    ok,
    length: raw.length,
    minLen: PASSWORD_MIN_LEN,
    maxLen: PASSWORD_MAX_LEN,
    lengthValid,
    hasUpper,
    hasLower,
    hasNumber,
    hasSymbol,
    noWhitespace,
    score: ok ? (raw.length >= 12 ? 5 : 4) : Math.min(3, checksPassed),
    strengthLabel,
    error,
  };
}
