
PRAGMA foreign_keys = ON;

-- ---------- SCHEMA ----------
DROP TRIGGER IF EXISTS trg_prescription_allergy_guard;
DROP TABLE IF EXISTS prescriptions;
DROP TABLE IF EXISTS drug_allergies;
DROP TABLE IF EXISTS drugs;
DROP TABLE IF EXISTS staff;
DROP TABLE IF EXISTS patients;

CREATE TABLE patients (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE staff (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('doctor', 'pharmacist', 'nurse', 'admin'))
);

CREATE TABLE drugs (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE drug_allergies (
  id         INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patients(id),
  drug_id    INTEGER NOT NULL REFERENCES drugs(id),
  severity   TEXT NOT NULL CHECK (severity IN ('mild', 'moderate', 'severe')),
  noted_by   INTEGER REFERENCES staff(id),
  noted_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (patient_id, drug_id)
);

CREATE TABLE prescriptions (
  id              INTEGER PRIMARY KEY,
  patient_id      INTEGER NOT NULL REFERENCES patients(id),
  drug_id         INTEGER NOT NULL REFERENCES drugs(id),
  prescribed_by   INTEGER NOT NULL REFERENCES staff(id),
  status          TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active', 'cancelled', 'completed')),
  override_by     INTEGER REFERENCES staff(id),
  override_reason TEXT,
  created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    (override_by IS NULL AND override_reason IS NULL) OR
    (override_by IS NOT NULL AND override_reason IS NOT NULL)
  )
);

CREATE INDEX idx_allergy_lookup ON drug_allergies (patient_id, drug_id);

-- ---------- CONSTRAINT หลัก: ด่านกันแพ้ยา (BEFORE INSERT) ----------
CREATE TRIGGER trg_prescription_allergy_guard
BEFORE INSERT ON prescriptions
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM drug_allergies a
      WHERE a.patient_id = NEW.patient_id
        AND a.drug_id = NEW.drug_id
        AND a.severity = 'severe'
    )
    THEN RAISE(ABORT, 'BLOCKED: ผู้ป่วยแพ้ยานี้ระดับรุนแรง (severe) — ห้ามสั่งจ่ายทุกกรณี')

    WHEN EXISTS (
      SELECT 1 FROM drug_allergies a
      WHERE a.patient_id = NEW.patient_id AND a.drug_id = NEW.drug_id
    ) AND NEW.override_by IS NULL
    THEN RAISE(ABORT, 'BLOCKED: ผู้ป่วยแพ้ยานี้ — ต้องมีแพทย์ override พร้อมเหตุผล')

    WHEN EXISTS (
      SELECT 1 FROM drug_allergies a
      WHERE a.patient_id = NEW.patient_id AND a.drug_id = NEW.drug_id
    ) AND NEW.override_by IS NOT NULL
      AND (SELECT role FROM staff WHERE id = NEW.override_by) <> 'doctor'
    THEN RAISE(ABORT, 'BLOCKED: เฉพาะแพทย์ (doctor) เท่านั้นที่มีสิทธิ์ override')
  END;
END;

-- @SEED  
-- ---------- SEED ----------
INSERT INTO patients (id, name) VALUES (1, 'สมชาย ใจดี');

INSERT INTO staff (id, name, role) VALUES
  (1, 'Dr. House',   'doctor'),
  (2, 'Nurse Joy',   'nurse'),
  (3, 'Pharm. Kim',  'pharmacist');

INSERT INTO drugs (id, name) VALUES
  (1, 'Penicillin'),
  (2, 'Aspirin'),
  (3, 'Paracetamol');

INSERT INTO drug_allergies (patient_id, drug_id, severity, noted_by) VALUES
  (1, 1, 'moderate', 1),  -- แพ้ Penicillin ระดับปานกลาง (override ได้โดยแพทย์)
  (1, 2, 'severe',   1);  -- แพ้ Aspirin ระดับรุนแรง (ห้ามสั่งเด็ดขาด)
