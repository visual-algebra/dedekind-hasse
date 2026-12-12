const test = require("node:test");
const assert = require("node:assert/strict");
const DH = require("../math.js");

test("Minkowski uses the field discriminant, includes equality, and keeps inert products", () => {
  for (const [m, discriminant, limit] of [[-3,-3,1], [-14,-56,4], [-67,-67,4], [-163,-163,7]]) {
    const field = DH.fieldFor(m);
    assert.equal(field.discriminant, discriminant);
    assert.equal(DH.minkowskiLimit(field), limit);
  }
  const field = DH.fieldFor(-163);
  assert.deepEqual(DH.denominators(field, DH.minkowskiLimit(field)).map(({ p }) => p), [1,2,3,4,5,6,7]);
});

test("both integral bases and the three possibilities for the prime 2", () => {
  for (const m of [-1, -2, -3, -19, -43, -67, -163]) assert.ok(DH.isNegativeSquarefree(m));
  for (const m of [0, 5, -12, -25, -1.5]) assert.equal(DH.isNegativeSquarefree(m), false);
  assert.equal(DH.fieldFor(-5).height, Math.sqrt(5));
  assert.equal(DH.fieldFor(-19).height, Math.sqrt(19) / 2);
  const list = (m, n) => DH.denominators(DH.fieldFor(m), n).map(entry => entry.p);
  assert.deepEqual(list(-3, 12), [1, 2, 4, 5, 8, 10, 11]); // 2 inert, 3 ramified, 7 split
  assert.deepEqual(list(-7, 10), [1, 3, 5, 9]);            // 2 split
  assert.deepEqual(list(-1, 12), [1, 3, 7, 9, 11]);        // 2 ramified
  assert.deepEqual(list(-67, 12), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test("the -67 midpoint enters the cover when layer 2 is selected", () => {
  const field = DH.fieldFor(-67);
  const one = DH.layerFor(field, 1, true);
  const two = DH.layerFor(field, 2, true);
  for (const b of [-2, 0, 1]) {
    const x = (b + 0.5) * field.shift - 1;
    const y = (b + 0.5) * field.height;
    assert.equal(DH.isCovered(field, [one], x, y), false);
    assert.equal(DH.isCovered(field, [one, two], x, y), true);
  }
});

test("filtering uses the quoted height numerator, including on negative rows", () => {
  const field = DH.fieldFor(-67);
  const filtered = DH.layerFor(field, 4, true);
  for (const b of [-3, -1, 1, 3]) assert.ok(DH.hasRow(filtered, b));
  for (const b of [-4, -2, 0, 2, 4]) assert.equal(DH.hasRow(filtered, b), false);
  assert.equal(DH.isCovered(field, [filtered], 0, 0), false);
  assert.ok(DH.isCovered(field, [DH.layerFor(field, 4, false)], 0, 0));
  const rectangular = DH.layerFor(DH.fieldFor(-1), 9, true);
  assert.ok(DH.hasRow(rectangular, -4));
  assert.equal(DH.hasRow(rectangular, -3), false);
});

test("gap estimates agree with the analytic areas of separated disk rows", () => {
  // A unit row covers area 2∫[-1/2,1/2] sqrt(1-x²) dx per horizontal period.
  // For -67 the intermediate row of half-sized disks contributes half as much.
  const field = DH.fieldFor(-67);
  const unitArea = Math.sqrt(3) / 2 + Math.PI / 3;
  for (const [denoms, multiplier] of [[[1], 1], [[1, 2], 1.5]]) {
    const layers = denoms.map(p => DH.layerFor(field, p, false));
    const expected = 1 - multiplier * unitArea / field.height;
    const estimate = DH.countGaps(field, layers, 1, 262144) / 262144;
    assert.ok(Math.abs(estimate - expected) < 0.0002, String(estimate));
  }
  const gaussian = DH.fieldFor(-1);
  assert.equal(DH.countGaps(gaussian, [DH.layerFor(gaussian, 1, false)], 1, 8192), 0);
});

function boundsFor(field, layers) {
  const check = DH.gapBounds(field, layers);
  let result;
  do { result = check.next(); } while (!result.done);
  return result.value;
}

test("the geometric check distinguishes complete coverage from a missed positive gap", () => {
  for (const m of [-67, -15]) {
    const field = DH.fieldFor(m);
    const layers = DH.denominators(field, 128).map(({ p }) => DH.layerFor(field, p, true));
    assert.equal(DH.countGaps(field, layers, 1, 262144), 0);
    const { lower, upper } = boundsFor(field, layers);
    if (m === -67) assert.equal(upper, 0);
    else assert.ok(0 < lower && lower <= upper && upper < 1e-6);
  }
});

test("area bounds bracket an independently known gap fraction", () => {
  const field = DH.fieldFor(-67);
  const { lower, upper } = boundsFor(field, [DH.layerFor(field, 1, false)]);
  const exact = 1 - (Math.sqrt(3) / 2 + Math.PI / 3) / field.height;
  assert.ok(lower <= exact && exact <= upper);
  assert.ok(upper - lower < 0.02);
});

test("the larger cutoff includes 2⁸ in Full and includes inert primes above 128 in Prime", () => {
  const field = DH.fieldFor(-67);
  const entries = DH.denominators(field, 256);
  assert.deepEqual(entries.at(-1), { p: 256, prime: false });
  assert.ok(entries.some(({ p, prime }) => p > 128 && prime));
  assert.equal(boundsFor(field, entries.map(({ p }) => DH.layerFor(field, p, true))).upper, 0);
});
