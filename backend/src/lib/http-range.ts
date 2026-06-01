export type ByteRange =
  | { kind: "valid"; start: number; end: number }
  | { kind: "invalid" }
  | { kind: "none" };

export function parseSingleByteRangeHeader(params: {
  rangeHeader: string | undefined;
  size: number;
}): ByteRange {
  const header = params.rangeHeader?.trim();
  if (!header) return { kind: "none" };
  if (!header.toLowerCase().startsWith("bytes=")) return { kind: "invalid" };

  const spec = header.slice("bytes=".length).trim();
  const first = spec.split(",")[0]?.trim();
  if (!first) return { kind: "invalid" };

  const [startRaw, endRaw] = first.split("-");
  if (startRaw === undefined || endRaw === undefined) return { kind: "invalid" };

  const size = params.size;
  if (size <= 0) return { kind: "invalid" };

  if (startRaw === "") {
    const suffixLen = Number(endRaw);
    if (!Number.isInteger(suffixLen) || suffixLen <= 0) return { kind: "invalid" };
    const end = size - 1;
    const start = Math.max(0, size - suffixLen);
    if (start > end) return { kind: "invalid" };
    return { kind: "valid", start, end };
  }

  const start = Number(startRaw);
  if (!Number.isInteger(start) || start < 0) return { kind: "invalid" };

  const end =
    endRaw === ""
      ? size - 1
      : (() => {
          const n = Number(endRaw);
          return Number.isInteger(n) ? n : NaN;
        })();

  if (!Number.isInteger(end) || end < start) return { kind: "invalid" };
  if (start >= size) return { kind: "invalid" };

  return { kind: "valid", start, end: Math.min(end, size - 1) };
}

