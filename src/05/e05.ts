
import { createHmac, timingSafeEqual } from 'node:crypto';


const SECRET = process.env.LAB_URL_SECRET ?? 'dev-secret-change-me';

export interface TokenPayload {
  rid: string;
  uid: string;
  exp: number;
}

export type VerifyResult =
  | { ok: true; payload: TokenPayload }
  | { ok: false; reason: string };

export type CareTeam = Map<string, Set<string>>;

function sign(payloadB64: string): string {
  return createHmac('sha256', SECRET).update(payloadB64).digest('base64url');
}

export function generateToken(
  rid: string,
  uid: string,
  ttlSeconds: number,
  nowMs: number = Date.now(),
): string {
  const payload: TokenPayload = { rid, uid, exp: nowMs + ttlSeconds * 1000 };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${payloadB64}.${sign(payloadB64)}`;
}

export function verifyToken(
  token: string,
  requesterId: string,
  nowMs: number = Date.now(),
): VerifyResult {
  const parts = token.split('.');
  if (parts.length !== 2) return { ok: false, reason: 'malformed' };
  const payloadB64 = parts[0]!;
  const sig = parts[1]!;

  const got = Buffer.from(sig);
  const want = Buffer.from(sign(payloadB64));
  if (got.length !== want.length || !timingSafeEqual(got, want)) {
    return { ok: false, reason: 'bad-signature' };
  }

  let payload: TokenPayload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString()) as TokenPayload;
  } catch {
    return { ok: false, reason: 'bad-payload' };
  }

  if (payload.exp < nowMs) return { ok: false, reason: 'expired' };
  if (payload.uid !== requesterId) return { ok: false, reason: 'wrong-user' };
  return { ok: true, payload };
}

export function issueSignedUrl(
  careTeam: CareTeam,
  doctorId: string,
  labResultId: string,
  ttlSeconds: number = 300,
  nowMs: number = Date.now(),
): { ok: true; url: string } | { ok: false; reason: string } {
  const allowed = careTeam.get(doctorId);
  if (!allowed || !allowed.has(labResultId)) {
    return { ok: false, reason: 'not-in-care-team' };
  }
  const token = generateToken(labResultId, doctorId, ttlSeconds, nowMs);
  return { ok: true, url: `https://lab-cdn.medcare.local/r/${labResultId}?t=${token}` };
}

// ── Demo ───────────────────────────────────────────────────
if (import.meta.main) {
  const careTeam: CareTeam = new Map([
    ['dr.house', new Set(['xray-001'])],
    ['dr.wilson', new Set(['xray-002'])],
  ]);

  console.log('1) แพทย์เจ้าของเคสขอลิงก์:');
  const issued = issueSignedUrl(careTeam, 'dr.house', 'xray-001', 300);
  console.log('   ', issued);

  if (issued.ok) {
    const token = new URL(issued.url).searchParams.get('t')!;

    console.log('\n2) แพทย์คนเดิมเปิดลิงก์ →', verifyToken(token, 'dr.house'));

    console.log('\n3) ลิงก์หลุดไปคนนอก/แพทย์อื่นเปิด →', verifyToken(token, 'dr.wilson'));

    console.log(
      '\n4) ลิงก์หมดอายุ (จำลองเวลาในอนาคต) →',
      verifyToken(token, 'dr.house', Date.now() + 400_000),
    );

    const tampered = token.slice(0, -2) + 'xx';
    console.log('\n5) แก้ token (ปลอมลายเซ็น) →', verifyToken(tampered, 'dr.house'));
  }

  console.log(
    '\n6) แพทย์นอกทีมขอลิงก์ →',
    issueSignedUrl(careTeam, 'dr.wilson', 'xray-001'),
  );
}
