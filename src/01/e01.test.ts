// src/01/e01.test.ts
// ชุดเทสต์หลายสถานการณ์สำหรับ getUrgentPatient (ข้อ 1)
// รันด้วย:  npx tsx --test src/01/e01.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getUrgentPatient,
  isEffectivelyEmergency,
  getWaitedTime,
  WAIT_TIME_THRESHOLD,
  type Patient,
} from './e01.js';

// helper สร้างผู้ป่วยแบบสั้นๆ ให้เทสต์อ่านง่าย
function p(
  id: string,
  group: Patient['group'],
  severity: number,
  arrivalTime: number,
): Patient {
  return { id, name: id, group, severity, arrivalTime };
}

const NOW = 1000; // เวลาปัจจุบันอ้างอิงสำหรับทุกเทสต์ (หน่วย: นาที)

// ── หมวด A: เคสพื้นฐาน / ขอบเขต ────────────────────────────
test('A1 คิวว่าง → คืน null', () => {
  assert.equal(getUrgentPatient([], NOW), null);
});

test('A2 มีคนเดียว → คืนคนนั้นเสมอ', () => {
  const only = p('solo', 'N', 1, NOW);
  assert.equal(getUrgentPatient([only], NOW)?.id, 'solo');
});

// ── หมวด B: กฎ Emergency มาก่อน Normal ─────────────────────
test('B1 E มาก่อน N เสมอ แม้ N จะ severity สูงกว่า', () => {
  const emer = p('E_low', 'E', 1, NOW); // ฉุกเฉิน severity ต่ำ
  const normal = p('N_high', 'N', 10, NOW); // ปกติ severity สูงสุด แต่เพิ่งมา
  assert.equal(getUrgentPatient([normal, emer], NOW)?.id, 'E_low');
});

// ── หมวด C: เทียบ Severity ภายในกลุ่มเดียวกัน ──────────────
test('C1 กลุ่ม E เหมือนกัน → severity สูงกว่าชนะ', () => {
  const a = p('E5', 'E', 5, NOW);
  const b = p('E8', 'E', 8, NOW);
  assert.equal(getUrgentPatient([a, b], NOW)?.id, 'E8');
});

test('C2 กลุ่ม N เหมือนกัน (ยังไม่เกิน 60) → severity สูงกว่าชนะ', () => {
  const a = p('N3', 'N', 3, NOW); // รอ 0 นาที
  const b = p('N7', 'N', 7, NOW);
  assert.equal(getUrgentPatient([a, b], NOW)?.id, 'N7');
});

// ── หมวด D: Wait-Time Factor (หัวใจของข้อนี้) ───────────────
test('D1 N รอเกิน 60 นาที ถูกขยับเทียบเท่า E แซง N ที่ severity สูงแต่เพิ่งมา', () => {
  const waitedLong = p('N_old', 'N', 2, NOW - 70); // รอ 70 นาที → bump เป็น E
  const freshHigh = p('N_new', 'N', 9, NOW); // severity สูงแต่เพิ่งมา ยังเป็น N
  assert.equal(getUrgentPatient([freshHigh, waitedLong], NOW)?.id, 'N_old');
});

test('D2 ขอบเขต: รอ 60 นาทีพอดี ถูก bump (ใช้ >=)', () => {
  const exactly60 = p('N60', 'N', 1, NOW - WAIT_TIME_THRESHOLD); // รอ 60 พอดี
  assert.equal(isEffectivelyEmergency(exactly60, NOW), true);
});

test('D3 ขอบเขต: รอ 59 นาที ยังไม่ถูก bump', () => {
  const at59 = p('N59', 'N', 1, NOW - (WAIT_TIME_THRESHOLD - 1));
  assert.equal(isEffectivelyEmergency(at59, NOW), false);
});

test('D4 N ที่ถูก bump แข่งกับ E จริง → ตัดสินด้วย severity', () => {
  const bumpedN = p('N_bump', 'N', 8, NOW - 90); // bump เป็น E, severity 8
  const realE = p('E_real', 'E', 5, NOW); // E จริง severity 5
  assert.equal(getUrgentPatient([realE, bumpedN], NOW)?.id, 'N_bump');
});

// ── หมวด E: Tie-breaker (เกณฑ์ที่ 3) ───────────────────────
test('E1 กลุ่ม+severity เท่ากันเป๊ะ → คนที่รอนานกว่าชนะ', () => {
  const early = p('early', 'E', 5, NOW - 50); // รอ 50 นาที
  const late = p('late', 'E', 5, NOW - 10); // รอ 10 นาที
  assert.equal(getUrgentPatient([late, early], NOW)?.id, 'early');
});

// ── หมวด F: ความถูกต้องเชิงโครงสร้าง ───────────────────────
test('F1 ผลลัพธ์ไม่ขึ้นกับลำดับ input (สลับคิวแล้วได้คนเดิม)', () => {
  const q: Patient[] = [
    p('a', 'N', 9, NOW),
    p('b', 'E', 4, NOW),
    p('c', 'N', 6, NOW - 130), // bump เป็น E
  ];
  const expected = getUrgentPatient(q, NOW)?.id;
  const reversed = getUrgentPatient([...q].reverse(), NOW)?.id;
  assert.equal(reversed, expected);
});

test('F2 getWaitedTime คำนวณเวลารอถูกต้อง', () => {
  assert.equal(getWaitedTime(p('x', 'N', 1, NOW - 45), NOW), 45);
});
