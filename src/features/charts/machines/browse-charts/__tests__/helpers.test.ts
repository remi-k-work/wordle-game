import { assert, describe, it } from "@effect/vitest";
import { decodeBrowseCharts } from "../helpers";

describe("decodeBrowseCharts", () => {
  it("decodes a valid language", () => {
    assert.deepEqual(decodeBrowseCharts({ sl: "Pl" }), { sl: "Pl" });
    assert.deepEqual(decodeBrowseCharts({ sl: "En" }), { sl: "En" });
  });

  it("falls back to the initial language for an unknown or missing value", () => {
    assert.deepEqual(decodeBrowseCharts({ sl: "De" }), { sl: "En" });
    assert.deepEqual(decodeBrowseCharts({ sl: "" }), { sl: "En" });
    assert.deepEqual(decodeBrowseCharts({}), { sl: "En" });
  });

  it("ignores unrelated search params", () => {
    assert.deepEqual(decodeBrowseCharts({ sl: "Pl", page: "2" }), { sl: "Pl" });
  });
});
