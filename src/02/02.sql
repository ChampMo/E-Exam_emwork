
-- ข้อ 2: Doctor's Availability
-- ---------- SCHEMA ----------
DROP TABLE IF EXISTS appointments;
DROP TABLE IF EXISTS doctor_shifts;
DROP TABLE IF EXISTS doctors;

CREATE TABLE doctors (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE appointments (
  id         INTEGER PRIMARY KEY,
  doctor_id  INTEGER NOT NULL REFERENCES doctors(id),
  start_time TEXT NOT NULL,
  end_time   TEXT NOT NULL,
  status     TEXT NOT NULL
);

CREATE TABLE doctor_shifts (
  id         INTEGER PRIMARY KEY,
  doctor_id  INTEGER NOT NULL REFERENCES doctors(id),
  start_time TEXT NOT NULL,
  end_time   TEXT NOT NULL,
  shift_type TEXT NOT NULL
);

-- @SEED  <-- ไฟล์เทสต์จะตัดตรงนี้: ใช้แค่ schema ด้านบน + query ด้านล่าง (ใส่ข้อมูลเอง)
-- ---------- SEED (ข้อมูลตัวอย่างไว้ทดสอบทุก edge case) ----------
INSERT INTO doctors (id, name) VALUES
  (1, 'Dr. A (ว่างจริง)'),
  (2, 'Dr. B (มีนัด confirmed ในช่วง)'),
  (3, 'Dr. C (นัดก่อนหน้าล้นมา overlap)'),
  (4, 'Dr. D (นัดถูกยกเลิก -> ยังว่าง)'),
  (5, 'Dr. E (กำลังพักกะ)'),
  (6, 'Dr. F (นัดต่อท้ายพอดี ไม่ทับ)');

INSERT INTO appointments (id, doctor_id, start_time, end_time, status) VALUES
  -- B: confirmed 10:30–11:00 อยู่ในช่วงเต็มๆ  -> ต้องถูกคัดออก
  (101, 2, '2026-03-19 10:30:00', '2026-03-19 11:00:00', 'confirmed'),
  -- C: confirmed 09:30–10:15 เริ่มก่อน 10:00 แต่ล้นเข้ามา -> overlap -> คัดออก
  (102, 3, '2026-03-19 09:30:00', '2026-03-19 10:15:00', 'confirmed'),
  -- D: 10:00–11:00 แต่ status='cancelled' -> ไม่นับ -> ยังว่าง
  (103, 4, '2026-03-19 10:00:00', '2026-03-19 11:00:00', 'cancelled'),
  -- F: confirmed 11:00–12:00 ชนขอบพอดีแต่ไม่ทับ (boundary exclusive) -> ยังว่าง
  (104, 6, '2026-03-19 11:00:00', '2026-03-19 12:00:00', 'confirmed');

INSERT INTO doctor_shifts (id, doctor_id, start_time, end_time, shift_type) VALUES
  -- E: พักกะ 10:00–11:00 -> คัดออก
  (201, 5, '2026-03-19 10:00:00', '2026-03-19 11:00:00', 'break'),
  -- A: กะทำงานปกติครอบช่วงนี้ (ไม่ใช่ break) -> ยังว่าง
  (202, 1, '2026-03-19 08:00:00', '2026-03-19 16:00:00', 'work');

-- @QUERY


SELECT d.id, d.name
FROM doctors AS d
WHERE
  NOT EXISTS (
    SELECT 1
    FROM appointments AS a
    WHERE a.doctor_id = d.id
      AND a.status = 'confirmed'
      AND a.start_time < '2026-03-19 11:00:00'
      AND a.end_time   > '2026-03-19 10:00:00'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM doctor_shifts AS s
    WHERE s.doctor_id = d.id
      AND s.shift_type = 'break'
      AND s.start_time < '2026-03-19 11:00:00'
      AND s.end_time   > '2026-03-19 10:00:00'
  )
ORDER BY d.id;
