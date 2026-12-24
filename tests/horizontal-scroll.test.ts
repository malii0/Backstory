import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getHorizontalScrollState,
  getHorizontalScrollStep,
} from "../lib/horizontalScroll";

describe("horizontal scroll helpers", () => {
  it("hides both arrows when content fits inside viewport", () => {
    assert.deepEqual(
      getHorizontalScrollState({
        scrollLeft: 0,
        scrollWidth: 400,
        clientWidth: 400,
      }),
      { canScrollLeft: false, canScrollRight: false },
    );
    assert.deepEqual(
      getHorizontalScrollState({
        scrollLeft: 0,
        scrollWidth: 401.5,
        clientWidth: 400,
      }),
      { canScrollLeft: false, canScrollRight: false },
    );
  });

  it("shows only right arrow at start, both in middle, and only left at end", () => {
    assert.deepEqual(
      getHorizontalScrollState({
        scrollLeft: 0,
        scrollWidth: 1000,
        clientWidth: 400,
      }),
      { canScrollLeft: false, canScrollRight: true },
    );
    assert.deepEqual(
      getHorizontalScrollState({
        scrollLeft: 250,
        scrollWidth: 1000,
        clientWidth: 400,
      }),
      { canScrollLeft: true, canScrollRight: true },
    );
    assert.deepEqual(
      getHorizontalScrollState({
        scrollLeft: 599,
        scrollWidth: 1000,
        clientWidth: 400,
      }),
      { canScrollLeft: true, canScrollRight: false },
    );
  });

  it("calculates roughly one visible page scroll step with a sensible minimum", () => {
    assert.equal(getHorizontalScrollStep(600), 510);
    assert.equal(getHorizontalScrollStep(100), 120);
    assert.equal(getHorizontalScrollStep(0), 240);
  });
});
