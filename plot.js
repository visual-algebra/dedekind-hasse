"use strict";

function layerColor(p) {
  const firstHues = [165, 18, 229, 43, 302, 202, 341, 82, 260, 8, 136, 210];
  const hue = firstHues[p - 1] ?? Math.round((p * 137.508) % 360);
  return {
    stroke: "hsl(" + hue + " 42% 33%)",
    fill: "hsl(" + hue + " 40% 73% / 0.59)",
    tint: "hsl(" + hue + " 40% 88%)",
  };
}

function niceTickStep(scale) {
  const wanted = 58 / scale;
  const power = 10 ** Math.floor(Math.log10(wanted));
  const units = wanted / power;
  if (units < 1.5) return power;
  if (units < 3.5) return 2 * power;
  if (units < 7.5) return 5 * power;
  return 10 * power;
}

function tickLabel(value, step) {
  if (Math.abs(value) < step * 1e-6) return "0";
  const digits = Math.min(8, Math.max(0, -Math.floor(Math.log10(step))));
  const label = Math.abs(value) >= 1e6 ? value.toExponential(1) : value.toFixed(digits);
  return label.replaceAll("-", "−");
}

// left and top are screen distances relative to the lattice origin. A strip
// of neighboring centers outside each edge supplies the disks crossing it.
function paintDisks(ctx, layer, radius, rect, settings, pointsOnly) {
  const { field, style, centers, boundaryWidth } = settings;
  const circles = pointsOnly ? null : new Path2D();
  const points = (pointsOnly || (centers && layer.p !== 1)) ? new Path2D() : null;
  const lineWidth = boundaryWidth * Math.min(1, radius * 0.14);
  const padding = radius + lineWidth;
  const rowStep = field.height * radius;
  const first = Math.ceil((rect.top - padding) / rowStep);
  const last = Math.floor((rect.top + rect.height + padding) / rowStep);
  for (let row = first; row <= last; row++) {
    const b = -row; // Canvas y increases downward.
    if (!DH.hasRow(layer, b)) continue;
    const offset = ((b * field.shift) % 1) * radius;
    const y = row * rowStep - rect.top;
    const firstColumn = Math.ceil((rect.left - padding - offset) / radius);
    const lastColumn = Math.floor((rect.left + rect.width + padding - offset) / radius);
    for (let a = firstColumn; a <= lastColumn; a++) {
      const x = a * radius + offset - rect.left;
      circles?.moveTo(x + radius, y);
      circles?.arc(x, y, radius, 0, 2 * Math.PI);
      if (points) {
        const dot = Math.min(2.3, radius * 0.14);
        points.moveTo(x + dot, y);
        points.arc(x, y, dot, 0, 2 * Math.PI);
      }
    }
  }
  const color = layerColor(layer.p);
  if (circles && style !== "outline") {
    ctx.fillStyle = color.fill;
    ctx.fill(circles);
  }
  if (circles && style !== "fill") {
    ctx.save();
    ctx.globalAlpha = settings.lineOpacity;
    ctx.strokeStyle = color.stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke(circles);
    ctx.restore();
  }
  if (points) {
    ctx.fillStyle = color.stroke;
    ctx.fill(points);
  }
}

// Paint only uncovered samples into a transparent RGBA row. Do all vertical
// distance tests once per scanline, including disks centered off screen.
function highlightGapRow(field, layers, y, firstX, stepX, pixels) {
  const partialRows = [];
  for (const layer of layers) {
    const py = layer.p * y;
    const last = Math.floor((py + 1) / field.height);
    for (let b = Math.ceil((py - 1) / field.height); b <= last; b++) {
      if (!DH.hasRow(layer, b)) continue;
      const widthSquared = 1 - (py - b * field.height) ** 2;
      if (widthSquared > 0.25) return; // Every x is within 1/2 of a column.
      if (widthSquared > 0) partialRows.push({ p: layer.p, shift: b * field.shift, widthSquared });
    }
  }
  for (let column = 0; column < pixels.length / 4; column++) {
    const x = firstX + column * stepX;
    let covered = false;
    for (const row of partialRows) {
      const scaled = row.p * x - row.shift;
      if ((scaled - Math.round(scaled)) ** 2 < row.widthSquared) {
        covered = true;
        break;
      }
    }
    if (!covered) {
      const index = 4 * column;
      pixels[index] = pixels[index + 1] = pixels[index + 3] = 255;
    }
  }
}

function periodInView(rect, periodX, periodY) {
  return {
    width: Math.min(periodX, rect.width), height: Math.min(periodY, rect.height),
    left: periodX <= rect.width ? 0 : rect.left,
    top: periodY <= rect.height ? 0 : rect.top,
  };
}

function fillWithTile(ctx, tile, tileBox, box, rect) {
  const anchorX = box.left + (tileBox.left - rect.left) % tileBox.width;
  const anchorY = box.top + (tileBox.top - rect.top) % tileBox.height;
  tile.pattern.setTransform(new DOMMatrix([
    tileBox.width / tile.image.width, 0, 0, tileBox.height / tile.image.height, anchorX, anchorY,
  ]));
  ctx.fillStyle = tile.pattern;
  ctx.fillRect(box.left, box.top, box.width, box.height);
}

class ArrangementPlot {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.settings = settings;
    this.tiles = new Map();
    this.pointers = new Map();
    this.resetView();
    this.resizeObserver = new ResizeObserver(() => this.invalidate());
    this.resizeObserver.observe(canvas);
    this.bindNavigation();
  }

  setArrangement(settings) {
    const newField = settings.field.m !== this.settings.field.m;
    if (newField || settings.layers !== this.settings.layers) this.gapTile = null;
    this.settings = settings;
    this.tiles.clear();
    if (newField) this.resetView();
    this.invalidate();
  }

  resetView() {
    const field = this.settings.field;
    this.view = {
      x: (1 + field.shift) / 2, y: field.height / 2,
      spanY: field.height + 2.75, spanX: null,
    };
    this.invalidate();
  }

  layout() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const leftMargin = w < 520 ? 39 : 45;
    const availableW = Math.max(1, w - leftMargin - 17);
    const availableH = Math.max(1, h - 52);
    const { x, y, spanX, spanY } = this.view;
    const scale = Math.min(availableH / spanY, spanX ? availableW / spanX : Infinity);
    const width = spanX ? spanX * scale : availableW;
    const height = spanY * scale;
    const left = leftMargin + (availableW - width) / 2;
    const top = 20 + (availableH - height) / 2;
    const xMin = x - width / scale / 2;
    const yMax = y + spanY / 2;
    return {
      left, top, width, height, scale,
      right: left + width, bottom: top + height,
      xMin, xMax: x + width / scale / 2, yMin: y - spanY / 2, yMax,
      originX: left - xMin * scale, originY: top + yMax * scale,
    };
  }

  setBounds(xMin, xMax, yMin, yMax) {
    this.view = { x: (xMin + xMax) / 2, y: (yMin + yMax) / 2, spanX: xMax - xMin, spanY: yMax - yMin };
    this.invalidate();
  }

  invalidate() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  draw() {
    const { canvas, ctx } = this;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.fillStyle = "#fcfcf5";
    ctx.fillRect(0, 0, w, h);
    const box = this.layout();
    const step = niceTickStep(box.scale);
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.left, box.top, box.width, box.height);
    ctx.clip();
    if (this.settings.highlight) this.drawGaps(box, dpr);
    this.grid(box, step / 4, "#e9ece2", 0.7);
    this.grid(box, step, "#d5ddcf", 1);
    for (const layer of this.settings.layers) this.drawLayer(layer, box, dpr);
    ctx.beginPath();
    ctx.moveTo(box.originX, box.top);
    ctx.lineTo(box.originX, box.bottom);
    ctx.moveTo(box.left, box.originY);
    ctx.lineTo(box.right, box.originY);
    ctx.strokeStyle = "#798a7c";
    ctx.lineWidth = 1;
    ctx.stroke();
    if (this.settings.region) this.drawRegion(box);
    this.drawLayer({ p: 1, rows: null }, box, dpr, true);
    ctx.restore();
    this.drawLabels(box, step);
  }

  grid(box, step, color, width) {
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = Math.ceil(box.xMin / step); i <= Math.floor(box.xMax / step); i++) {
      const x = box.left + (i * step - box.xMin) * box.scale;
      ctx.moveTo(x, box.top);
      ctx.lineTo(x, box.bottom);
    }
    for (let i = Math.ceil(box.yMin / step); i <= Math.floor(box.yMax / step); i++) {
      const y = box.top + (box.yMax - i * step) * box.scale;
      ctx.moveTo(box.left, y);
      ctx.lineTo(box.right, y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  drawGaps(box, dpr) {
    const { field, layers } = this.settings;
    const rect = { left: box.left - box.originX, top: box.top - box.originY, width: box.width, height: box.height };
    const tileBox = periodInView(rect, box.scale, box.scale * field.height * (field.shift ? 2 : 1));
    const key = [box.scale, tileBox.width, tileBox.height, tileBox.left, tileBox.top, dpr].join("/");
    if (this.gapTile?.key !== key) {
      const image = document.createElement("canvas");
      image.width = Math.max(6, Math.ceil(tileBox.width * dpr));
      image.height = Math.max(6, Math.ceil(tileBox.height * dpr));
      const local = image.getContext("2d");
      const pixels = local.createImageData(image.width, image.height);
      const stepX = tileBox.width / image.width / box.scale;
      const firstX = tileBox.left / box.scale + stepX / 2;
      const stride = 4 * image.width;
      for (let j = 0; j < image.height; j++) {
        const y = -(tileBox.top + (j + 0.5) * tileBox.height / image.height) / box.scale;
        highlightGapRow(field, layers, y, firstX, stepX, pixels.data.subarray(j * stride, (j + 1) * stride));
      }
      local.putImageData(pixels, 0, 0);
      this.gapTile = { key, image, pattern: this.ctx.createPattern(image, "repeat") };
    }
    fillWithTile(this.ctx, this.gapTile, tileBox, box, rect);
  }

  drawLayer(layer, box, dpr, pointsOnly = false) {
    const { field } = this.settings;
    const radius = box.scale / layer.p;
    const rowStep = radius * field.height;
    const rect = { left: box.left - box.originX, top: box.top - box.originY, width: box.width, height: box.height };
    const visibleCount = (box.width / radius + 4) * (box.height / rowStep + 4);
    const ctx = this.ctx;
    if (visibleCount < 1100 && radius >= 1) {
      ctx.save();
      ctx.translate(box.left, box.top);
      paintDisks(ctx, layer, radius, rect, this.settings, pointsOnly);
      ctx.restore();
      return;
    }

    // Dense layers repeat every column. In the vertical direction the row
    // mask repeats after p rows and a half-integral basis alternates shifts.
    // Rasterize at most one repeat, cropped to the viewport for tall fields.
    let rows = layer.rows ? layer.p : 1;
    if (field.shift && rows % 2) rows *= 2;
    const tileBox = periodInView(rect, radius, rows * rowStep);
    const key = [radius, tileBox.width, tileBox.height, tileBox.left, tileBox.top, dpr].join("/");
    const tileId = pointsOnly ? "lattice" : layer.p;
    let tile = this.tiles.get(tileId);
    if (tile?.key !== key) {
      const image = document.createElement("canvas");
      image.width = Math.max(6, Math.ceil(tileBox.width * dpr));
      image.height = Math.max(6, Math.ceil(tileBox.height * dpr));
      const local = image.getContext("2d");
      local.scale(image.width / tileBox.width, image.height / tileBox.height);
      paintDisks(local, layer, radius, tileBox, this.settings, pointsOnly);
      tile = { key, image, pattern: ctx.createPattern(image, "repeat") };
      this.tiles.set(tileId, tile);
    }
    fillWithTile(ctx, tile, tileBox, box, rect);
  }

  drawRegion(box) {
    const { ctx } = this;
    const { shift, height } = this.settings.field;
    const x = box.originX, y = box.originY, s = box.scale;
    const corners = [[x, y], [x + s, y], [x + (1 + shift) * s, y - height * s], [x + shift * s, y - height * s]];
    ctx.beginPath();
    ctx.moveTo(...corners[0]);
    for (const point of corners.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.fillStyle = "rgba(178, 139, 68, 0.07)";
    ctx.fill();
    ctx.strokeStyle = "#946c30";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#946c30";
    for (const [cx, cy] of corners) ctx.fillRect(cx - 2, cy - 2, 4, 4);
    if (s > 22) {
      ctx.fillStyle = "#73521e";
      ctx.font = "italic 16px Georgia, serif";
      ctx.fillText("ω", corners[3][0] - 15, corners[3][1] - 5);
    }
  }

  drawLabels(box, step) {
    const ctx = this.ctx;
    ctx.fillStyle = "#56655b";
    ctx.font = '11px "IBM Plex Mono", Menlo, Consolas, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = Math.ceil(box.xMin / step); i <= Math.floor(box.xMax / step); i++) {
      const x = box.left + (i * step - box.xMin) * box.scale;
      if (x <= box.right - 12) ctx.fillText(tickLabel(i * step, step), x, box.bottom + 15);
    }
    ctx.textAlign = "right";
    for (let i = Math.ceil(box.yMin / step); i <= Math.floor(box.yMax / step); i++) {
      const y = box.top + (box.yMax - i * step) * box.scale;
      ctx.fillText(tickLabel(i * step, step), box.left - 7, y);
    }
    ctx.font = "italic 14px Georgia, serif";
    ctx.fillText("Re", box.right + 3, box.bottom + 15);
    ctx.fillText("Im", box.left - 5, box.top - 10);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  zoom(factor, anchor) {
    const box = this.layout();
    const view = this.view;
    const width = box.xMax - box.xMin;
    const smallerSpan = Math.min(width, view.spanY);
    const largerSpan = Math.max(width, view.spanY);
    const maxSpan = Math.max(1e4, this.settings.field.height * 8, largerSpan);
    const ratio = Math.max(0.0001 / smallerSpan, Math.min(maxSpan / largerSpan, 1 / factor));
    const x = anchor ? box.xMin + (anchor.x - box.left) / box.scale : view.x;
    const y = anchor ? box.yMax - (anchor.y - box.top) / box.scale : view.y;
    view.x = this.clampCoordinate(x + (view.x - x) * ratio);
    view.y = this.clampCoordinate(y + (view.y - y) * ratio);
    view.spanY *= ratio;
    if (view.spanX) view.spanX *= ratio;
    this.invalidate();
  }

  pan(dx, dy) {
    const scale = this.layout().scale;
    this.view.x = this.clampCoordinate(this.view.x - dx / scale);
    this.view.y = this.clampCoordinate(this.view.y + dy / scale);
    this.invalidate();
  }

  clampCoordinate(value) {
    return Math.max(-1e9, Math.min(1e9, value));
  }

  bindNavigation() {
    const canvas = this.canvas;
    const position = event => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    canvas.addEventListener("wheel", event => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
      const delta = Math.max(-200, Math.min(200, event.deltaY * unit));
      this.zoom(Math.exp(-delta * (event.ctrlKey ? 0.012 : 0.0025)), position(event));
    }, { passive: false });
    canvas.addEventListener("pointerdown", event => {
      if (event.button !== 0 || this.pointers.size >= 2) return;
      canvas.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, position(event));
    });
    canvas.addEventListener("pointermove", event => {
      const previous = this.pointers.get(event.pointerId);
      if (!previous) return;
      const next = position(event);
      const other = [...this.pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
      this.pointers.set(event.pointerId, next);
      if (!other) {
        this.pan(next.x - previous.x, next.y - previous.y);
        return;
      }
      const before = Math.hypot(previous.x - other.x, previous.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before < 1 || after < 1) return;
      this.zoom(after / before, { x: (previous.x + other.x) / 2, y: (previous.y + other.y) / 2 });
      this.pan((next.x - previous.x) / 2, (next.y - previous.y) / 2);
    });
    canvas.addEventListener("lostpointercapture", event => this.pointers.delete(event.pointerId));
    canvas.addEventListener("keydown", event => {
      const moves = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
      if (moves[event.key]) this.pan(...moves[event.key]);
      else if (["+", "="].includes(event.key)) this.zoom(1.4);
      else if (event.key === "-") this.zoom(1 / 1.4);
      else if (event.key === "Home") this.resetView();
      else return;
      event.preventDefault();
    });
  }
}
