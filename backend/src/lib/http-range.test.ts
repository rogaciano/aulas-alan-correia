import { describe, expect, it } from "vitest";

import { parseSingleByteRangeHeader } from "./http-range";

describe("parseSingleByteRangeHeader", () => {
  it("retorna none quando não há header", () => {
    expect(parseSingleByteRangeHeader({ rangeHeader: undefined, size: 100 })).toEqual({ kind: "none" });
  });

  it("parseia bytes=0-9", () => {
    expect(parseSingleByteRangeHeader({ rangeHeader: "bytes=0-9", size: 100 })).toEqual({
      kind: "valid",
      start: 0,
      end: 9,
    });
  });

  it("limita o end ao tamanho do arquivo", () => {
    expect(parseSingleByteRangeHeader({ rangeHeader: "bytes=90-200", size: 100 })).toEqual({
      kind: "valid",
      start: 90,
      end: 99,
    });
  });

  it("suporta bytes=90-", () => {
    expect(parseSingleByteRangeHeader({ rangeHeader: "bytes=90-", size: 100 })).toEqual({
      kind: "valid",
      start: 90,
      end: 99,
    });
  });

  it("suporta bytes=-10 (sufixo)", () => {
    expect(parseSingleByteRangeHeader({ rangeHeader: "bytes=-10", size: 100 })).toEqual({
      kind: "valid",
      start: 90,
      end: 99,
    });
  });

  it("retorna invalid para ranges inválidos", () => {
    expect(parseSingleByteRangeHeader({ rangeHeader: "bytes=200-300", size: 100 })).toEqual({ kind: "invalid" });
    expect(parseSingleByteRangeHeader({ rangeHeader: "bytes=10-9", size: 100 })).toEqual({ kind: "invalid" });
  });
});

