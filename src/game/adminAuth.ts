import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

export interface AdminTokenPayload {
  role: 'admin';
  iat: number;
  exp: number;
  jti: string;
}

const DEFAULT_TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

export function hashPasscode(passcode: string, saltHex?: string): string {
  const salt = saltHex ?? randomBytes(16).toString('hex');
  const derived = scryptSync(passcode, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export function verifyPasscode(passcode: string, storedHash: string): boolean {
  if (!passcode || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = scryptSync(passcode, salt, expectedBuf.length, {
      N: 16384,
      r: 8,
      p: 1,
    });
    if (actualBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function verifyPlainPasscodeTimingSafe(
  provided: string,
  expected: string,
): boolean {
  if (!provided || !expected) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64url');
}

function fromBase64Url(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

export function signAdminToken(
  secret: string,
  ttlMs: number = DEFAULT_TOKEN_TTL_MS,
  nowMs: number = Date.now(),
): { token: string; expiresAt: number; jti: string } {
  const jti = randomBytes(12).toString('hex');
  const expiresAt = nowMs + ttlMs;
  const payload: AdminTokenPayload = {
    role: 'admin',
    iat: nowMs,
    exp: expiresAt,
    jti,
  };
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const sig = createHmac('sha256', secret).update(payloadB64).digest();
  const sigB64 = toBase64Url(sig);
  return {
    token: `v1.${payloadB64}.${sigB64}`,
    expiresAt,
    jti,
  };
}

export function verifyAdminToken(
  token: string | null | undefined,
  secret: string,
  nowMs: number = Date.now(),
): { valid: boolean; payload?: AdminTokenPayload } {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return { valid: false };
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return { valid: false };

  try {
    const expectedSig = createHmac('sha256', secret).update(payloadB64).digest();
    const providedSig = fromBase64Url(sigB64);
    if (expectedSig.length !== providedSig.length) return { valid: false };
    if (!timingSafeEqual(expectedSig, providedSig)) return { valid: false };

    const rawJson = fromBase64Url(payloadB64).toString('utf8');
    const parsed = JSON.parse(rawJson) as Partial<AdminTokenPayload>;
    if (
      parsed.role !== 'admin' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.jti !== 'string' ||
      parsed.exp <= nowMs
    ) {
      return { valid: false };
    }
    return { valid: true, payload: parsed as AdminTokenPayload };
  } catch {
    return { valid: false };
  }
}
