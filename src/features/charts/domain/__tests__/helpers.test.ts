import { assert, describe, it } from "@effect/vitest";
import { cumulativeToDistribution, withUnboundedBucket } from "../helpers";

describe("cumulativeToDistribution", () => {
  const rows = [
    { turn: 1, personal: 0, global: 3 },
    { turn: 2, personal: 1, global: 9 },
    { turn: 3, personal: 1, global: 10 },
    { turn: 4, personal: 1, global: 11 },
    { turn: 5, personal: 1, global: 14 },
    { turn: 6, personal: 1, global: 16 },
    { turn: null, personal: 1, global: 16 },
  ];

  it("derives discrete counts from cumulative rows", () => {
    const result = cumulativeToDistribution(rows, (row, personal, global) => ({
      turn: row.turn,
      personal,
      global,
    }));

    assert.deepEqual(
      result.map((r) => r.personal),
      [0, 1, 0, 0, 0, 0, 0]
    );
    assert.deepEqual(
      result.map((r) => r.global),
      [3, 6, 1, 1, 3, 2, 0]
    );
  });

  it("uses the trailing row as the percentage denominator", () => {
    const result = cumulativeToDistribution(rows, (_row, _personal, _global, personalPct, globalPct) => ({
      personalPct,
      globalPct,
    }));

    assert.deepEqual(
      result.map((r) => r.personalPct),
      [0, 100, 0, 0, 0, 0, 0]
    );
    assert.deepEqual(
      result.map((r) => r.globalPct),
      [19, 38, 6, 6, 19, 13, 0]
    );
  });

  it("preserves the trailing NULL row so callers can filter or render it", () => {
    const result = cumulativeToDistribution(rows, (row) => ({ turn: row.turn }));

    assert.strictEqual(result.length, 7);
    assert.isNull(result[result.length - 1].turn);
  });

  it("hiding the NULL row after derivation keeps percentages intact (A3 consumer contract)", () => {
    const result = cumulativeToDistribution(rows, (row, personal, global, personalPct, globalPct) => ({
      turn: row.turn,
      personal,
      global,
      personalPct,
      globalPct,
    })).filter((row) => row.turn !== null);

    assert.strictEqual(result.length, 6);
    assert.isTrue(result.every((r) => r.turn !== null));
    assert.deepEqual(
      result.map((r) => r.globalPct),
      [19, 38, 6, 6, 19, 13]
    );
  });

  const emptyRows: ReadonlyArray<{ personal: number; global: number; turn: number | null }> = [];

  it("returns an empty array for empty input", () => {
    const result = cumulativeToDistribution(emptyRows, (row) => ({
      turn: row.turn,
    }));
    assert.deepEqual(result, []);
  });
});

describe("withUnboundedBucket", () => {
  // The open-ended distributions keep their trailing NULL bucket (ChartsDB passes
  // `nullBucket: "keepNull"`); this helper is what turns it into a chartable "20+"/"14+"
  interface OpenEndedRow {
    readonly maxSeconds: number | null;
    readonly personal: number;
    readonly global: number;
  }

  const unbounded = withUnboundedBucket<OpenEndedRow>("maxSeconds");

  it("resolves the trailing NULL bucket to Infinity", () => {
    const result = unbounded([
      { maxSeconds: 30, personal: 1, global: 2 },
      { maxSeconds: null, personal: 1, global: 5 },
    ]);

    assert.strictEqual(result[1].maxSeconds, Infinity);
  });

  it("leaves a finite bucket untouched", () => {
    const result = unbounded([{ maxSeconds: 30, personal: 1, global: 2 }]);

    assert.strictEqual(result[0].maxSeconds, 30);
  });

  it("keeps the other columns and returns plain objects, dropping the decoded row's prototype", () => {
    const result = unbounded([{ maxSeconds: null, personal: 1, global: 5 }]);

    assert.strictEqual(result[0].personal, 1);
    assert.strictEqual(result[0].global, 5);
    assert.strictEqual(Object.getPrototypeOf(result[0]), Object.prototype);
  });

  it("returns an empty array for empty input", () => {
    assert.deepEqual(unbounded([]), []);
  });
});
