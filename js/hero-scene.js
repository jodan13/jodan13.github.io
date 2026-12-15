// The camera frames a 1000 × 720 stage. Both passes and pointer picking use these units.
const waveVertex = `#version 300 es
precision highp float;
uniform float time, layer, density;
uniform vec2 camera;
uniform vec4 impulses[5];
uniform bool particles;
uniform int columns;
out vec4 band;
out vec3 light;

float random(float seed) {
    vec3 xyz = fract(vec3(seed) * vec3(.1031, .1030, .0973));
    xyz += dot(xyz, xyz.yzx + 33.33);
    return fract((xyz.x + xyz.y) * xyz.z);
}

void main() {
    float id = float(gl_VertexID);
    float size = random(id + 12.);
    float u, strand;
    if (particles) {
        u = fract(random(id + 81.) + time * (.035 + .042 * random(id + 55.)));
        strand = (random(id + 179.) - .5) * 2.35;
    } else {
        int col = gl_VertexID % columns;
        u = float(col) / float(columns - 1);
        strand = float(gl_VertexID / columns) / 12. - 1.;
    }
    float x = u * 1100. - 50.;
    float phase = x * .0097 - 2.98 - layer * .97;
    float a = phase + .32 * sin(time * .82 - u * 5. + layer)
              + .20 * cos(time * .61 + u * 8. + layer);
    float y = 391. - (x - 360.) * .13 - (83. + 19. * layer) * sin(a);
    float twist = sin(phase * 1.27 + .5 * sin(time * .59) + layer * 2.2);
    float depth = 88. * sin(phase - 1.18 + layer * 3.5 + time * .27) + strand * 48.;
    y += strand * (twist * 40. + 8.) + 12. * strand * strand * cos(phase * 1.53);
    y += 6. * sin(phase * 2.4 - time * 1.8 + strand * 1.5);
    float pulse = x - mod(time * 198. + 445. - 92. * layer, 1250.);
    float signal = exp(-pulse * pulse * .00026);
    float disturbance = 0.;
    for (int i = 0; i < 5; i++) {
        vec4 hit = impulses[i];
        float age = time - hit.z;
        if (hit.w == 0. || age < 0. || age > 1.7) continue;
        vec2 delta = vec2(x, y) - hit.xy;
        float radius = length(vec3(delta, depth * .4));
        float wave = radius - age * 220.;
        float force = exp(-wave * wave * .00017 - age * 2.3) * hit.w;
        y += force * (24. * sin(wave * .058) + delta.y * .16);
        depth += force * 32. * cos(wave * .055);
        if (particles) {
            float pull = exp(-radius * radius * .000082 - age * 3.) * hit.w;
            x -= delta.x * pull * .34;
            y -= delta.y * pull * .51;
        }
        disturbance += force;
    }
    if (particles) {
        float air = pow(random(id + 41.), 5.);
        float flutter = time * (1.4 + size) + id;
        float spread = 4. + 80. * air + 15. * signal;
        y += spread * (random(id + 631.) - .5 + .27 * sin(flutter));
        depth += air * 61. * sin(flutter + 1.);
        x += spread * .26 * cos(flutter);
    }
    vec2 p = vec2(x, y) + camera * (depth * .105);
    p.y += (y - 365.) * depth / 1950.;
    gl_Position = vec4(p / vec2(500., -360.) + vec2(-1., 1.), 0., 1.);
    gl_PointSize = max(1., (.88 + 3.55 * pow(size, 8.)) * density * (1. + depth * .002));
    band = vec4(x, strand, depth, size);
    light = vec3(signal, disturbance, .5 + .5 * cos(x * .041 - time * 2.5 + strand * 3.));
}`;

const waveFragment = `#version 300 es
precision highp float;
uniform float layer;
uniform bool particles, foreground;
in vec4 band;
in vec3 light;
out vec4 color;

void main() {
    float x = band.x, v = band.y;
    float near = smoothstep(-32., 32., band.z);
    float gate = foreground ? near : 1. - near;
    gate *= smoothstep(102., 398., x);
    vec3 hue = mix(vec3(.065, .76, 1.), vec3(.58, .28, 1.), layer);
    float spine = abs(v - .42 * sin(x * .016 + layer * 2.));
    float energy = .96 * light.x + .72 * light.y;
    float intensity;
    if (particles) {
        float r = length(gl_PointCoord - .5) * 2.;
        float hot = pow(band.w, 3.);
        intensity = (1. - smoothstep(.06, .99, r)) * (.24 + hot * .81)
                    * (.47 + .53 * light.z + energy);
        hue = mix(hue, vec3(.86, .96, 1.), hot * .81);
    } else {
        float lines = abs(fract((v + .014 * light.z) * 13.5) - .5);
        float fine = 1. - smoothstep(0., max(.10, fwidth(v) * 12.), lines);
        float core = 1. - smoothstep(.01, .035 + fwidth(v), spine);
        float thread = exp(-spine * 7.);
        intensity = (.018 + fine * .115 + thread * .17 + .39 * core)
                    * (1. - smoothstep(.59, 1., abs(v))) * (.74 + .34 * light.z + energy);
        hue = mix(hue, vec3(.73, .96, 1.), .52 * core + .32 * light.x);
        intensity += light.x * light.x * exp(-spine * 13.) * .47;
    }
    color = vec4(hue * intensity * gate, 1.);
}`;

const screenVertex = `#version 300 es
out vec2 uv;
void main() {
    uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(2. * uv - 1., 0., 1.);
}`;

const glassFragment = `#version 300 es
precision highp float;
uniform sampler2D back;
uniform float density;
uniform vec4 panes[3];
uniform vec4 optics[3];
in vec2 uv;
out vec4 color;

float box(vec2 p, vec2 halfSize, float r) {
    vec2 q = abs(p) - halfSize + r;
    return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}

float segment(vec2 p, vec2 a, vec2 b) {
    vec2 v = b - a;
    return length(p - a - v * clamp(dot(p - a, v) / dot(v, v), 0., 1.));
}

// Etched symbols for routing, scoped access, and verification.
float engraving(int i, vec2 p) {
    if (i == 0) {
        p.y = abs(p.y);
        float link = min(segment(p, vec2(-17.,0.), vec2(-4.,0.)),
                         segment(p, vec2(-4.,0.), vec2(10.,16.)));
        link = min(link, segment(p, vec2(10.,16.), vec2(16.,16.)));
        float ring = min(length(p - vec2(-22.,0.)), length(p - vec2(21.,16.)));
        return min(link, abs(ring - 5.));
    }
    if (i == 1) {
        float body = abs(box(p - vec2(0.,8.), vec2(18.,14.), 5.));
        float arch = abs(length(vec2(p.x, min(p.y + 11., 0.))) - 11.5);
        float key = min(length(p - vec2(0.,6.)) - 1.5,
                        segment(p, vec2(0.,6.), vec2(0.,13.)));
        return min(min(body, key), max(arch, p.y + 6.));
    }
    float tick = min(segment(p, vec2(-9.,0.), vec2(-1.,8.)),
                     segment(p, vec2(-1.,8.), vec2(23.,-17.)));
    float ring = max(abs(length(p) - 21.), min(p.x - 8., -p.y - 4.));
    return min(ring, tick);
}

vec3 refractLight(vec2 offset) {
    vec2 shift = offset / vec2(1000., -720.);
    return vec3(texture(back, uv + shift * 1.13).r,
                texture(back, uv + shift).g,
                texture(back, uv + shift * .87).b);
}

void main() {
    vec2 p = vec2(uv.x, 1. - uv.y) * vec2(1000., 720.);
    vec3 base = vec3(6., 11., 21.) / 255.;
    vec2 d = (p - vec2(657., 342.)) / vec2(395., 275.);
    vec3 rgb = base + vec3(.022, .088, .20) * exp(-dot(d,d) * 1.3);
    d = (p - vec2(868., 439.)) / vec2(235., 215.);
    rgb += vec3(.104, .033, .175) * exp(-dot(d,d) * 1.4);
    vec3 ribbon = texture(back, uv).rgb;
    float aa = .85 / density;
    for (int i = 0; i < 3; i++) {
        vec4 pane = panes[i];
        vec4 lens = optics[i];
        vec2 halfSize = pane.zw;
        vec2 delta = p - pane.xy;
        if (abs(delta.x) > halfSize.x + 98.) continue;
        vec3 hue = i == 0 ? vec3(.12,.82,1.) :
                   i == 1 ? vec3(.35,.59,1.) : vec3(.64,.33,1.);
        float focus = lens.y, beam = lens.z;
        float perspective = 1. + .051 * delta.x / halfSize.x;
        float slope = delta.x * lens.x;
        float floorY = halfSize.y * perspective - slope;
        float ground = delta.y - floorY;
        float sideFade = 1. - smoothstep(halfSize.x - 6., halfSize.x + 71., abs(delta.x));
        rgb += hue * sideFade * (.20 * exp(-abs(ground) * .29) + .07 * exp(-abs(ground) * .045));
        bool mirror = ground > 0.;
        if (ground > 155.) continue;
        float localY = mirror ? floorY - ground : delta.y;
        vec2 local = vec2(delta.x, (localY + slope) / perspective);
        float edge = box(local, halfSize, 17.);
        float rear = box(local + vec2(6.4, 4.), halfSize, 17.);
        float face = 1. - smoothstep(-aa, aa, edge);
        float bevel = 1. - smoothstep(.22, 1.12 + aa, abs(edge));
        float rim = exp(-abs(edge) * .168);
        float side = (1. - face) * (1. - smoothstep(-aa, aa, rear));
        vec2 q = local / halfSize;
        float spec = exp(-abs(q.x * .78 + q.y - .25 * sin(lens.w)) * 5.);
        float corner = exp(-length(abs(local) - halfSize + vec2(6.)) * .084);
        float glint = .5 + .5 * sin(5. * q.y + lens.w + q.x * 2.6);
        vec3 ice = mix(hue, vec3(.88,.98,1.), .3 + .48 * corner);
        vec3 shine = hue * (.075 * exp(-abs(edge) * .038) + .21 * rim);
        shine += ice * (bevel * (.46 + .32 * glint) + .30 * exp(-abs(rear) * .74));
        shine += hue * side * (.22 + .23 * glint);
        shine += ice * corner * (.33 + .49 * glint);
        shine *= 1. + .34 * focus + .45 * beam;
        if (mirror) {
            rgb += shine * .31 * exp(-ground * .021);
            continue;
        }
        if (face > 0.) {
            // The slanted face bends the rear ribbon, with extra dispersion at the bevel.
            vec2 offset = vec2(9. * lens.x, -2.6) + q * (2.2 + rim * 10. + focus * 3.);
            ribbon = mix(ribbon, refractLight(offset) * (.84 + rim * .5), face);
            float film = smoothstep(-.16, -.145, q.y + .83 * q.x + .17 * cos(lens.w));
            rgb += face * hue * (.022 + .084 * spec + .032 * (1. - q.y) + .045 * focus);
            rgb += face * ice * (.032 * smoothstep(.58, .99, spec) + (1. - film) * .047);
            vec2 glyph = local - vec2(0., halfSize.y * (i == 0 ? -.61 : -.52));
            if (abs(glyph.y) < 47. && abs(glyph.x) < 50.) {
                glyph.x *= (i == 1 ? 86. : 75.) / halfSize.x;
                float mark = engraving(i, glyph);
                float line = 1. - smoothstep(.55, 1.24 + aa, mark);
                rgb += (ice * .44 + .53) * (line + .36 * exp(-max(mark,0.) * .22))
                       * (.58 + .52 * focus + .32 * beam);
            }
        }
        rgb += shine;
        vec2 flare = local - vec2(halfSize.x - 12., -halfSize.y + 4.);
        float crossLight = exp(-abs(flare.x) * .047 - abs(flare.y) * 1.9)
                         + exp(-abs(flare.y) * .095 - abs(flare.x) * 1.83);
        rgb += ice * crossLight * (.44 + .73 * beam + .4 * focus);
    }
    float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
    float vignette = smoothstep(0., 115., p.y) * (1. - smoothstep(569., 720., p.y));
    rgb = mix(base, rgb + ribbon + (noise - .5) * .009, vignette * smoothstep(42., 330., p.x));
    color = vec4(rgb, 1.);
}`;

function makeProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program));
  }
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name.replace("[0]", "")] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

export function createHeroScene(gl) {
  const waves = makeProgram(gl, waveVertex, waveFragment);
  const glass = makeProgram(gl, screenVertex, glassFragment);
  const back = gl.createTexture();
  const target = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, back);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
  }

  // One mesh for both twisted ribbons. Point positions are generated on the GPU.
  const columns = 210;
  const triangles = [];
  for (let row = 0; row < 24; row++) {
    for (let col = 0; col < columns - 1; col++) {
      const a = row * columns + col;
      const b = a + columns;
      triangles.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const indices = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);
  gl.blendFunc(gl.ONE, gl.ONE);

  function resize(width, mobile) {
    const limit = mobile ? 1000 : 1720;
    const w = Math.round(Math.min(limit, width * Math.min(window.devicePixelRatio, 1.65)));
    const h = Math.round(w * .72);
    if (w === gl.canvas.width && h === gl.canvas.height) return;
    gl.canvas.width = w;
    gl.canvas.height = h;
    gl.viewport(0, 0, w, h);
    gl.bindTexture(gl.TEXTURE_2D, back);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, back, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error("The glass texture is unavailable");
    }
  }

  function drawWaves(foreground, state) {
    gl.useProgram(waves.program);
    const u = waves.uniforms;
    if (!foreground) {
      gl.uniform1f(u.time, state.time);
      gl.uniform2f(u.camera, state.camera.x, state.camera.y);
      gl.uniform1i(u.columns, columns);
      gl.uniform1f(u.density, gl.canvas.width / 1000);
      gl.uniform4fv(u.impulses, state.impulses);
    }
    gl.uniform1i(u.foreground, foreground);
    gl.enable(gl.BLEND);
    for (let layer = 0; layer < 2; layer++) {
      gl.uniform1f(u.layer, layer);
      gl.uniform1i(u.particles, false);
      gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
      gl.uniform1i(u.particles, true);
      gl.drawArrays(gl.POINTS, 0, state.mobile ? 3700 : 8500);
    }
  }

  function draw(state) {
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawWaves(false, state);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, back);
    gl.disable(gl.BLEND);
    gl.useProgram(glass.program);
    const u = glass.uniforms;
    gl.uniform1f(u.density, gl.canvas.width / 1000);
    gl.uniform4fv(u.panes, state.panes);
    gl.uniform4fv(u.optics, state.optics);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    drawWaves(true, state);
  }

  return { resize, draw };
}
