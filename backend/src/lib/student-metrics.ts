export type StudentFinancialStatus = "EM_DIA" | "EM_ATRASO";

export function startOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function getStudentFinancialStatus(nextDueAt: Date | null, now = new Date()): StudentFinancialStatus {
  if (!nextDueAt) {
    return "EM_DIA";
  }

  const today = startOfDay(now).getTime();
  const due = startOfDay(nextDueAt).getTime();

  return due < today ? "EM_ATRASO" : "EM_DIA";
}

export function getTempoComigo(startAt: Date, now = new Date()) {
  const start = startOfDay(startAt);
  const end = startOfDay(now);
  const msPerDay = 24 * 60 * 60 * 1000;

  const tempoComigoDias = Math.max(0, Math.floor((end.getTime() - start.getTime()) / msPerDay));

  let tempoComigoMeses =
    (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());

  if (end.getDate() < start.getDate()) {
    tempoComigoMeses -= 1;
  }

  tempoComigoMeses = Math.max(0, tempoComigoMeses);

  return { tempoComigoDias, tempoComigoMeses };
}
