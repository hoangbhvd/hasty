import { test } from "node:test";
import assert from "node:assert/strict";
import { splitNightly, splitTotal } from "./split";

const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);

test("chia tổng: mỗi căn không thấp hơn Net, cộng lại đúng tổng", () => {
  assert.deepEqual(splitTotal(5_000_000, [4_000_000, 1_000_000]), [4_000_000, 1_000_000]);
  const p = splitTotal(6_000_001, [4_000_000, 1_000_000, 700_000]);
  assert.equal(sum(p), 6_000_001);
  p.forEach((x, i) => assert.ok(x >= [4_000_000, 1_000_000, 700_000][i]));
  assert.deepEqual(splitTotal(1001, [null, 5]), [500, 501]); // thiếu Net: chia đều
});

test("chia giá từng đêm: khớp cả theo căn lẫn theo đêm", () => {
  const nightly = [1_000_001, 2_000_003, 999_999];
  const totals = splitTotal(sum(nightly), [3, 2, 1]);
  const m = splitNightly(nightly, totals)!;
  m.forEach((row, i) => assert.equal(sum(row), totals[i]));
  nightly.forEach((n, d) => assert.equal(sum(m.map((r) => r[d])), n));
  assert.equal(splitNightly([1, 2], [100]), null); // tổng không khớp
});
