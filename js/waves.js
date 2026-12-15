(() => {
  "use strict";

  const hero = document.querySelector(".hero");
  const canvas = hero.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const stage = hero.querySelector(".panels");
  const cards = [...stage.children].map(element => {
    const style = getComputedStyle(element);
    return {
      element,
      yaw: parseFloat(style.getPropertyValue("--yaw")),
      roll: parseFloat(style.getPropertyValue("--roll"))
    };
  });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const toggle = hero.querySelector(".hero__motion");
  const pointer = { x: 0, y: 0, strength: 0 };
  const target = { ...pointer };
  let width, height, left, top, size, colors;
  let frame, previous, touchRelease, time = 0, pulse = 0;
  let visible = true, paused = false;

  // Keep each particle on the same strand as it moves. No per-frame random noise.
  const particles = Array.from({ length: 1600 }, () => ({
    x: Math.random(),
    strand: Math.random() * 2 - 1,
    spread: (Math.random() - .5) * Math.pow(Math.random(), 2),
    radius: .45 + Math.random() ** 4 * 1.35
  }));

  function resize() {
    const area = hero.getBoundingClientRect();
    const rect = stage.getBoundingClientRect();
    width = area.width;
    height = area.height;
    left = rect.left - area.left;
    top = rect.top - area.top;
    size = rect.width;
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    colors = ctx.createLinearGradient(left - size, 0, left + size, 0);
    if (left > width / 2) {
      // Dim the strands behind the copy in the two-column layout.
      colors.addColorStop(0, "#2456eb28");
      colors.addColorStop(.32, "#289aff38");
      colors.addColorStop(.48, "#29aaff99");
    } else {
      colors.addColorStop(0, "#29aaff");
    }
    colors.addColorStop(.61, "#46faff");
    colors.addColorStop(.8, "#738dff");
    colors.addColorStop(1, "#df7fff");
    paint();
  }

  function wave(x, strand) {
    const u = (x - left) / size;
    const distance = (x - pointer.x) / size;
    const influence = Math.exp(-7 * distance * distance) * pointer.strength;
    const bend = (pointer.y - .58) * .34 * influence;
    const ripple = pulse * .09 * Math.cos(distance * 12 + pulse * 7) * influence;
    const base = .66 - .14 * u + .106 * Math.sin(6 * u - time * .56 + strand * .95);
    const twist = .055 * strand * Math.sin(9 * u + time * .75) + .026 * strand;
    return top + size * (base + twist + bend + ripple);
  }

  function paint() {
    cards.forEach(({ element, yaw, roll }, i) => {
      const phase = time * .84 + i * 2;
      const turn = ((pointer.x - left) / size - .5) * pointer.strength;
      const tilt = (.5 - pointer.y) * pointer.strength;
      const rotation = yaw + Math.sin(phase) * 6 + Math.max(-1, Math.min(1, turn)) * 26;
      element.style.transform = `perspective(850px) translateY(${Math.cos(phase) * size * .018}px)
        rotateX(${tilt * 24 + 5 * Math.cos(phase)}deg) rotateY(${rotation}deg)
        rotateZ(${roll + Math.sin(phase) * 2 + pulse * (i === 1 ? 9 : -9)}deg)`;
    });

    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = ctx.fillStyle = colors;
    for (let i = -16; i <= 16; i++) {
      ctx.beginPath();
      for (let x = 0; x <= width + 6; x += 6) ctx.lineTo(x, wave(x, i / 16));
      ctx.lineWidth = i === 0 ? 1.6 : .85;
      ctx.globalAlpha = i === 0 ? .96 : .15 + .12 * Math.cos(i * .8);
      ctx.stroke();
    }

    ctx.globalAlpha = .9;
    ctx.beginPath();
    const count = width < 720 ? 700 : particles.length;
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      const x = ((p.x + time * .019) % 1) * width;
      const y = wave(x, p.strand) + p.spread * size * .32;
      ctx.moveTo(x + p.radius, y);
      ctx.arc(x, y, p.radius, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const delta = (now - previous) / 1000;
    if (delta < 1 / 45) return;
    previous = now;
    time += Math.min(.06, delta);
    pulse *= Math.exp(-delta * 2.6);
    for (const key of ["x", "y", "strength"]) {
      pointer[key] += (target[key] - pointer[key]) * (1 - Math.exp(-delta * 6));
    }
    paint();
  }

  function syncMotion() {
    cancelAnimationFrame(frame);
    toggle.hidden = reduced.matches;
    if (reduced.matches || paused || !visible || document.hidden) return;
    previous = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function follow(event) {
    if (reduced.matches || paused || event.target.closest("a, button")) return;
    clearTimeout(touchRelease);
    const bounds = hero.getBoundingClientRect();
    target.x = event.clientX - bounds.left;
    target.y = Math.max(0, Math.min(1, (event.clientY - bounds.top - top) / size));
    target.strength = 1;
    if (event.type === "pointerdown") pulse = 1;
  }

  hero.addEventListener("pointermove", follow, { passive: true });
  hero.addEventListener("pointerdown", follow, { passive: true });
  hero.addEventListener("pointerleave", event => {
    if (event.pointerType === "touch") {
      touchRelease = setTimeout(() => { target.strength = 0; }, 650);
    } else {
      target.strength = 0;
    }
  });
  hero.addEventListener("pointercancel", () => { target.strength = 0; });
  toggle.addEventListener("click", () => {
    paused = !paused;
    toggle.setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
    toggle.querySelector("path").setAttribute("d", paused ? "M4 2l10 6-10 6z" : "M4 2h3v12H4zm5 0h3v12H9z");
    syncMotion();
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  }).observe(hero);
  const observer = new ResizeObserver(resize);
  observer.observe(hero);
  observer.observe(stage);
  reduced.addEventListener("change", syncMotion);
  document.addEventListener("visibilitychange", syncMotion);
  resize();
  syncMotion();
})();
