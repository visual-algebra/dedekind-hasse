"use strict";

(() => {
  const el = id => document.getElementById(id);
  const signed = number => String(number).replace("-", "−");
  const QUICK = 8192;
  const REFINED = 262144;
  let field = DH.fieldFor(-67);
  const maxLimit = Number(el("limit").max);
  function defaultLimit(field) {
    const eligible = DH.denominators(field, maxLimit);
    return eligible[11]?.p ?? maxLimit;
  }
  let customLimit = null;
  let limit = defaultLimit(field);
  let choices = DH.denominators(field, limit);
  let selected = new Set([1]);
  let preset = "manual";
  let layers = [DH.layerFor(field, 1, false)];
  let style = "both";
  let sampling = null;
  let timer = 0;
  const unitOnly = () => layers.length === 1 && layers[0].p === 1;

  function unitCoverHasOpenGap() {
    // Squared covering radius at the rectangular cell center, or at the
    // circumcenter of the triangle with vertices 0, 1, ω in a staggered row.
    const d = BigInt(-field.m);
    return field.shift ? (d + 1n) ** 2n > 16n * d : 1n + d > 4n;
  }

  function revealCoverage() {
    const unit = unitOnly();
    const gap = unitCoverHasOpenGap();
    const conclusion = unit ? " is norm-Euclidean." : gap
      ? " is a principal ideal domain but is not Euclidean." : " is a principal ideal domain.";
    el("finding").innerHTML = `<math><msub><mi>R</mi><mn>${signed(field.m)}</mn></msub></math>` + conclusion;
    el("explanation").textContent = unit
      ? "Every point is strictly within one unit of a ring element. Choosing that element as the quotient makes the remainder smaller in norm."
      : "The selected Dedekind–Hasse disks cover the plane. The Dedekind–Hasse criterion then implies that every ideal is principal." +
        (gap ? " The unit disks alone leave an open gap. By Euclid’s trap this rules out every Euclidean algorithm for this ring." : "");
    el("discovery").hidden = false;
  }

  const lineWidths = [0.05, 0.15, 0.25, 0.375, 0.5, 0.75, 1, 2, 3];

  function plotSettings() {
    return {
      field, layers, style,
      boundaryWidth: lineWidths[el("boundary-width").valueAsNumber],
      lineOpacity: el("line-darkness").valueAsNumber / 100,
      highlight: el("highlight").checked,
      centers: el("centers").checked,
      region: el("region").checked,
    };
  }
  const plot = new ArrangementPlot(el("plane"), plotSettings());

  function drawLegend() {
    const legend = el("legend");
    const items = [];
    for (const layer of layers) {
      const item = document.createElement("span");
      const swatch = document.createElement("i");
      const color = layerColor(layer.p);
      swatch.style.borderColor = style === "fill" ? "transparent" : color.stroke;
      swatch.style.background = style === "outline" ? "transparent" : color.fill;
      item.append(swatch, "p = " + layer.p);
      items.push(item);
    }
    if (!layers.length) items.push("No disks selected");
    if (el("region").checked) {
      const item = document.createElement("span");
      const swatch = document.createElement("i");
      swatch.className = "region-key";
      item.append(swatch, "Fundamental region");
      items.push(item);
    }
    legend.replaceChildren(...items);
  }

  function updatePlot() {
    plot.setArrangement(plotSettings());
    drawLegend();
    const active = layers.map(layer => layer.p).join(", ") || "none";
    el("plane").setAttribute("aria-label", "Complex plane for m = " + signed(field.m) + ". Active denominators: " + active + ".");
  }

  function sampleChunk() {
    const deadline = performance.now() + 9;
    do {
      const count = Math.min(256, sampling.target - sampling.done);
      sampling.gaps += DH.countGaps(field, layers, sampling.done + 1, count);
      sampling.done += count;
    } while (sampling.done < sampling.target && performance.now() < deadline);
    if (sampling.done < sampling.target) {
      if (sampling.target === REFINED) {
        const percent = Math.floor(10 * sampling.done / REFINED) * 10;
        if (sampling.progress !== percent) {
          el("gap-status").textContent = "Refining estimate · " + percent + "% sampled";
          sampling.progress = percent;
        }
      }
      timer = setTimeout(sampleChunk, 0);
      return;
    }
    timer = 0;
    const refined = sampling.target === REFINED;
    if (!sampling.gaps || (refined && sampling.gaps < 16)) {
      el("calculate").disabled = true;
      if (!sampling.gaps) el("gap-value").textContent = "0.0";
      sampling.geometry = DH.gapBounds(field, layers);
      el("gap-status").textContent = "Checking disk coverage over one period…";
      timer = setTimeout(checkCoverage, 0);
      return;
    }
    const fraction = sampling.gaps / sampling.done;
    const digits = refined ? 4 : 3;
    const estimate = fraction > 0 && fraction < 0.5 * 10 ** -digits ? fraction.toExponential(1) : fraction.toFixed(digits);
    el("gap-value").textContent = "≈ " + estimate;
    const size = sampling.done.toLocaleString("en-US");
    el("gap-status").textContent = (refined ? "Refined estimate" : "Initial estimate") + " · " + size + " samples";
    el("calculate").disabled = refined;
  }

  function boundLabel(value, upper) {
    if (value === 0 || value === 1) return String(value);
    // Round outward so the displayed interval still contains the true area.
    const scale = 10 ** (2 - Math.floor(Math.log10(value)));
    const rounded = upper ? Math.ceil(value * scale + 1e-12) : Math.floor(value * scale - 1e-12);
    return Number((rounded / scale).toPrecision(3)).toString();
  }

  function checkCoverage() {
    const deadline = performance.now() + 9;
    let result;
    do {
      result = sampling.geometry.next();
    } while (!result.done && performance.now() < deadline);
    if (!result.done) {
      timer = setTimeout(checkCoverage, 0);
      return;
    }
    timer = 0;
    const { lower, upper } = result.value;
    if (upper === 0) {
      revealCoverage();
      el("gap-value").textContent = "0.0";
      el("gap-status").textContent = "Full coverage verified over one lattice period";
    } else {
      el("gap-value").textContent = "≤ " + boundLabel(upper, true);
      el("gap-status").textContent = lower > 0
        ? "Positive gap area verified · at least " + boundLabel(lower, false) + " of the plane"
        : "Geometric upper bound · smaller gaps remain possible";
    }
  }

  function restartEstimate() {
    clearTimeout(timer);
    el("discovery").hidden = true;
    el("reason").open = false;
    el("calculate-label").textContent = "Calculate gap proportion";
    el("calculate").disabled = true;
    if (!layers.length) {
      sampling = null;
      el("gap-value").textContent = "1";
      el("gap-status").textContent = "No disks selected · the entire plane is uncovered";
      return;
    }
    sampling = { done: 0, gaps: 0, target: QUICK, progress: -1 };
    el("gap-value").textContent = "…";
    el("gap-status").textContent = "Sampling one fundamental region…";
    timer = setTimeout(sampleChunk, 0);
  }
  el("calculate").addEventListener("click", () => {
    if (!sampling || sampling.target === REFINED) return;
    el("calculate").disabled = true;
    sampling.target = REFINED;
    timer = setTimeout(sampleChunk, 0);
  });

  function updateSelection() {
    layers = choices.filter(({ p }) => selected.has(p)).map(({ p }) => DH.layerFor(field, p, el("filter").checked));
    for (const button of el("denominators").children) {
      button.setAttribute("aria-pressed", String(selected.has(Number(button.value))));
    }
    el("full").setAttribute("aria-pressed", String(preset === "full"));
    el("prime").setAttribute("aria-pressed", String(preset === "prime"));
    el("minkowski").setAttribute("aria-pressed", String(preset === "minkowski"));
    updatePlot();
    restartEstimate();
  }

  function makeButtons() {
    const items = choices.map(({ p, prime }) => {
      const button = document.createElement("button");
      button.className = "denom";
      button.value = String(p);
      button.textContent = String(p);
      const kind = p === 1 ? "Unit disks" : prime ? "Inert prime" : "Product of inert primes";
      button.title = kind + " · radius " + (p === 1 ? "1" : "1/" + p);
      button.setAttribute("aria-label", "Denominator " + p + ". " + button.title);
      const color = layerColor(p);
      button.style.setProperty("--stroke", color.stroke);
      button.style.setProperty("--tint", color.tint);
      return button;
    });
    el("denominators").replaceChildren(...items);
  }

  function updateChoices() {
    const bound = DH.minkowskiLimit(field);
    el("minkowski").title = "Select displayed denominators through p = " + bound + " (inclusive).";
    choices = DH.denominators(field, limit);
    makeButtons();
    applyPreset();
  }

  function applyPreset() {
    const bound = DH.minkowskiLimit(field);
    const included = choices.filter(({ p, prime }) => {
      if (preset === "manual") return selected.has(p);
      if (preset === "minkowski") return p <= bound;
      return preset !== "prime" || p === 1 || prime;
    });
    selected = new Set(included.map(({ p }) => p));
    updateSelection();
  }
  el("denominators").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const p = Number(button.value);
    if (selected.has(p)) selected.delete(p);
    else selected.add(p);
    preset = "manual";
    updateSelection();
  });
  for (const mode of ["full", "prime", "minkowski"]) {
    el(mode).addEventListener("click", () => {
      preset = mode;
      el("limit-error").textContent = "";
      applyPreset();
    });
  }
  el("clear").addEventListener("click", () => {
    selected.clear();
    preset = "manual";
    updateSelection();
  });

  el("limit").addEventListener("change", () => {
    const input = el("limit");
    if (!input.validity.valid) {
      input.value = String(limit);
      el("limit-error").textContent = "Use a whole number from 1 to " + input.max + ". The limit is still " + limit + ".";
      return;
    }
    el("limit-error").textContent = "";
    limit = input.valueAsNumber;
    customLimit = limit;
    updateChoices();
  });
  el("limit").addEventListener("keydown", event => {
    if (event.key === "Enter") event.currentTarget.blur();
  });

  function showBasis() {
    const radical = field.m === -1 ? "<mi>i</mi>" : "<msqrt><mn>" + signed(field.m) + "</mn></msqrt>";
    const omega = field.shift ? "<mfrac><mrow><mn>1</mn><mo>+</mo>" + radical + "</mrow><mn>2</mn></mfrac>" : radical;
    el("basis").innerHTML = `<span class="basis-row"><math displaystyle="true"><msub><mi>R</mi><mn>${signed(field.m)}</mn></msub><mo>=</mo><mi>ℤ</mi><mo>+</mo><mi>ℤ</mi><mi>ω</mi><mo>,</mo><mspace width="1.1em"/><mi>ω</mi><mo>=</mo>${omega}</math></span>
      <span class="basis-row"><math displaystyle="true"><mi>Δ</mi><mo>=</mo><mn>${signed(field.discriminant)}</mn><mo>,</mo><mspace width="1.1em"/><msqrt><mfrac><mrow><mo>|</mo><mi>Δ</mi><mo>|</mo></mrow><mn>3</mn></mfrac></msqrt><mo>≈</mo><mn>${Math.sqrt(Math.abs(field.discriminant) / 3).toFixed(4)}</mn></math></span>`;
  }
  function chooseField(m) {
    field = DH.fieldFor(m);
    selected = new Set([1]);
    preset = "manual";
    limit = customLimit ?? defaultLimit(field);
    el("limit").value = String(limit);
    showBasis();
    updateChoices();
  }
  el("field").addEventListener("change", () => {
    const custom = el("field").value === "custom";
    el("custom-field").hidden = !custom;
    el("field-error").textContent = "";
    el("custom-m").removeAttribute("aria-invalid");
    if (custom) el("custom-m").focus();
    else chooseField(Number(el("field").value));
  });
  el("custom-field").addEventListener("submit", event => {
    event.preventDefault();
    const input = el("custom-m");
    const value = input.value.trim().replace(/^−/, "-");
    const m = Number(value);
    if (!/^-\d+$/.test(value) || !DH.isNegativeSquarefree(m)) {
      input.setAttribute("aria-invalid", "true");
      el("field-error").textContent = /^-\d+$/.test(value) && !Number.isSafeInteger(m)
        ? "Choose an integer with absolute value at most 9,007,199,254,740,991."
        : "Enter a negative squarefree integer, such as −23.";
      return;
    }
    input.removeAttribute("aria-invalid");
    el("field-error").textContent = "";
    chooseField(m);
  });

  for (const radio of document.querySelectorAll('input[name="style"]')) {
    radio.addEventListener("change", () => {
      style = radio.value;
      el("line-darkness").disabled = style === "fill";
      el("boundary-width").disabled = style === "fill";
      updatePlot();
    });
  }
  el("line-darkness").addEventListener("input", event => {
    const label = event.currentTarget.value + "%";
    el("darkness-value").value = label;
    event.currentTarget.setAttribute("aria-valuetext", label);
    plot.setArrangement(plotSettings());
  });
  el("boundary-width").addEventListener("input", event => {
    const width = lineWidths[event.currentTarget.valueAsNumber];
    el("boundary-value").value = width + " px";
    event.currentTarget.setAttribute("aria-valuetext", width + " pixels");
    plot.setArrangement(plotSettings());
  });
  el("centers").addEventListener("change", updatePlot);
  el("highlight").addEventListener("change", updatePlot);
  el("region").addEventListener("change", updatePlot);
  el("filter").addEventListener("change", updateSelection);
  el("zoom-in").addEventListener("click", () => plot.zoom(1.5));
  el("zoom-out").addEventListener("click", () => plot.zoom(1 / 1.5));
  el("reset-view").addEventListener("click", () => plot.resetView());

  el("open-guide").addEventListener("click", () => el("guide-dialog").showModal());
  for (const button of document.querySelectorAll(".close-dialog")) {
    button.addEventListener("click", () => button.closest("dialog").close());
  }
  el("open-bounds").addEventListener("click", () => {
    const box = plot.layout();
    const values = { xmin: box.xMin, xmax: box.xMax, ymin: box.yMin, ymax: box.yMax };
    for (const [id, value] of Object.entries(values)) el(id).value = String(Number(value.toPrecision(13)));
    el("bounds-error").textContent = "";
    el("bounds-dialog").showModal();
  });
  el("bounds-form").addEventListener("submit", event => {
    event.preventDefault();
    const bounds = ["xmin", "xmax", "ymin", "ymax"].map(id => el(id).valueAsNumber);
    const [xMin, xMax, yMin, yMax] = bounds;
    if (bounds.some(value => !Number.isFinite(value) || Math.abs(value) > 1e9)) {
      el("bounds-error").textContent = "Each coordinate must be between −1 billion and 1 billion.";
      return;
    }
    if (xMax - xMin < 0.0001 || yMax - yMin < 0.0001) {
      el("bounds-error").textContent = "Each maximum must exceed its minimum by at least 0.0001.";
      return;
    }
    plot.setBounds(...bounds);
    el("bounds-dialog").close();
  });

  el("limit").value = String(limit);
  showBasis();
  updateChoices();
})();
