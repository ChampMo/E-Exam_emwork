// src/03/fakeDb.ts
// DB จำลองในหน่วยความจำ ใช้ทดสอบ/เดโม claimInsurance โดยไม่ต้องมี Postgres จริง
// จุดสำคัญ: จำลอง "SELECT ... FOR UPDATE" ด้วย async mutex ต่อ 1 แถว
//          เพื่อพิสูจน์ว่า transaction + row lock กันการเบิกซ้อนได้จริง
import type { DbPool, DbClient, QueryResult } from './e03.js';

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** mutex แบบ FIFO ต่อ 1 แถว: acquire() คืนฟังก์ชันปลดล็อก */
class RowLock {
  private tail: Promise<void> = Promise.resolve();
  acquire(): Promise<() => void> {
    let release!: () => void;
    const next = new Promise<void>((res) => {
      release = res;
    });
    const prev = this.tail;
    this.tail = prev.then(() => next);
    return prev.then(() => release);
  }
}

// ดึงค่าตัวเลขจาก SQL ที่ฝัง value ลง string (ใช้กับเวอร์ชันบั๊ก broken)
const extractId = (text: string): number => {
  const m = text.match(/\bid\s*=\s*(-?\d+)/i);
  return m ? Number(m[1]) : NaN;
};
const extractSetValue = (text: string): number => {
  const m = text.match(/SET\s+credit_limit\s*=\s*(-?\d+)/i);
  return m ? Number(m[1]) : NaN;
};

export class FakePool implements DbPool {
  /** วงเงินคงเหลือของผู้ป่วยแต่ละคน (id -> credit_limit) */
  balances: Map<number, number>;
  /** log ข้อความ query ทั้งหมด (บรรทัดแรก) ไว้ตรวจใน demo */
  queryLog: string[] = [];
  private locks = new Map<number, RowLock>();

  constructor(initial: Record<number, number>) {
    this.balances = new Map(Object.entries(initial).map(([k, v]) => [Number(k), v]));
  }

  private lockFor(id: number): RowLock {
    let l = this.locks.get(id);
    if (!l) {
      l = new RowLock();
      this.locks.set(id, l);
    }
    return l;
  }

  async connect(): Promise<DbClient> {
    const pool = this;
    const held: Array<() => void> = []; // ตัวปลดล็อกที่ client นี้ถืออยู่

    const releaseLocks = (): void => {
      let r = held.pop();
      while (r) {
        r();
        r = held.pop();
      }
    };

    return {
      async query<T = unknown>(text: string, params: unknown[] = []): Promise<QueryResult<T>> {
        pool.queryLog.push(text.trim().split('\n')[0] ?? '');
        await delay(1); // จำลอง latency ให้เกิดการสลับจังหวะ (interleaving)

        const sql = text.trim().toUpperCase();

        if (sql.startsWith('BEGIN')) return { rows: [] };

        if (sql.startsWith('COMMIT') || sql.startsWith('ROLLBACK')) {
          releaseLocks(); // จบ transaction → ปลดล็อกแถวทั้งหมด
          return { rows: [] };
        }

        if (sql.startsWith('SELECT')) {
          const id = params.length ? Number(params[0]) : extractId(text);
          if (sql.includes('FOR UPDATE')) {
            held.push(await pool.lockFor(id).acquire()); // ⛔ รอจนได้ล็อกแถวนี้
          }
          const limit = pool.balances.get(id);
          return { rows: (limit === undefined ? [] : [{ credit_limit: limit }]) as T[] };
        }

        if (sql.startsWith('UPDATE')) {
          const newLimit = params.length ? Number(params[0]) : extractSetValue(text);
          const id = params.length ? Number(params[1]) : extractId(text);
          pool.balances.set(id, newLimit);
          return { rows: [] };
        }

        return { rows: [] };
      },
      release(): void {
        releaseLocks(); // กันลืมปลดล็อก (เช่น เวอร์ชันบั๊กไม่ได้ commit)
      },
    };
  }
}
