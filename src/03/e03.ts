
import { FakePool } from './fakeDb.js';

export interface QueryResult<T = unknown> {
  rows: T[];
}
export interface DbClient {
  query<T = unknown>(text: string, params?: unknown[]): Promise<QueryResult<T>>;
  release(): void;
}
export interface DbPool {
  connect(): Promise<DbClient>;
}

// เวอร์ชันที่แก้แล้ว
export async function claimInsurance(
  pool: DbPool,
  patientId: number,
  treatmentCost: number,
): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const res = await client.query<{ credit_limit: number }>(
      'SELECT credit_limit FROM patients WHERE id = $1 FOR UPDATE',
      [patientId],
    );

    const row = res.rows[0];
    if (!row || row.credit_limit < treatmentCost) {
      await client.query('ROLLBACK');
      return false;
    }

    const newLimit = row.credit_limit - treatmentCost;
    await client.query('UPDATE patients SET credit_limit = $1 WHERE id = $2', [
      newLimit,
      patientId,
    ]);

    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// เวอร์ชันเดิม

export async function claimInsuranceBroken(
  pool: DbPool,
  patientId: number,
  treatmentCost: number,
): Promise<boolean> {
  const client = await pool.connect();
  try {
    const res = await client.query<{ credit_limit: number }>(
      `SELECT credit_limit FROM patients WHERE id = ${patientId}`,
    );
    const row = res.rows[0];
    if (row && row.credit_limit >= treatmentCost) {
      const newLimit = row.credit_limit - treatmentCost;
      await client.query(
        `UPDATE patients SET credit_limit = ${newLimit} WHERE id = ${patientId}`,
      );
      return true;
    }
    return false;
  } finally {
    client.release();
  }
}

// ── Demo: รันเทียบ "เดิม vs แก้แล้ว" ภายใต้การกดพร้อมกัน ──────
if (import.meta.main) {
  void (async () => {
    console.log('=== โค้ดเดิม (บั๊ก): เบิก 80 พร้อมกัน 2 ครั้ง จากวงเงิน 100 ===');
    const bad = new FakePool({ 1: 100 });
    const badResults = await Promise.all([
      claimInsuranceBroken(bad, 1, 80),
      claimInsuranceBroken(bad, 1, 80),
    ]);
    console.log('  ผลเบิก:', badResults, '| วงเงินคงเหลือ:', bad.balances.get(1));
    console.log(
      `  -> สำเร็จ ${badResults.filter(Boolean).length} ครั้ง (ควรได้แค่ 1) = เบิกเกินวงเงิน!\n`,
    );

    console.log('=== แก้แล้ว (Transaction + FOR UPDATE): เงื่อนไขเดียวกัน ===');
    const good = new FakePool({ 1: 100 });
    const goodResults = await Promise.all([
      claimInsurance(good, 1, 80),
      claimInsurance(good, 1, 80),
    ]);
    console.log('  ผลเบิก:', goodResults, '| วงเงินคงเหลือ:', good.balances.get(1));
    console.log(`  -> สำเร็จ ${goodResults.filter(Boolean).length} ครั้ง = ถูกต้อง`);
  })();
}
