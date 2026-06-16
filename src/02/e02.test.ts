// src/02/e02.test.ts
// ชุดเทสต์หลายสถานการณ์สำหรับ query "แพทย์ที่ว่าง" (ข้อ 2)
// แนวคิด: ใช้ schema + query "ตัวจริง" จาก 02.sql แต่สลับข้อมูลในแต่ละเทสต์
//        (window 10:00–11:00 คงที่ตามโจทย์ เปลี่ยนแค่สถานการณ์ของหมอ/นัด/กะ)
// รันด้วย:  npx tsx --test src/02/e02.test.ts   หรือ  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// ── โหลดและแยกส่วนของ 02.sql ด้วย marker ──────────────────
const sqlFile = readFileSync(join(import.meta.dirname, '02.sql'), 'utf8');
const beforeSeed = sqlFile.split(/^-- @SEED.*$/m); // [schema, seed+query]
const afterSeed = beforeSeed[1]?.split(/^-- @QUERY.*$/m); // [seed, query]
const SCHEMA_SQL = beforeSeed[0];
const SEED_SQL = afterSeed?.[0];
const QUERY_SQL = afterSeed?.[1];
if (!SCHEMA_SQL || !SEED_SQL || !QUERY_SQL) {
  throw new Error('แยกส่วน 02.sql ไม่สำเร็จ — ตรวจ marker -- @SEED / -- @QUERY');
}

// ── Helper ────────────────────────────────────────────────
const D = '2026-03-19 '; // วันที่ตามโจทย์ (ต่อกับเวลา 'HH:MM:SS')

function freshDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA_SQL!); // สร้างตารางเปล่า (ยังไม่ใส่ข้อมูล)
  return db;
}

function addDoctor(db: DatabaseSync, id: number, name = `Dr.${id}`): void {
  db.prepare('INSERT INTO doctors (id, name) VALUES (?, ?)').run(id, name);
}

function addAppt(db: DatabaseSync, docId: number, start: string, end: string, status: string): void {
  db.prepare(
    'INSERT INTO appointments (doctor_id, start_time, end_time, status) VALUES (?, ?, ?, ?)',
  ).run(docId, D + start, D + end, status);
}

function addShift(db: DatabaseSync, docId: number, start: string, end: string, type: string): void {
  db.prepare(
    'INSERT INTO doctor_shifts (doctor_id, start_time, end_time, shift_type) VALUES (?, ?, ?, ?)',
  ).run(docId, D + start, D + end, type);
}

// รัน query ตัวจริง คืนเฉพาะ id ของแพทย์ที่ว่าง (เรียงตาม query = ORDER BY id)
function availableIds(db: DatabaseSync): number[] {
  const rows = db.prepare(QUERY_SQL!).all() as Array<{ id: number }>;
  return rows.map((r) => r.id);
}

// ── หมวด A: พื้นฐาน ────────────────────────────────────────
test('A1 ไม่มีแพทย์เลย → คืนลิสต์ว่าง', () => {
  const db = freshDb();
  assert.deepEqual(availableIds(db), []);
});

test('A2 แพทย์ไม่มีนัด/ไม่มีกะพักเลย → ว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  assert.deepEqual(availableIds(db), [1]);
});

// ── หมวด B: นัด confirmed ที่ทับช่วง (เงื่อนไข 1 + 3) → ต้องถูกคัด ──
test('B1 นัด confirmed อยู่ในช่วงเต็มๆ (10:30–11:00) → ไม่ว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addAppt(db, 1, '10:30:00', '11:00:00', 'confirmed');
  assert.deepEqual(availableIds(db), []);
});

test('B2 [Overlap] นัดเริ่มก่อน 10:00 แต่ล้นเข้ามา (09:30–10:15) → ไม่ว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addAppt(db, 1, '09:30:00', '10:15:00', 'confirmed'); // requirement ข้อ 3
  assert.deepEqual(availableIds(db), []);
});

test('B3 [Overlap] นัดล้นออกท้ายช่วง (10:45–11:30) → ไม่ว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addAppt(db, 1, '10:45:00', '11:30:00', 'confirmed');
  assert.deepEqual(availableIds(db), []);
});

test('B4 [Overlap] นัดคร่อมทั้งช่วง (09:00–12:00) → ไม่ว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addAppt(db, 1, '09:00:00', '12:00:00', 'confirmed');
  assert.deepEqual(availableIds(db), []);
});

// ── หมวด C: ชนขอบพอดี (boundary exclusive) → ยังว่าง ────────
test('C1 นัดต่อท้ายชนขอบ 11:00 (11:00–12:00) → ยังว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addAppt(db, 1, '11:00:00', '12:00:00', 'confirmed');
  assert.deepEqual(availableIds(db), [1]);
});

test('C2 นัดก่อนหน้าจบพอดี 10:00 (09:00–10:00) → ยังว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addAppt(db, 1, '09:00:00', '10:00:00', 'confirmed');
  assert.deepEqual(availableIds(db), [1]);
});

// ── หมวด D: ตัวกรอง status (นับเฉพาะ confirmed) ─────────────
test('D1 นัดในช่วงแต่ถูกยกเลิก (cancelled) → ยังว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addAppt(db, 1, '10:00:00', '11:00:00', 'cancelled');
  assert.deepEqual(availableIds(db), [1]);
});

test('D2 นัดในช่วงแต่ยัง pending (ยังไม่ confirmed) → ยังว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addAppt(db, 1, '10:00:00', '11:00:00', 'pending');
  assert.deepEqual(availableIds(db), [1]);
});

// ── หมวด E: กะพัก doctor_shifts (เงื่อนไข 2) ────────────────
test('E1 พักกะคลุมช่วงพอดี (10:00–11:00) → ไม่ว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addShift(db, 1, '10:00:00', '11:00:00', 'break');
  assert.deepEqual(availableIds(db), []);
});

test('E2 พักกะทับบางส่วน (10:45–11:30) → ไม่ว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addShift(db, 1, '10:45:00', '11:30:00', 'break');
  assert.deepEqual(availableIds(db), []);
});

test('E3 กะ work ครอบช่วง (ไม่ใช่ break) → ยังว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addShift(db, 1, '08:00:00', '16:00:00', 'work');
  assert.deepEqual(availableIds(db), [1]);
});

// ── หมวด F: รวม/integration ────────────────────────────────
test('F1 นัดถูกยกเลิกแต่ติดพักกะ → break ยังคัดออก → ไม่ว่าง', () => {
  const db = freshDb();
  addDoctor(db, 1);
  addAppt(db, 1, '10:00:00', '11:00:00', 'cancelled'); // ไม่นับ
  addShift(db, 1, '10:30:00', '11:00:00', 'break'); // แต่อันนี้คัดออก
  assert.deepEqual(availableIds(db), []);
});

test('F2 ผลเรียงตาม id และคืนหลายคนได้', () => {
  const db = freshDb();
  addDoctor(db, 3);
  addDoctor(db, 1);
  addDoctor(db, 2);
  assert.deepEqual(availableIds(db), [1, 2, 3]);
});

test('F3 [Golden] ใช้ seed จริงทั้งไฟล์ → ต้องได้ A(1), D(4), F(6)', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA_SQL! + SEED_SQL!); // schema + seed ตัวจริงจาก 02.sql
  assert.deepEqual(availableIds(db), [1, 4, 6]);
});
