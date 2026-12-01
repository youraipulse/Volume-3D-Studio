import * as THREE from 'three';

/*
  Animated layers that bring a still panorama to life. All motion happens in shaders,
  driven by one time uniform, so they cost almost nothing on the CPU.

  rain     thin falling streaks around the object
  ripples  rings spreading on wet ground
  mist     slow drifting fog banks near the ground
  snow     soft flakes swaying down
  dust     warm motes floating in the light
*/

const BOX = 16; // half-size of the volume around the object

export class Effects {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.time = { value: 0 };
    this.layers = {
      rain: makeRain(this.time),
      ripples: makeRipples(this.time),
      mist: makeMist(this.time),
      snow: makeSnow(this.time),
      dust: makeDust(this.time),
    };
    for (const l of Object.values(this.layers)) {
      l.visible = false;
      this.group.add(l);
    }
    this.enabled = true;
  }

  /** Which layers are on for the current space; `grounded` hides ground-only effects in the sky. */
  set(list, { grounded = true } = {}) {
    for (const [k, l] of Object.entries(this.layers)) {
      const wanted = list.includes(k) && (grounded || (k !== 'ripples' && k !== 'mist'));
      l.visible = wanted;
    }
  }

  setVisible(v) {
    this.group.visible = v;
  }

  setAnimated(on) {
    this.enabled = on;
  }

  update(dt) {
    if (this.enabled) this.time.value += dt;
  }
}

/* ---------------- rain ---------------- */

function makeRain(time) {
  const N = 9000;
  const pos = new Float32Array(N * 2 * 3);
  const seed = new Float32Array(N * 2 * 4);
  for (let i = 0; i < N; i++) {
    const x = (Math.random() * 2 - 1) * BOX;
    const z = (Math.random() * 2 - 1) * BOX;
    const y = Math.random();
    const speed = 0.8 + Math.random() * 0.4;
    const len = 0.35 + Math.random() * 0.45;
    for (let e = 0; e < 2; e++) {
      const k = (i * 2 + e);
      pos[k * 3] = x; pos[k * 3 + 1] = 0; pos[k * 3 + 2] = z;
      seed[k * 4] = y; seed[k * 4 + 1] = speed; seed[k * 4 + 2] = len; seed[k * 4 + 3] = e;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      varying float vA;
      void main() {
        float H = 14.0;
        float y = mod(aSeed.x * H - uTime * 11.0 * aSeed.y, H);
        vec3 p = position;
        p.y = y;
        // wind slant
        p.x += y * 0.06;
        // the streak's tail trails behind the head
        p.y += aSeed.w * aSeed.z;
        p.x += aSeed.w * aSeed.z * 0.06;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = aSeed.w * smoothstep(40.0, 4.0, d) * smoothstep(0.0, 0.6, y);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() { gl_FragColor = vec4(vec3(0.85, 0.89, 0.95), vA * 0.6); }`,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  return lines;
}

/* ---------------- ripples on wet ground ---------------- */

function makeRipples(time) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vP;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        float a = 0.0;
        // a grid of cells, each with one drop landing at its own rhythm
        for (int layer = 0; layer < 3; layer++) {
          float s = 2.6 + float(layer) * 1.3;
          vec2 g = vP * s + float(layer) * 7.3;
          vec2 id = floor(g);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 c = id + vec2(i, j);
            float h = hash(c);
            vec2 center = c + vec2(hash(c + 3.1), hash(c + 7.7));
            float t = fract(uTime * (0.7 + h * 0.6) + h * 10.0);
            float r = t * 0.28;
            float d = length(g - center);
            // thin ring that fades as it spreads, plus a faint second ring
            float ring = smoothstep(0.018, 0.0, abs(d - r)) + 0.5 * smoothstep(0.014, 0.0, abs(d - r * 0.6));
            a += ring * pow(1.0 - t, 2.0) * step(0.35, h);
          }
        }
        float fade = smoothstep(9.0, 2.0, length(vP));
        gl_FragColor = vec4(vec3(0.85, 0.9, 1.0), a * 0.14 * fade);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.004;
  m.renderOrder = 1;
  return m;
}

/* ---------------- drifting mist ---------------- */

function makeMist(time) {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vW;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vW;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.1; a *= 0.5; } return s; }
      void main() {
        vec2 p = vW.xz * 0.12 + vec2(uTime * 0.025, uTime * 0.01);
        float n = fbm(p + fbm(p * 1.7 - uTime * 0.01));
        float edge = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.45, vUv.y)
                   * smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        float a = smoothstep(0.35, 0.85, n) * edge * 0.35;
        gl_FragColor = vec4(vec3(0.86, 0.88, 0.9), a);
      }`,
  });
  // a few vertical sheets standing around the object, behind and to the sides
  const sheets = [
    [0, -9, 0], [-8, -5, 0.6], [8, -6, -0.5], [-11, 2, 1.2], [11, 1, -1.1],
  ];
  for (const [x, z, ry] of sheets) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(18, 3.2), mat);
    m.position.set(x, 1.4, z);
    m.rotation.y = ry;
    g.add(m);
  }
  return g;
}

/* ---------------- snow ---------------- */

function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makeParticles(time, { count, fall, sway, size, color, opacity, height, additive }) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() * 2 - 1) * BOX;
    pos[i * 3 + 2] = (Math.random() * 2 - 1) * BOX;
    seed.set([Math.random(), 0.6 + Math.random() * 0.8, Math.random() * 6.28, Math.random()], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: time,
      uMap: { value: softDot() },
      uColor: { value: new THREE.Color(color) },
      uFall: { value: fall },
      uSway: { value: sway },
      uSize: { value: size },
      uOpacity: { value: opacity },
      uH: { value: height },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime, uFall, uSway, uSize, uH;
      varying float vA;
      void main() {
        vec3 p = position;
        p.y = mod(aSeed.x * uH - uTime * uFall * aSeed.y, uH);
        p.x += sin(uTime * 0.6 * aSeed.y + aSeed.z) * uSway;
        p.z += cos(uTime * 0.5 * aSeed.y + aSeed.z * 1.3) * uSway;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = smoothstep(35.0, 3.0, d) * smoothstep(0.0, 0.5, p.y) * (0.5 + 0.5 * aSeed.w);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (0.6 + aSeed.w) * (300.0 / d);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vA;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a;
        gl_FragColor = vec4(uColor, a * vA * uOpacity);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

function makeSnow(time) {
  return makeParticles(time, { count: 5000, fall: 0.9, sway: 0.35, size: 0.05, color: '#ffffff', opacity: 0.9, height: 12, additive: false });
}

function makeDust(time) {
  return makeParticles(time, { count: 900, fall: -0.04, sway: 0.25, size: 0.018, color: '#ffe2b8', opacity: 0.55, height: 6, additive: true });
}
