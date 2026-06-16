// src/04/e04.test.ts
// ชุดเทสต์ข้อ 4: พิสูจน์ constraint กันแพ้ยา + สิทธิ์ override
// ใช้ schema "ตัวจริง" จาก e04.sql แล้วใส่ข้อมูลเองต่อ scenario
// รันด้วย:  npx tsx --test src/04/e04.test.ts   หรือ  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SCHEMA_SQL = readFileSync(join(import.meta.dirname, 'e04.sql'), 'utf8').split(/^-- @SEED.*$/m)[0];
if (!SCHEMA_SQL) throw new Error('แยก schema จาก e04.sql ไม่สำเร็จ');

// id อ้างอิงที่ใช้ร่วมกันทุกเทสต์
const PATIENT = 1;
const DOCTOR = 1;
const NURSE = 2;
const DRUG_OK = 3; // ยาที่ไม่แพ้
const DRUG_ALLERGY = 1; // ยาที่แพ้

// สร้าง DB ใหม่ + seed ผู้ป่วย/บุคลากร/ยา (ยังไม่ใส่ประวัติแพ้)
function baseDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA_SQL!);
  db.exec(`
    INSERT INTO patients (id, name) VALUES (${PATIENT}, 'Test Patient');
    INSERT INTO staff (id, name, role) VALUES
      (${DOCTOR}, 'Doc', 'doctor'), (${NURSE}, 'Nurse', 'nurse');
    INSERT INTO drugs (id, name) VALUES (${DRUG_OK}, 'Paracetamol'), (${DRUG_ALLERGY}, 'Penicillin');
  `);
  return db;
}

function addAllergy(db: DatabaseSync, drugId: number, severity: string): void {
  db.prepare(
    'INSERT INTO drug_allergies (patient_id, drug_id, severity, noted_by) VALUES (?, ?, ?, ?)',
  ).run(PATIENT, drugId, severity, DOCTOR);
}

// คืน null ถ้าบันทึกสำเร็จ, คืนข้อความ error ถ้าถูกบล็อก
function prescribe(
  db: DatabaseSync,
  drugId: number,
  overrideBy: number | null = null,
  reason: string | null = null,
): string | null {
  try {
    db.prepare(
      `INSERT INTO prescriptions (patient_id, drug_id, prescribed_by, override_by, override_reason)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(PATIENT, drugId, DOCTOR, overrideBy, reason);
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

// ── หมวด A: เคสปกติ ────────────────────────────────────────
test('A1 สั่งยาที่ไม่แพ้ → บันทึกได้', () => {
  const db = baseDb();
  assert.equal(prescribe(db, DRUG_OK), null);
});

// ── หมวด B: ด่านกันแพ้ยา ───────────────────────────────────
test('B1 สั่งยาที่แพ้ (moderate) ไม่มี override → ถูกบล็อก', () => {
  const db = baseDb();
  addAllergy(db, DRUG_ALLERGY, 'moderate');
  assert.match(prescribe(db, DRUG_ALLERGY) ?? '', /BLOCKED/);
});

test('B2 สั่งยาที่แพ้ + แพทย์ override พร้อมเหตุผล → บันทึกได้', () => {
  const db = baseDb();
  addAllergy(db, DRUG_ALLERGY, 'moderate');
  assert.equal(prescribe(db, DRUG_ALLERGY, DOCTOR, 'risk/benefit ok'), null);
});

// ── หมวด C: สิทธิ์ override ─────────────────────────────────
test('C1 พยาบาล override (ไม่มีสิทธิ์) → ถูกบล็อก', () => {
  const db = baseDb();
  addAllergy(db, DRUG_ALLERGY, 'moderate');
  assert.match(prescribe(db, DRUG_ALLERGY, NURSE, 'พยาบาลกด') ?? '', /doctor/);
});

test('C2 แพ้ระดับรุนแรง (severe) แม้แพทย์ override ก็ถูกบล็อก', () => {
  const db = baseDb();
  addAllergy(db, DRUG_ALLERGY, 'severe');
  assert.match(prescribe(db, DRUG_ALLERGY, DOCTOR, 'อยากลอง') ?? '', /severe/);
});

// ── หมวด D: declarative constraints ────────────────────────
test('D1 มี override_by แต่ไม่มีเหตุผล → ผิด CHECK (ต้องมาคู่กัน)', () => {
  const db = baseDb();
  addAllergy(db, DRUG_ALLERGY, 'moderate');
  // override_by=DOCTOR แต่ reason=null → CHECK constraint บล็อกตั้งแต่ก่อนถึง trigger
  assert.notEqual(prescribe(db, DRUG_ALLERGY, DOCTOR, null), null);
});

test('D2 บันทึกประวัติแพ้ยาเดิมซ้ำ → ผิด UNIQUE(patient, drug)', () => {
  const db = baseDb();
  addAllergy(db, DRUG_ALLERGY, 'moderate');
  assert.throws(() => addAllergy(db, DRUG_ALLERGY, 'mild')); // ซ้ำคู่เดิม
});

test('D3 severity นอกเหนือ mild/moderate/severe → ผิด CHECK', () => {
  const db = baseDb();
  assert.throws(() => addAllergy(db, DRUG_ALLERGY, 'extreme'));
});
