import { assert, describe, it } from "@effect/vitest";
import { cumulativeToDistribution } from "../helpers";

describe("cumulativeToDistribution", () => {
  // The SQL queries emit rows in ascending bucket order with a trailing
  // [null, N] bucket holding the metric total (D1). The helper uses
  // rows[rows.length-1] as the percentage denominator. This fixture
  // mirrors line 271 of public_global_pulse_export_2026-07-23_214426.csv:
  //   "buckets":[[1,3],[2,9],[3,10],[4,11],[5,14],[6,16],[null,16]]
  // aggregated across a single personal session and the global scope so
  // the personal + global cumulative columns differ.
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

    // global total = 16 (from the trailing row), personal total = 1.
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
    // percentages were already computed against the trailing row's totals
    assert.deepEqual(
      result.map((r) => r.globalPct),
      [19, 38, 6, 6, 19, 13]
    );
  });

  // Typed (not a bare `[]`) so the empty-input case below infers the same row
  // type as the fixture instead of collapsing the generic to `never`
  const emptyRows: ReadonlyArray<{ personal: number; global: number; turn: number | null }> = [];

  it("returns an empty array for empty input", () => {
    const result = cumulativeToDistribution(emptyRows, (row) => ({
      turn: row.turn,
    }));
    assert.deepEqual(result, []);
  });
});
