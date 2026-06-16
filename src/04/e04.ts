
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql = readFileSync(join(import.meta.dirname, 'e04.sql'), 'utf8');
const db = new DatabaseSync(':memory:');
db.exec(sql);

interface Attempt {
  patient: number;
  drug: number;
  by: number;
  overrideBy?: number;
  reason?: string;
}

function tryPrescribe(label: string, a: Attempt): void {
  const stmt = db.prepare(
    `INSERT INTO prescriptions (patient_id, drug_id, prescribed_by, override_by, override_reason)
     VALUES (?, ?, ?, ?, ?)`,
  );
  try {
    stmt.run(a.patient, a.drug, a.by, a.overrideBy ?? null, a.reason ?? null);
    console.log(`✅ ${label}\n   → บันทึกสำเร็จ`);
  } catch (err) {
    console.log(`⛔ ${label}\n   → ${(err as Error).message}`);
  }
}

console.log('ผู้ป่วย "สมชาย": แพ้ Penicillin (moderate), แพ้ Aspirin (severe)\n');

tryPrescribe('A) สั่ง Paracetamol (ไม่แพ้) โดยแพทย์', { patient: 1, drug: 3, by: 1 });
tryPrescribe('B) สั่ง Penicillin (แพ้) ไม่มี override', { patient: 1, drug: 1, by: 1 });
tryPrescribe('C) สั่ง Penicillin + แพทย์ override พร้อมเหตุผล', {
  patient: 1, drug: 1, by: 1, overrideBy: 1, reason: 'ประโยชน์มากกว่าความเสี่ยง เฝ้าระวังใกล้ชิด',
});
tryPrescribe('D) สั่ง Penicillin + พยาบาล override (ไม่มีสิทธิ์)', {
  patient: 1, drug: 1, by: 1, overrideBy: 2, reason: 'พยาบาลกดเอง',
});
tryPrescribe('E) สั่ง Aspirin (severe) + แพทย์ override', {
  patient: 1, drug: 2, by: 1, overrideBy: 1, reason: 'อยากลองสั่ง',
});

console.log('\nใบสั่งยาที่บันทึกได้จริง:');
console.table(
  db.prepare('SELECT id, drug_id, prescribed_by, override_by FROM prescriptions').all(),
);

db.close();
