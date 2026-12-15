import { createHeroScene } from "./hero-scene.js";

const hero = document.querySelector(".hero");
const stage = hero.querySelector(".hero__stage");
const canvas = stage.querySelector("canvas");
const poster = stage.querySelector("img");
const toggle = hero.querySelector(".hero__motion");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const compact = matchMedia("(max-width: 800px)");

const state = {
  time: 0,
  mobile: compact.matches,
  camera: { x: 0, y: 0 },
  panes: new Float32Array(12),
  optics: new Float32Array(12),
  impulses: new Float32Array(20)
};

const panels = [
  { x: 432, y: 357, w: 73, h: 164, slope: .37, frequency: 11 },
  { x: 628, y: 319, w: 88, h: 209, slope: .32, frequency: 9 },
  { x: 831, y: 360, w: 75, h: 154, slope: .38, frequency: 12 }
].map(panel => ({ ...panel, angle: 0, speed: 0 }));

const pointer = { x: 0, y: 0, panel: -1 };
let scene, frame, previous, tap, press, lastPoint;
let pulse = 0;
let paused = false;
let inView = true;
let dirty = true;

function movePanels(dt) {
  const t = state.time;
  const follow = 1 - Math.exp(-dt * 4.8);
  state.camera.x += (pointer.x - state.camera.x) * follow;
  state.camera.y += (pointer.y - state.camera.y) * follow;
  if (tap && t > tap.until) tap = undefined;

  panels.forEach((panel, i) => {
    const target = pointer.panel === i || tap?.panel === i ? 1 : 0;
    // A lightly underdamped torsion spring, integrated in small steps after slow frames.
    const omega = panel.frequency;
    for (let remaining = dt; remaining > 0; remaining -= 1 / 120) {
      const step = Math.min(remaining, 1 / 120);
      const restoring = (target - panel.angle) * omega * omega;
      panel.speed += (restoring - 1.38 * omega * panel.speed) * step;
      panel.angle += panel.speed * step;
    }

    const phase = t * .63 + i * 1.95;
    const intro = Math.min(1, Math.max(0, (t - i * .13) / 1.7));
    const reveal = (1 - intro) ** 3;
    const focus = panel.angle;
    const depth = i === 1 ? 13 : 7;
    const offset = i * 4;
    state.panes[offset] = panel.x + depth * state.camera.x + 3 * Math.cos(phase) - reveal * 19;
    state.panes[offset + 1] = panel.y + depth * state.camera.y + 3 * Math.sin(phase) - focus * 13;
    state.panes[offset + 2] = panel.w * (1 - .26 * reveal + .19 * focus + .028 * Math.sin(phase));
    state.panes[offset + 3] = panel.h;
    state.optics[offset] = panel.slope - .24 * focus + .04 * Math.sin(phase) + reveal * .15;
    state.optics[offset + 1] = focus;
    const signal = (t * 198 + 445) % 1250 - panel.x;
    state.optics[offset + 2] = Math.exp(-signal * signal / 5800);
    state.optics[offset + 3] = t * .95 + 1.3 * i + focus * 2;
  });
}

function stop() {
  cancelAnimationFrame(frame);
  frame = previous = undefined;
}

function showPoster() {
  stop();
  canvas.hidden = toggle.hidden = true;
  poster.hidden = false;
}

function render(now) {
  frame = undefined;
  const elapsed = previous === undefined ? 0 : (now - previous) / 1000;
  const minInterval = state.mobile ? .031 : .012;
  if (!dirty && previous !== undefined && elapsed < minInterval) {
    frame = requestAnimationFrame(render);
    return;
  }
  previous = now;
  const dt = paused ? 0 : Math.min(.075, elapsed);
  state.time += dt;
  try {
    if (dirty) {
      scene.resize(stage.getBoundingClientRect().width, state.mobile);
      dirty = false;
    }
    movePanels(dt);
    scene.draw(state);
    canvas.hidden = toggle.hidden = false;
    poster.hidden = true;
    if (!paused) frame = requestAnimationFrame(render);
  } catch (error) {
    console.warn("Hero animation paused", error);
    showPoster();
  }
}

function sync() {
  stop();
  if (reduced.matches) return showPoster();
  if (!inView || document.hidden || (paused && !dirty)) return;
  if (!scene) {
    const gl = canvas.getContext("webgl2", {
      alpha: false, antialias: false, depth: false, powerPreference: "low-power"
    });
    if (!gl || gl.isContextLost()) return showPoster();
    try {
      scene = createHeroScene(gl);
      dirty = true;
    } catch (error) {
      console.warn("WebGL scene unavailable", error);
      return showPoster();
    }
  }
  frame = requestAnimationFrame(render);
}

function resetPointer() {
  pointer.x = pointer.y = 0;
  pointer.panel = -1;
  lastPoint = undefined;
}

function interact(event, touch = false) {
  if (paused || canvas.hidden || event.target.closest("button, a, nav")) return resetPointer();
  const bounds = stage.getBoundingClientRect();
  const x = (event.clientX - bounds.left) * 1000 / bounds.width;
  const y = (event.clientY - bounds.top) * 720 / bounds.height;
  if (x < 0 || x > 1000 || y < 0 || y > 720) return resetPointer();

  const panel = panels.findIndex((_, i) => {
    const k = i * 4;
    const dx = x - state.panes[k];
    const dy = y - state.panes[k + 1] + dx * state.optics[k];
    return Math.abs(dx) <= state.panes[k + 2] && Math.abs(dy) <= state.panes[k + 3];
  });
  if (touch) {
    tap = { panel, until: state.time + .68 };
  } else {
    pointer.x = (x - 550) / 450;
    pointer.y = (y - 360) / 360;
    pointer.panel = panel;
  }
  const distance = lastPoint ? Math.hypot(x - lastPoint.x, y - lastPoint.y) : 40;
  const age = lastPoint ? state.time - lastPoint.time : 1;
  const pressed = touch || event.type === "pointerdown";
  if (pressed || (age > .074 && distance > 8)) {
    const strength = pressed ? 1.35 : .24 + Math.min(.55, distance / age / 1350);
    state.impulses.set([x, y, state.time, strength], pulse * 4);
    pulse = (pulse + 1) % 5;
    lastPoint = { x, y, time: state.time };
  }
}

hero.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0) return;
  if (event.pointerType === "touch") {
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, start: event.timeStamp };
  } else interact(event);
}, { passive: true });
hero.addEventListener("pointermove", event => {
  if (event.pointerType !== "touch") interact(event);
}, { passive: true });
hero.addEventListener("pointerup", event => {
  if (press?.id !== event.pointerId) return;
  if (event.timeStamp - press.start < 480 &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) < 10) interact(event, true);
  press = undefined;
}, { passive: true });
hero.addEventListener("pointerleave", resetPointer);
hero.addEventListener("pointercancel", () => {
  press = undefined;
  resetPointer();
});

toggle.addEventListener("click", () => {
  paused = !paused;
  toggle.setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
  toggle.querySelector("path").setAttribute("d", paused
    ? "M4 2l10 6-10 6z" : "M4 2h3v12H4zm5 0h3v12H9z");
  sync();
});
canvas.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  scene = undefined;
  showPoster();
});
canvas.addEventListener("webglcontextrestored", () => { dirty = true; sync(); });
// An anchor can leave the hero touching the viewport with zero visible pixels.
const visibleThreshold = .001;
new IntersectionObserver(([entry]) => {
  inView = entry.intersectionRatio >= visibleThreshold;
  if (!inView) resetPointer();
  sync();
}, { threshold: visibleThreshold }).observe(hero);
new ResizeObserver(() => {
  state.mobile = compact.matches;
  dirty = true;
  sync();
}).observe(stage);
reduced.addEventListener("change", () => { dirty = true; sync(); });
document.addEventListener("visibilitychange", sync);
sync();
