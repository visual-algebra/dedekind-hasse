const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const DH = require("../math.js");
const paintRow = vm.runInNewContext(fs.readFileSync(require.resolve("../plot.js"), "utf8") + "\nhighlightGapRow", { DH });

test("real-axis unit disks mask yellow while the -163 quarter and sixth rows follow the selection", () => {
  const field = DH.fieldFor(-163);
  function rowWithLimit(limit, heightFraction) {
    const layers = DH.denominators(field, limit).map(({ p }) => DH.layerFor(field, p, true));
    const pixels = new Uint8ClampedArray(4 * 128);
    paintRow(field, layers, heightFraction * field.height, 0, 1 / 128, pixels);
    return pixels.filter((_, index) => index % 4 === 3);
  }
  assert.ok(rowWithLimit(3, 0).every(alpha => alpha === 0));
  assert.ok(rowWithLimit(3, 1 / 4).every(alpha => alpha === 255));
  assert.ok(rowWithLimit(3, 1 / 6).every(alpha => alpha === 255));
  assert.ok(rowWithLimit(4, 1 / 4).every(alpha => alpha === 0));
  assert.ok(rowWithLimit(6, 1 / 6).every(alpha => alpha === 0));
});

test("only uncovered pixels turn yellow, including on translated and filtered rows", () => {
  for (const m of [-5, -67]) {
    const field = DH.fieldFor(m);
    const full = DH.denominators(field, 256).map(({ p }) => DH.layerFor(field, p, true));
    for (const layers of [[], [DH.layerFor(field, 1, true)], [DH.layerFor(field, 4, true)], full]) {
      for (const y of [-field.height, -0.9, 0, 0.93, 2.09, 4.47]) {
        const pixels = new Uint8ClampedArray(128 * 4);
        const start = -0.68, step = 0.041;
        paintRow(field, layers, y, start, step, pixels);
        for (let i = 0; i < 128; i++) {
          const covered = DH.isCovered(field, layers, start + i * step, y);
          assert.deepEqual([...pixels.subarray(4*i, 4*i+4)], covered ? [0,0,0,0] : [255,255,0,255]);
        }
      }
    }
  }
});
