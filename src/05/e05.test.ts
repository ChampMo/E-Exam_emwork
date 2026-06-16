// src/05/e05.test.ts
// ชุดเทสต์ข้อ 5: Signed URL สำหรับเข้าถึงผล Lab อย่างปลอดภัย (PDPA)
// รันด้วย:  npx tsx --test src/05/e05.test.ts   หรือ  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateToken,
  verifyToken,
  issueSignedUrl,
  type CareTeam,
} from './e05.js';

const NOW = 1_000_000_000_000; // เวลาอ้างอิงคงที่ (epoch ms)

// ── หมวด A: token ปกติ ─────────────────────────────────────
test('A1 แพทย์เจ้าของสิทธิ์เปิด token ของตัวเอง → ผ่าน', () => {
  const token = generateToken('xray-1', 'dr.a', 300, NOW);
  const res = verifyToken(token, 'dr.a', NOW + 1000);
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.payload.rid, 'xray-1');
});

// ── หมวด B: กันลิงก์หลุด/หมดอายุ/ปลอม ──────────────────────
test('B1 ลิงก์หลุดให้แพทย์อื่นเปิด → ถูกปฏิเสธ (wrong-user)', () => {
  const token = generateToken('xray-1', 'dr.a', 300, NOW);
  const res = verifyToken(token, 'dr.b', NOW + 1000); // คนละคน
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.reason, 'wrong-user');
});

test('B2 token หมดอายุ → ถูกปฏิเสธ (expired)', () => {
  const token = generateToken('xray-1', 'dr.a', 300, NOW); // อายุ 300 วิ
  const res = verifyToken(token, 'dr.a', NOW + 301_000); // เลยมา 301 วิ
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.reason, 'expired');
});

test('B3 ยังไม่หมดอายุพอดี (ขอบเขต) → ยังผ่าน', () => {
  const token = generateToken('xray-1', 'dr.a', 300, NOW);
  assert.equal(verifyToken(token, 'dr.a', NOW + 300_000).ok, true); // exp = NOW+300000
});

test('B4 แก้ payload (ปลอมลายเซ็น) → ถูกปฏิเสธ (bad-signature)', () => {
  const token = generateToken('xray-1', 'dr.a', 300, NOW);
  const tampered = token.slice(0, -2) + 'zz';
  const res = verifyToken(tampered, 'dr.a', NOW + 1000);
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.reason, 'bad-signature');
});

test('B5 token รูปแบบผิด → ถูกปฏิเสธ (malformed)', () => {
  const res = verifyToken('not-a-real-token', 'dr.a', NOW);
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.reason, 'malformed');
});

test('B6 ปลอม rid เพื่อแอบดูไฟล์อื่น → ลายเซ็นไม่ตรง → ถูกปฏิเสธ', () => {
  const token = generateToken('xray-1', 'dr.a', 300, NOW);
  const [, sig] = token.split('.');
  // สร้าง payload ใหม่ชี้ไฟล์อื่น แต่ใช้ลายเซ็นเดิม
  const fakePayload = Buffer.from(
    JSON.stringify({ rid: 'xray-secret', uid: 'dr.a', exp: NOW + 300_000 }),
  ).toString('base64url');
  const forged = `${fakePayload}.${sig}`;
  assert.equal(verifyToken(forged, 'dr.a', NOW + 1000).ok, false);
});

// ── หมวด C: การออกลิงก์ตามสิทธิ์ (access control) ───────────
const careTeam: CareTeam = new Map([['dr.a', new Set(['xray-1'])]]);

test('C1 แพทย์ในทีมขอลิงก์ไฟล์ที่ดูแล → ได้ url', () => {
  const res = issueSignedUrl(careTeam, 'dr.a', 'xray-1', 300, NOW);
  assert.equal(res.ok, true);
  if (res.ok) assert.match(res.url, /xray-1\?t=/);
});

test('C2 แพทย์นอกทีมขอลิงก์ → ปฏิเสธก่อนเซ็น (not-in-care-team)', () => {
  const res = issueSignedUrl(careTeam, 'dr.x', 'xray-1', 300, NOW);
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.reason, 'not-in-care-team');
});

test('C3 แพทย์ในทีมขอไฟล์ที่ไม่ได้ดูแล → ปฏิเสธ', () => {
  const res = issueSignedUrl(careTeam, 'dr.a', 'xray-999', 300, NOW);
  assert.equal(res.ok, false);
});

test('C4 ลิงก์ที่ออกมา verify ด้วยแพทย์คนเดิมแล้วผ่าน (end-to-end)', () => {
  const res = issueSignedUrl(careTeam, 'dr.a', 'xray-1', 300, NOW);
  assert.ok(res.ok);
  const token = new URL(res.url).searchParams.get('t')!;
  assert.equal(verifyToken(token, 'dr.a', NOW + 1000).ok, true);
});
