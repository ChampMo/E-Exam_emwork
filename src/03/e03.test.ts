// src/03/e03.test.ts
// ชุดเทสต์ข้อ 3: พิสูจน์ว่าแก้ SQL Injection + Race Condition แล้วถูกต้อง
// รันด้วย:  npx tsx --test src/03/e03.test.ts   หรือ  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimInsurance, claimInsuranceBroken, type DbPool, type DbClient } from './e03.js';
import { FakePool } from './fakeDb.js';

// pool ที่บันทึกทุก query ไว้ตรวจลำดับ/พารามิเตอร์ (limit=null = ไม่พบผู้ป่วย)
function recordingPool(limit: number | null) {
  const calls: Array<{ text: string; params: unknown[] }> = [];
  let released = false;
  const pool: DbPool = {
    async connect(): Promise<DbClient> {
      return {
        async query<T = unknown>(text: string, params: unknown[] = []) {
          calls.push({ text: text.trim(), params });
          const rows = text.toUpperCase().includes('SELECT')
            ? limit === null
              ? []
              : [{ credit_limit: limit }]
            : [];
          return { rows: rows as T[] };
        },
        release() {
          released = true;
        },
      };
    },
  };
  return { pool, calls, wasReleased: () => released };
}

// ── หมวด A: ลำดับ transaction + parameterized (กัน SQL Injection) ──
test('A1 สำเร็จ → BEGIN → SELECT FOR UPDATE → UPDATE → COMMIT ตามลำดับ', async () => {
  const { pool, calls, wasReleased } = recordingPool(100);
  const ok = await claimInsurance(pool, 7, 30);

  assert.equal(ok, true);
  const steps = calls.map((c) => c.text.toUpperCase());
  assert.match(steps[0]!, /^BEGIN/);
  assert.ok(steps[1]!.includes('SELECT') && steps[1]!.includes('FOR UPDATE'));
  assert.match(steps[2]!, /^UPDATE/);
  assert.match(steps[3]!, /^COMMIT/);
  assert.equal(wasReleased(), true); // คืน connection แล้ว
});

test('A2 [กัน SQL Injection] ส่งค่าผ่าน params ไม่ฝังลง SQL', async () => {
  const { pool, calls } = recordingPool(100);
  await claimInsurance(pool, 7, 30);

  const select = calls[1]!;
  assert.deepEqual(select.params, [7]); // id ส่งผ่าน $1
  assert.ok(select.text.includes('$1'));
  assert.ok(!select.text.includes('7')); // ไม่มีค่า id โผล่ใน string

  const update = calls[2]!;
  assert.deepEqual(update.params, [70, 7]); // [newLimit=100-30, id]
  assert.ok(update.text.includes('$1') && update.text.includes('$2'));
});

// ── หมวด B: เงื่อนไขทางธุรกิจ ──────────────────────────────
test('B1 วงเงินไม่พอ → ROLLBACK, คืน false, ไม่มี UPDATE', async () => {
  const { pool, calls } = recordingPool(20);
  const ok = await claimInsurance(pool, 7, 50);

  assert.equal(ok, false);
  const steps = calls.map((c) => c.text.toUpperCase());
  assert.ok(steps.some((s) => s.startsWith('ROLLBACK')));
  assert.ok(!steps.some((s) => s.startsWith('UPDATE')));
});

test('B2 วงเงินพอดีเป๊ะ → เบิกได้ (>=)', async () => {
  const { pool } = recordingPool(50);
  assert.equal(await claimInsurance(pool, 7, 50), true);
});

test('B3 ไม่พบผู้ป่วย → ROLLBACK, คืน false', async () => {
  const { pool, calls } = recordingPool(null);
  const ok = await claimInsurance(pool, 999, 10);

  assert.equal(ok, false);
  assert.ok(calls.map((c) => c.text.toUpperCase()).some((s) => s.startsWith('ROLLBACK')));
});

// ── หมวด C: error handling ─────────────────────────────────
test('C1 query พังกลางคัน → ROLLBACK + release ถูกเรียก แล้ว throw ต่อ', async () => {
  const seen: string[] = [];
  let released = false;
  const pool: DbPool = {
    async connect() {
      return {
        async query<T = unknown>(text: string) {
          seen.push(text.trim().toUpperCase().split(' ')[0]!);
          if (text.toUpperCase().startsWith('UPDATE')) throw new Error('DB ล่ม');
          if (text.toUpperCase().includes('SELECT')) {
            return { rows: [{ credit_limit: 100 }] as T[] };
          }
          return { rows: [] as T[] };
        },
        release() {
          released = true;
        },
      };
    },
  };

  await assert.rejects(() => claimInsurance(pool, 7, 30), /DB ล่ม/);
  assert.ok(seen.includes('ROLLBACK')); // พยายาม rollback
  assert.equal(released, true); // ยังคืน connection
});

// ── หมวด D: Race Condition (หัวใจของข้อนี้) ─────────────────
test('D1 [แก้แล้ว] เบิกพร้อมกัน 2 ครั้ง → สำเร็จได้ครั้งเดียว วงเงินไม่ติดลบ', async () => {
  const pool = new FakePool({ 1: 100 });
  const results = await Promise.all([
    claimInsurance(pool, 1, 80),
    claimInsurance(pool, 1, 80),
  ]);

  assert.equal(results.filter(Boolean).length, 1); // หักได้ครั้งเดียว
  assert.equal(pool.balances.get(1), 20); // 100-80 ไม่ติดลบ
});

test('D2 [แก้แล้ว] เบิกพอดี 5 ครั้งพร้อมกัน วงเงินหารลงตัว → ลงตัวพอดี 0', async () => {
  const pool = new FakePool({ 1: 100 });
  const results = await Promise.all(
    Array.from({ length: 5 }, () => claimInsurance(pool, 1, 20)),
  );
  assert.equal(results.filter(Boolean).length, 5);
  assert.equal(pool.balances.get(1), 0);
});

test('D3 [พิสูจน์บั๊กเดิม] โค้ดเดิมเบิกซ้อนได้ → เบิกเกินวงเงิน', async () => {
  const pool = new FakePool({ 1: 100 });
  const results = await Promise.all([
    claimInsuranceBroken(pool, 1, 80),
    claimInsuranceBroken(pool, 1, 80),
  ]);

  // ทั้งคู่อ่านวงเงิน 100 พร้อมกัน → สำเร็จทั้งคู่ = บั๊ก (รวมเบิก 160 > 100)
  assert.equal(results.filter(Boolean).length, 2);
});
