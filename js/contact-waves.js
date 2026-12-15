// The SVG stays in place at rest. Sample its actual curves once on first interaction.
function enableContactWaves(footer) {
  const svg = footer.querySelector(".contact__stream");
  const { width, height } = svg.viewBox.baseVal;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  canvas.className = "contact__stream";
  canvas.hidden = true;
  canvas.setAttribute("aria-hidden", "true");
  svg.after(canvas);

  const step = 4;
  const columns = Math.floor(width / step) + 1;
  const pull = new Float32Array(columns);
  const displacement = new Float32Array(columns);
  const energy = new Float32Array(columns);
  const pulses = [];
  const cursor = { x: 0, y: 0, strength: 0 };
  let strands, spectrum, target, last, frame, previous, press;

  function sampleStrands() {
    const curves = Array.from(svg.querySelectorAll("#strands path"), path => {
      const length = path.getTotalLength();
      const samples = new Float32Array(columns);
      let column = 0;
      let a = path.getPointAtLength(0);
      // Bézier distance isn't linear in x. Resample to share one field across all strands.
      for (let s = step; s < length + step; s += step) {
        const b = path.getPointAtLength(Math.min(length, s));
        while (column < columns && column * step <= b.x) {
          samples[column] = a.y + (b.y - a.y) * (column * step - a.x) / (b.x - a.x);
          column++;
        }
        a = b;
      }
      return samples;
    });
    const result = [];
    for (const layer of svg.querySelectorAll("#ribbon use")) {
      const offset = layer.transform.baseVal[0]?.matrix.f ?? 0;
      const opacity = Number(layer.getAttribute("opacity"));
      for (const curve of curves) {
        result.push({ curve, offset, opacity, side: 1 });
        result.push({ curve, offset, opacity: opacity * .48, side: -1 });
      }
    }
    return result;
  }

  function prepare(bounds) {
    strands ??= sampleStrands();
    const scale = Math.min(2.5, bounds.width * Math.max(1.5, devicePixelRatio) / width);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    spectrum = ctx.createLinearGradient(0, 0, width, 0);
    spectrum.addColorStop(0, "rgba(108,236,255,0)");
    spectrum.addColorStop(.38, "rgba(108,236,255,.77)");
    spectrum.addColorStop(.65, "#869fff");
    spectrum.addColorStop(1, "#da8bff");
  }

  function excite(x, power, now) {
    if (pulses.length >= 5) pulses.shift();
    pulses.push({ x, power, start: now });
  }

  function updateField(now) {
    while (pulses.length && now - pulses[0].start > 1650) pulses.shift();
    for (let j = 0; j < columns; j++) {
      const x = j * step;
      pull[j] = cursor.strength * Math.exp(-(((x - cursor.x) / 83) ** 2));
      let y = 0;
      let shine = 0;
      // Each pluck launches two travelling packets with a bright crest and a fading tail.
      for (const pulse of pulses) {
        const age = (now - pulse.start) / 1000;
        const d = Math.abs(x - pulse.x) - age * 425;
        const amplitude = pulse.power * Math.exp(-age * 1.95 - d * d / 2800);
        y += amplitude * Math.sin(d * .072) * 32;
        shine += amplitude * Math.exp(-d * d / 330);
      }
      displacement[j] = 48 * Math.tanh(y / 48);
      energy[j] = Math.min(1, shine) * Math.min(1, x / 120, (width - x) / 48);
    }
  }

  function strandY({ curve, offset, side, opacity }, j) {
    const rest = side > 0 ? curve[j] + offset : 292 - curve[j] - offset;
    const dy = cursor.y - rest;
    const tension = pull[j] * Math.exp(-dy * dy / 22800);
    const knot = side * (8 + offset * .48) * Math.cos((j * step - cursor.x) * .045);
    return rest + tension * (.96 * dy + knot) + side * displacement[j] * (.52 + opacity * .6);
  }

  function spark(x, y, alpha, side) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 30);
    glow.addColorStop(0, "#ffffff");
    glow.addColorStop(.075, side > 0 ? "#84faff" : "#d0acff");
    glow.addColorStop(.32, side > 0 ? "#54cbff65" : "#b387ff65");
    glow.addColorStop(1, "#79b9ff00");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = glow;
    ctx.fillRect(x - 30, y - 30, 60, 60);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, 1.6, 0, 2 * Math.PI);
    ctx.fill();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = spectrum;
    for (const strand of strands) {
      ctx.beginPath();
      for (let j = 0; j < columns; j++) {
        ctx.lineTo(j * step, strandY(strand, j));
      }
      ctx.globalAlpha = strand.opacity;
      ctx.stroke();
    }
    // Tint the threads themselves, without filling the empty space between them.
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = "#daf7ff";
    for (let j = 0; j < columns; j++) {
      ctx.globalAlpha = Math.min(.96, energy[j] + pull[j] * .54);
      ctx.fillRect(j * step, 0, step, height);
    }
    ctx.globalCompositeOperation = "lighter";
    // Two leading threads carry the light. The remaining strands catch the reflection.
    const focus = Math.round(cursor.x / step);
    for (let j = 1; j < columns - 1; j++) {
      const peak = energy[j] > .05 && energy[j] >= energy[j - 1] && energy[j] > energy[j + 1];
      if (!peak && j !== focus) continue;
      const intensity = Math.min(1, peak ? 1.6 * energy[j] : .8 * pull[j]);
      for (const strand of [strands[0], strands[1]]) {
        const x = j * step;
        const trail = ctx.createLinearGradient(x - 54, 0, x + 54, 0);
        trail.addColorStop(0, "#93cfff00");
        trail.addColorStop(.5, strand.side > 0 ? "#8cffff" : "#d5afff");
        trail.addColorStop(1, "#93cfff00");
        ctx.globalAlpha = intensity;
        ctx.strokeStyle = trail;
        ctx.beginPath();
        for (let k = Math.max(0, j - 14); k <= Math.min(columns - 1, j + 14); k++) {
          ctx.lineTo(k * step, strandY(strand, k));
        }
        ctx.stroke();
        spark(x, strandY(strand, j), intensity, strand.side);
      }
    }
  }

  function reset() {
    cancelAnimationFrame(frame);
    frame = previous = target = last = press = undefined;
    cursor.strength = 0;
    pulses.length = 0;
    canvas.hidden = true;
    svg.style.visibility = "";
  }

  function render(now) {
    frame = undefined;
    const dt = previous ? Math.min(now - previous, 60) : 16;
    previous = now;
    if (target?.until && target.until < now) target = undefined;
    const follow = 1 - Math.exp(-dt / 61);
    if (target) {
      cursor.x += (target.x - cursor.x) * follow;
      cursor.y += (target.y - cursor.y) * follow;
    }
    cursor.strength += ((target ? 1 : 0) - cursor.strength) * (1 - Math.exp(-dt / (target ? 84 : 145)));
    updateField(now);
    if (!target && cursor.strength < .003 && !pulses.length) return reset();
    draw();
    svg.style.visibility = "hidden";
    canvas.hidden = false;
    if (pulses.length || !target || target.until || now - last.time < 580) schedule();
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function release() {
    if (!target || target.until) return;
    excite(cursor.x, .87, performance.now());
    target = last = undefined;
    schedule();
  }

  function move(event, pluck = false) {
    if (reduced.matches || document.hidden || !event.isPrimary) return;
    const bounds = svg.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * width / bounds.width;
    const y = (event.clientY - bounds.top) * height / bounds.height;
    if (event.target.closest("a") || x < 50 || x > width || y < 4 || y > height - 4) return release();

    const now = performance.now();
    if (canvas.hidden) prepare(bounds);
    if (!target) {
      cursor.x = x;
      cursor.y = y;
    }
    const distance = last ? Math.hypot(x - last.x, y - last.y) : 0;
    const speed = last ? distance / Math.max(8, now - last.time) : 0;
    const recent = pulses[pulses.length - 1];
    if (pluck || !target || (speed > .40 && (!recent || now - recent.start > 115))) {
      excite(x, pluck ? 1.6 : !target ? .73 : Math.min(1, .38 + speed * .33), now);
    }
    target = { x, y, until: event.pointerType === "touch" ? now + 340 : 0 };
    last = { x, y, time: now };
    schedule();
  }

  footer.addEventListener("pointermove", event => {
    if (event.pointerType !== "touch") move(event);
  }, { passive: true });
  footer.addEventListener("pointerdown", event => {
    if (event.isPrimary && event.button === 0) press = event;
  }, { passive: true });
  footer.addEventListener("pointerup", event => {
    if (press?.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) < 10 &&
        event.timeStamp - press.timeStamp < 480) move(event, true);
    press = undefined;
  }, { passive: true });
  footer.addEventListener("pointerleave", release);
  footer.addEventListener("pointercancel", reset);
  reduced.addEventListener("change", reset);
  document.addEventListener("visibilitychange", reset);
  window.addEventListener("resize", reset);
  window.addEventListener("scroll", release, { passive: true });
}

enableContactWaves(document.querySelector(".contact"));
