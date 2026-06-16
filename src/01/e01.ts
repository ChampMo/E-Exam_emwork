
// 1) Data Structure

export type PatientGroup = 'E' | 'N';

export interface Patient {
  id: string;
  name: string;
  group: PatientGroup;
  severity: number;
  arrivalTime: number;
}


export type PatientQueue = Patient[];

// 2) Core Logic

export const WAIT_TIME_THRESHOLD = 60;


export function getWaitedTime(patient: Patient, currentTime: number): number {
  return currentTime - patient.arrivalTime;
}


export function isEffectivelyEmergency(patient: Patient, currentTime: number): boolean {
  if (patient.group === 'E') return true;
  return getWaitedTime(patient, currentTime) >= WAIT_TIME_THRESHOLD;
}


export function isMoreUrgent(a: Patient, b: Patient, currentTime: number): boolean {
  const aEmer = isEffectivelyEmergency(a, currentTime);
  const bEmer = isEffectivelyEmergency(b, currentTime);

  if (aEmer !== bEmer) return aEmer;

  if (a.severity !== b.severity) return a.severity > b.severity;

  return getWaitedTime(a, currentTime) > getWaitedTime(b, currentTime);
}


export function getUrgentPatient(queue: PatientQueue, currentTime: number): Patient | null {
  let best: Patient | null = null;

  for (const candidate of queue) {
    if (best === null || isMoreUrgent(candidate, best, currentTime)) {
      best = candidate;
    }
  }

  return best;
}

// 3) Demo

if (import.meta.main) {
  const queue: PatientQueue = [
    { id: 'P1', name: 'สมชาย', group: 'N', severity: 9, arrivalTime: 120 }, // severity สูงสุด แต่เพิ่งมา
    { id: 'P2', name: 'สมหญิง', group: 'E', severity: 4, arrivalTime: 150 }, // Emergency
    { id: 'P3', name: 'มานี', group: 'N', severity: 6, arrivalTime: 30 }, // Normal แต่รอนานมาก
  ];

  const urgent = getUrgentPatient(queue, 160);
  console.log('ผู้ป่วยที่ด่วนที่สุด:', urgent);
}
