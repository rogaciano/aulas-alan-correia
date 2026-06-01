import { describe, expect, it } from "vitest";

import { getStudentFinancialStatus, getTempoComigo, startOfDay } from "./student-metrics";

describe("student-metrics", () => {
  it("startOfDay zera o horário sem mutar a data original", () => {
    const original = new Date(2026, 4, 30, 15, 22, 10, 999);
    const before = original.getTime();
    const d = startOfDay(original);

    expect(original.getTime()).toBe(before);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(4);
    expect(d.getDate()).toBe(30);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
    expect(d.getSeconds()).toBe(0);
    expect(d.getMilliseconds()).toBe(0);
  });

  it("getStudentFinancialStatus retorna EM_DIA quando nextDueAt é null", () => {
    const now = new Date(2026, 0, 2, 12, 0, 0);
    expect(getStudentFinancialStatus(null, now)).toBe("EM_DIA");
  });

  it("getStudentFinancialStatus retorna EM_DIA quando vencimento é hoje", () => {
    const now = new Date(2026, 0, 2, 12, 0, 0);
    const due = new Date(2026, 0, 2, 0, 1, 0);
    expect(getStudentFinancialStatus(due, now)).toBe("EM_DIA");
  });

  it("getStudentFinancialStatus retorna EM_ATRASO quando vencimento é antes de hoje", () => {
    const now = new Date(2026, 0, 2, 12, 0, 0);
    const due = new Date(2026, 0, 1, 23, 59, 59);
    expect(getStudentFinancialStatus(due, now)).toBe("EM_ATRASO");
  });

  it("getStudentFinancialStatus retorna EM_DIA quando vencimento é depois de hoje", () => {
    const now = new Date(2026, 0, 2, 12, 0, 0);
    const due = new Date(2026, 0, 3, 0, 0, 0);
    expect(getStudentFinancialStatus(due, now)).toBe("EM_DIA");
  });

  it("getTempoComigo retorna 0 dias/meses quando startAt é no futuro", () => {
    const now = new Date(2026, 0, 10, 12, 0, 0);
    const startAt = new Date(2026, 0, 11, 0, 0, 0);
    expect(getTempoComigo(startAt, now)).toEqual({ tempoComigoDias: 0, tempoComigoMeses: 0 });
  });

  it("getTempoComigo calcula meses considerando o dia do mês", () => {
    const startAt = new Date(2026, 0, 31, 10, 0, 0);
    const now = new Date(2026, 1, 28, 10, 0, 0);
    expect(getTempoComigo(startAt, now)).toEqual({ tempoComigoDias: 28, tempoComigoMeses: 0 });
  });
});
