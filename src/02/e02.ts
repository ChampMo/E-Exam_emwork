
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';


const sql = readFileSync(join(import.meta.dirname, '02.sql'), 'utf8');
const [setupSql, querySql] = sql.split(/^-- @QUERY.*$/m); // ตัดทั้งบรรทัด marker
if (!setupSql || !querySql) throw new Error('ไม่พบ marker "-- @QUERY" ใน 02.sql');

const db = new DatabaseSync(':memory:');
db.exec(setupSql);

const rows = db.prepare(querySql).all();

console.log('แพทย์ที่ว่าง 2026-03-19 เวลา 10:00–11:00:');
console.table(rows);

db.close();
