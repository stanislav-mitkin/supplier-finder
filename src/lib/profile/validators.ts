import { parsePhoneNumberFromString } from "libphonenumber-js";

/** Normalizes a phone to E.164 (Russia by default) or returns null if invalid. */
export function normalizePhone(raw: string): string | null {
  const phone = parsePhoneNumberFromString(raw.trim(), "RU");
  return phone && phone.isValid() ? phone.number : null;
}

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().replace(/^mailto:/i, "").toLowerCase();
  return EMAIL_RE.test(email) ? email : null;
}

const INN10_WEIGHTS = [2, 4, 10, 3, 5, 9, 4, 6, 8];
const INN12_WEIGHTS_1 = [7, 2, 4, 10, 3, 5, 9, 4, 6, 8];
const INN12_WEIGHTS_2 = [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8];

function checksum(digits: number[], weights: number[]): number {
  return (weights.reduce((sum, w, i) => sum + w * digits[i], 0) % 11) % 10;
}

/** Validates a Russian INN (10 digits for companies, 12 for individuals). */
export function normalizeInn(raw: string): string | null {
  const inn = raw.replace(/\D/g, "");
  const d = [...inn].map(Number);
  if (inn.length === 10) return checksum(d, INN10_WEIGHTS) === d[9] ? inn : null;
  if (inn.length === 12) {
    return checksum(d, INN12_WEIGHTS_1) === d[10] && checksum(d, INN12_WEIGHTS_2) === d[11] ? inn : null;
  }
  return null;
}
