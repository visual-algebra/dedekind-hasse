"use strict";

const DH = (() => {
  function isNegativeSquarefree(m) {
    if (!Number.isSafeInteger(m) || m >= 0) return false;
    let rest = -m;
    for (let factor = 2; factor * factor <= rest; factor += factor === 2 ? 1 : 2) {
      if (rest % factor !== 0) continue;
      rest /= factor;
      if (rest % factor === 0) return false;
    }
    return true;
  }

  function fieldFor(m) {
    const halfBasis = (m % 4 + 4) % 4 === 1;
    return {
      m,
      discriminant: halfBasis ? m : 4 * m,
      shift: halfBasis ? 0.5 : 0,
      height: Math.sqrt(-m) / (halfBasis ? 2 : 1),
      trace: halfBasis ? 1 : 0,
      norm: halfBasis ? (1 - m) / 4 : -m,
      heightNumerator: halfBasis ? 1 : 2,
    };
  }

  function minkowskiLimit(field) {
    return Math.floor(Math.sqrt(Math.abs(field.discriminant) / 3));
  }

  // The integral basis is 1, ω. Its quadratic polynomial is irreducible
  // modulo a prime exactly when it has no root, including in characteristic 2.
  function isInertPrime(field, prime) {
    const constant = field.norm % prime;
    for (let t = 0; t < prime; t++) {
      if ((t * t - field.trace * t + constant) % prime === 0) return false;
    }
    return true;
  }

  function denominators(field, limit) {
    const allowed = new Set([1]);
    const entries = [{ p: 1, prime: false }];
    for (let p = 2; p <= limit; p++) {
      let factor = 2;
      while (factor * factor <= p && p % factor !== 0) factor++;
      const prime = factor * factor > p;
      const include = prime ? isInertPrime(field, p) : allowed.has(factor) && allowed.has(p / factor);
      if (include) {
        entries.push({ p, prime });
        allowed.add(p);
      }
    }
    return entries;
  }

  function gcd(a, b) {
    while (b) [a, b] = [b, a % b];
    return a;
  }

  function layerFor(field, p, filter) {
    let rows = null;
    if (filter && p > 1) {
      // A lattice row b has k = b for a half-integral basis and k = 2b otherwise.
      rows = Uint8Array.from({ length: p }, (_, b) => gcd(field.heightNumerator * b, p) === 1);
    }
    return { p, rows };
  }

  function hasRow(layer, b) {
    if (!layer.rows) return true;
    const residue = b % layer.p;
    return Boolean(layer.rows[residue < 0 ? residue + layer.p : residue]);
  }

  function isCovered(field, layers, x, y) {
    for (const layer of layers) {
      // Scale the point by p. Only rows within one unit can reach it, and
      // on each such row it suffices to check the nearest horizontal center.
      const px = layer.p * x;
      const py = layer.p * y;
      const lastRow = Math.floor((py + 1) / field.height);
      for (let b = Math.ceil((py - 1) / field.height); b <= lastRow; b++) {
        if (!hasRow(layer, b)) continue;
        const column = px - b * field.shift;
        const dx = column - Math.round(column);
        const dy = py - b * field.height;
        if (dx * dx + dy * dy < 1) return true;
      }
    }
    return false;
  }

  function radicalInverse(index, base) {
    let value = 0;
    let place = 1 / base;
    while (index > 0) {
      value += (index % base) * place;
      index = Math.floor(index / base);
      place /= base;
    }
    return value;
  }

  function countGaps(field, layers, start, count) {
    let gaps = 0;
    for (let index = start; index < start + count; index++) {
      // Halton points in basis coordinates sample the whole parallelogram
      // uniformly. Refinement continues the same reproducible sequence.
      const u = radicalInverse(index, 2);
      const v = radicalInverse(index, 3);
      if (!isCovered(field, layers, u + field.shift * v, field.height * v)) gaps++;
    }
    return gaps;
  }

  // The rectangle [0,1] × [0,height] is one period up to a horizontal
  // shift at the top. Divide it in coordinates (x, y/height). Each cell
  // has sides 1/d in those coordinates, where d is a power of two.
  function classifyCell(field, layers, i, j, d) {
    const fourHeightSquared = -field.m * (field.shift ? 1 : 4);
    const threshold = 16 * d * d;
    let intersects = false;
    for (const layer of layers) {
      const p = layer.p;
      const mx = p * (2 * i + 1), my = p * (2 * j + 1);
      // Even for the shortest lattice row spacing, two additional rows
      // on either side suffice for a disk reaching the cell.
      const first = Math.floor(p * j / d) - 2;
      const last = Math.ceil(p * (j + 1) / d) + 2;
      for (let b = first; b <= last; b++) {
        if (!hasRow(layer, b)) continue;
        const dy = Math.abs(my - 2 * d * b);
        const nearY = Math.max(0, dy - p);
        if (fourHeightSquared * nearY * nearY >= threshold) continue;
        // On this row the center nearest the horizontal midpoint minimizes
        // both the farthest-corner distance and the distance to the rectangle.
        const shift = b * field.shift;
        const a = Math.round(mx / (2 * d) - shift);
        const dx = Math.abs(mx - 2 * d * (a + shift));
        const far = 4 * (dx + p) ** 2 + fourHeightSquared * (dy + p) ** 2;
        if (far < threshold) return "covered";
        const near = 4 * Math.max(0, dx - p) ** 2 + fourHeightSquared * nearY ** 2;
        if (near < threshold) intersects = true;
      }
    }
    return intersects ? "mixed" : "gap";
  }

  function* gapBounds(field, layers) {
    let lower = 0, upper = 1, checked = 0;
    let cells = [[0, 0]];
    // At depth 22 the squared-distance threshold is 2^48. All integer
    // terms near or below it and all dyadic area sums are exact in binary64.
    const maxDepth = 22;
    for (let depth = 0; depth <= maxDepth && cells.length; depth++) {
      const d = 2 ** depth;
      const weight = 1 / (d * d);
      const next = [];
      for (const [i, j] of cells) {
        const kind = classifyCell(field, layers, i, j, d);
        if (kind === "covered") upper -= weight;
        else if (kind === "gap") lower += weight;
        else if (depth < maxDepth) {
          next.push([2*i, 2*j], [2*i+1, 2*j], [2*i, 2*j+1], [2*i+1, 2*j+1]);
        }
        checked++;
        if (checked >= 120000 || (lower > 0 && upper - lower <= 0.02 * lower)) return { lower, upper, checked };
        if (checked % 32 === 0) yield { lower, upper, checked };
      }
      cells = next;
    }
    return { lower, upper, checked };
  }

  return { isNegativeSquarefree, fieldFor, minkowskiLimit, denominators, layerFor, hasRow, isCovered, countGaps, gapBounds };
})();

if (typeof module !== "undefined" && module.exports) module.exports = DH;
