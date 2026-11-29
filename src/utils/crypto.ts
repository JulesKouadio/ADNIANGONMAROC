/**
 * Hash a password using browser WebCrypto SHA-256 with fixed app domain salt.
 * Used for username/password authentication of Hôtes d'accueil.
 */
export async function hashPassword(plain: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`ad_niangon_maroc_v2::${plain}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Normalize a phone number so it serves as a reliable unique key for identifying a soul.
 */
export function normalizePhone(phone: string): string {
  return phone.replace(/[\s\-().+]/g, '').trim();
}

/**
 * Force numeric input and format cleanly as "xx xx xx xx xx" (10 digits max).
 */
export function formatPhone10Digits(input: string): string {
  const digits = input.replace(/\D/g, '').slice(0, 10);
  const parts: string[] = [];
  for (let i = 0; i < digits.length; i += 2) {
    parts.push(digits.slice(i, i + 2));
  }
  return parts.join(' ');
}

export function isValidPhone10Digits(input: string): boolean {
  return input.replace(/\D/g, '').length === 10;
}

export function isGeneratedNoPhone(phone: string): boolean {
  const norm = normalizePhone(phone);
  return norm.startsWith('000000') && norm.length === 10;
}

/**
 * Generate a unique provisional phone number formatted as "00 00 00 00 XX" (10 digits)
 * where XX corresponds to the sequential order of unreachable souls.
 */
export function generateNoPhoneCode(existingNormalizedPhones: string[]): string {
  const used = new Set(existingNormalizedPhones.map((p) => normalizePhone(p)));
  let order = 1;
  while (order < 9999) {
    const suffix = String(order).padStart(4, '0'); // 0001..9999 -> total 10 digits with 000000
    const raw = `000000${suffix}`;
    if (!used.has(raw)) {
      return formatPhone10Digits(raw);
    }
    order += 1;
  }
  return formatPhone10Digits(`000000${String(Date.now()).slice(-4)}`);
}
