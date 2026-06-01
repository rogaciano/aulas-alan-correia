import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";

import { startOfDay } from "../lib/student-metrics";

const prismaMocks = vi.hoisted(() => {
  const groupBy = vi.fn();
  const count = vi.fn();
  const $transaction = vi.fn(async (items: unknown[]) => Promise.all(items as Array<Promise<unknown>>));
  return { groupBy, count, $transaction };
});

vi.mock("../prisma", () => ({
  prisma: {
    $transaction: prismaMocks.$transaction,
    consumptionLog: {
      groupBy: prismaMocks.groupBy,
      count: prismaMocks.count,
    },
  },
}));

import { adminMetricsConsumptionHandler } from "./admin";

function createRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res as unknown as Response & { statusCode: number; body: unknown };
}

describe("admin.metrics consumption", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 2, 12, 0, 0));

    prismaMocks.groupBy.mockReset();
    prismaMocks.count.mockReset();
    prismaMocks.$transaction.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("retorna métricas consolidadas de consumo", async () => {
    prismaMocks.groupBy
      .mockResolvedValueOnce([
        { studentId: "st1", _count: { _all: 2 } },
        { studentId: "st2", _count: { _all: 1 } },
      ])
      .mockResolvedValueOnce([
        { studentId: "st1", _count: { _all: 10 } },
        { studentId: "st2", _count: { _all: 5 } },
        { studentId: "st3", _count: { _all: 1 } },
      ]);

    prismaMocks.count.mockResolvedValueOnce(3).mockResolvedValueOnce(16);

    const req = {} as Request;
    const res = createRes();
    const next = vi.fn() as unknown as NextFunction;

    await adminMetricsConsumptionHandler(req, res, next);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      distinctStudentsWatchedToday: 2,
      distinctStudentsWatchedTotal: 3,
      totalConsumptionsToday: 3,
      totalConsumptions: 16,
    });

    expect(prismaMocks.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMocks.groupBy).toHaveBeenCalledTimes(2);
    expect(prismaMocks.count).toHaveBeenCalledTimes(2);

    const firstGroupByArgs = prismaMocks.groupBy.mock.calls[0]?.[0];
    const now = new Date();
    const todayStart = startOfDay(now);
    const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
    expect(firstGroupByArgs.where).toEqual({ createdAt: { gte: todayStart, lt: tomorrowStart } });
  });
});
