import * as THREE from 'three';

/*
  Material library. Two families:
    - physical: MeshPhysicalMaterial (plastic, matte, chrome, brushed, worn gold, concrete)
    - glass:    a custom shader that refracts the studio environment per wavelength,
                so it works on a transparent background and shows real dispersion
                (frosted, fluted and ice are variations of it).
  Every material lists the parameters it exposes in the panel.
*/

export const MATERIALS = [
  {
    id: 'glossy', label: 'Plastic', kind: 'physical', color: '#6c4bff',
    params: [
      { key: 'roughness', label: 'Roughness', min: 0, max: 1, step: 0.01, value: 0.22 },
      { key: 'clearcoat', label: 'Clearcoat', min: 0, max: 1, step: 0.01, value: 0.9 },
    ],
  },
  {
    id: 'matte', label: 'Matte', kind: 'physical', color: '#e9e6e1',
    params: [{ key: 'roughness', label: 'Roughness', min: 0.3, max: 1, step: 0.01, value: 0.82 }],
  },
  {
    id: 'chrome', label: 'Chrome', kind: 'physical', color: '#ffffff',
    params: [{ key: 'roughness', label: 'Roughness', min: 0, max: 0.4, step: 0.005, value: 0.03 }],
  },
  {
    id: 'brushed', label: 'Brushed', kind: 'physical', color: '#d9dadc',
    params: [
      { key: 'roughness', label: 'Roughness', min: 0.1, max: 0.7, step: 0.01, value: 0.34 },
      { key: 'anisotropy', label: 'Brushing', min: 0, max: 1, step: 0.01, value: 0.85 },
    ],
  },
  {
    id: 'gold', label: 'Worn gold', kind: 'physical', color: '#e8b558',
    params: [
      { key: 'roughness', label: 'Roughness', min: 0.05, max: 0.6, step: 0.01, value: 0.2 },
      { key: 'wear', label: 'Wear', min: 0, max: 1, step: 0.01, value: 0.65 },
    ],
  },
  {
    id: 'concrete', label: 'Concrete', kind: 'physical', color: '#bdbab4',
    params: [{ key: 'grain', label: 'Texture', min: 0, max: 1, step: 0.01, value: 0.7 }],
  },
  {
    id: 'glass', label: 'Glass', kind: 'glass', color: '#ffffff',
    params: [
      { key: 'dispersion', label: 'Dispersion', min: 0, max: 0.2, step: 0.002, value: 0.07 },
      { key: 'ior', label: 'Refraction', min: 1.05, max: 2.2, step: 0.01, value: 1.5 },
      { key: 'frost', label: 'Frost', min: 0, max: 1, step: 0.01, value: 0 },
    ],
  },
  {
    id: 'frosted', label: 'Frosted', kind: 'glass', color: '#ffffff', frost: 0.55,
    params: [
      { key: 'frost', label: 'Frost', min: 0, max: 1, step: 0.01, value: 0.55 },
      { key: 'dispersion', label: 'Dispersion', min: 0, max: 0.2, step: 0.002, value: 0.03 },
    ],
  },
  {
    id: 'fluted', label: 'Fluted', kind: 'glass', color: '#ffffff', ribs: 1,
    params: [
      { key: 'ribFreq', label: 'Flutes', min: 20, max: 160, step: 1, value: 90 },
      { key: 'ribDepth', label: 'Depth', min: 0, max: 0.6, step: 0.01, value: 0.28 },
      { key: 'dispersion', label: 'Dispersion', min: 0, max: 0.2, step: 0.002, value: 0.06 },
    ],
  },
  {
    id: 'ice', label: 'Ice', kind: 'glass', color: '#eef6ff', ice: 1,
    params: [
      { key: 'cloud', label: 'Cloudiness', min: 0, max: 1, step: 0.01, value: 0.55 },
      { key: 'crack', label: 'Surface', min: 0, max: 1, step: 0.01, value: 0.6 },
      { key: 'dispersion', label: 'Dispersion', min: 0, max: 0.2, step: 0.002, value: 0.02 },
    ],
  },
];

export const materialById = (id) => MATERIALS.find((m) => m.id === id) || MATERIALS[0];
export const defaultValues = (id) => Object.fromEntries(materialById(id).params.map((p) => [p.key, p.value]));

/* ------------------------------------------------------------------ */
/* Procedural textures (shared by every renderer)                      */
/* ------------------------------------------------------------------ */

const tex = {};

function canvasTex(size, draw, { srgb = false, repeat = 1 } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function grain(ctx, size, amount) {
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx, size, count, base, spread, alpha, rMin, rMax) {
  for (let i = 0; i < count; i++) {
    const r = size * (rMin + Math.random() * (rMax - rMin));
    const x = Math.random() * size, y = Math.random() * size;
    const v = Math.max(0, Math.min(255, base + (Math.random() - 0.5) * 2 * spread));
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${v},${v},${v},${alpha})`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    ctx.fillStyle = g;
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
      ctx.save(); ctx.translate(dx, dy); ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
    }
  }
}

// Scratches: thin random strokes, mostly in a few dominant directions (like handling wear)
function scratches(ctx, size, count, light) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const dir = (Math.random() < 0.6 ? 0.3 : Math.random() * Math.PI) + (Math.random() - 0.5) * 0.4;
    const len = size * (0.02 + Math.random() * Math.random() * 0.35);
    ctx.strokeStyle = light ? `rgba(255,255,255,${0.15 + Math.random() * 0.5})` : `rgba(0,0,0,${0.2 + Math.random() * 0.6})`;
    ctx.lineWidth = 0.4 + Math.random() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(dir) * len * 0.5 + (Math.random() - 0.5) * 6, y + Math.sin(dir) * len * 0.5 + (Math.random() - 0.5) * 6,
      x + Math.cos(dir) * len, y + Math.sin(dir) * len
    );
    ctx.stroke();
  }
}

function goldRoughness() {
  return tex.goldRough ||= canvasTex(1024, (ctx, s) => {
    ctx.fillStyle = 'rgb(70,70,70)';
    ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, 160, 110, 60, 0.35, 0.02, 0.12); // smudges and worn patches
    scratches(ctx, s, 900, true);                      // scratches are rougher
    grain(ctx, s, 18);
  }, { repeat: 1 });
}

function goldBump() {
  return tex.goldBump ||= canvasTex(1024, (ctx, s) => {
    ctx.fillStyle = 'rgb(128,128,128)';
    ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, 60, 128, 30, 0.3, 0.01, 0.05); // small dents
    scratches(ctx, s, 900, false);
    grain(ctx, s, 6);
  });
}

function concreteColor() {
  return tex.concreteColor ||= canvasTex(1024, (ctx, s) => {
    ctx.fillStyle = 'rgb(176,174,170)';
    ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, 220, 172, 22, 0.25, 0.02, 0.1);
    // board-formwork lines
    for (let y = 0; y < s; y += s / 6) {
      ctx.fillStyle = 'rgba(60,60,60,0.12)';
      ctx.fillRect(0, y + (Math.random() - 0.5) * 6, s, 2 + Math.random() * 3);
    }
    // pores
    for (let i = 0; i < 2200; i++) {
      const r = Math.random() * Math.random() * 3.2 + 0.4;
      ctx.fillStyle = `rgba(30,30,30,${0.35 + Math.random() * 0.5})`;
      ctx.beginPath();
      ctx.arc(Math.random() * s, Math.random() * s, r, 0, Math.PI * 2);
      ctx.fill();
    }
    grain(ctx, s, 26);
  }, { srgb: true });
}

function concreteBump() {
  return tex.concreteBump ||= canvasTex(1024, (ctx, s) => {
    ctx.fillStyle = 'rgb(140,140,140)';
    ctx.fillRect(0, 0, s, s);
    blotches(ctx, s, 400, 140, 60, 0.35, 0.005, 0.05);
    for (let i = 0; i < 2200; i++) {
      const r = Math.random() * Math.random() * 3.2 + 0.4;
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      ctx.beginPath();
      ctx.arc(Math.random() * s, Math.random() * s, r, 0, Math.PI * 2);
      ctx.fill();
    }
    grain(ctx, s, 50);
  });
}

// Fine directional streaks for brushed metal roughness
function brushedRoughness() {
  return tex.brushed ||= canvasTex(1024, (ctx, s) => {
    ctx.fillStyle = 'rgb(128,128,128)';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 4000; i++) {
      const y = Math.random() * s;
      const v = 100 + Math.random() * 60;
      ctx.fillStyle = `rgba(${v},${v},${v},0.25)`;
      ctx.fillRect(Math.random() * s - s * 0.2, y, s * (0.2 + Math.random() * 0.8), 0.6 + Math.random());
    }
  });
}

/* ------------------------------------------------------------------ */
/* Glass shader                                                        */
/* ------------------------------------------------------------------ */

const glassVertex = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vObjPos;
  varying vec3 vObjNormal;
  varying vec3 vWorldX;
  void main() {
    vObjPos = position;
    vObjNormal = normal;
    vWorldX = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const glassFragment = /* glsl */ `
  uniform samplerCube uEnv;
  uniform mat3 uEnvRot;
  uniform float uEnvIntensity;
  uniform vec3 uTint;
  uniform float uIor;
  uniform float uDispersion;
  uniform float uFrost;
  uniform float uRibs;
  uniform float uRibFreq;
  uniform float uRibDepth;
  uniform float uIce;
  uniform float uCloud;
  uniform float uCrack;
  uniform float uObjScale;
  uniform float uObjRadius;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vObjPos;
  varying vec3 vObjNormal;
  varying vec3 vWorldX;

  float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; }
    return s;
  }
  vec3 noiseVec(vec3 p) {
    return vec3(fbm(p), fbm(p + 17.3), fbm(p + 41.9)) - 0.5;
  }

  vec3 env(vec3 dir, float bias) {
    return textureCube(uEnv, uEnvRot * dir, bias).rgb;
  }

  // Simple spectral weights for N samples across red..violet
  vec3 spectral(float t) {
    return clamp(vec3(
      1.5 - abs(4.0 * t - 0.6) ,
      1.5 - abs(4.0 * t - 2.0),
      1.5 - abs(4.0 * t - 3.4)
    ), 0.0, 1.0);
  }

  void main() {
    vec3 p = vObjPos * uObjScale;          // object space, normalised to ~unit size
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(vWorldPos - cameraPosition);
    if (!gl_FrontFacing) N = -N;

    // --- surface relief ---
    if (uRibs > 0.5) {
      // vertical flutes along the object's Y: tilt the normal across its X axis
      vec3 T = vWorldX - N * dot(N, vWorldX);
      if (dot(T, T) > 1e-5) {
        T = normalize(T);
        float s = cos(p.x * uRibFreq) * uRibDepth;
        N = normalize(N + T * s);
      }
    }
    if (uIce > 0.5) {
      // big melted undulation + fine pitting
      N = normalize(N + noiseVec(p * 1.6) * 0.55 * uCrack + noiseVec(p * 9.0) * 0.12 * uCrack);
    }
    if (dot(-V, N) < 0.02) N = normalize(N + (-V) * 0.05);
    // position inside the object, roughly -1..1 (object sits at the origin)
    vec3 pc = vWorldPos / max(uObjRadius, 1e-3);

    float NdV = clamp(dot(-V, N), 0.0, 1.0);
    float bias = uFrost * 7.0 + (uIce > 0.5 ? 1.5 * uCloud : 0.0);

    // --- refraction with dispersion: 7 wavelengths ---
    vec3 refr = vec3(0.0);
    vec3 wsum = vec3(0.0);
    for (int i = 0; i < 7; i++) {
      float t = float(i) / 6.0;
      float ior = uIor + (t - 0.5) * 2.0 * uDispersion;
      vec3 r1 = refract(V, N, 1.0 / ior);
      if (dot(r1, r1) < 1e-4) r1 = reflect(V, N);
      // Exit through a curved virtual back wall: where the ray leaves depends on
      // where it entered, so flat faces still show a lens-like, shifting picture.
      vec3 exitP = pc + r1 * 1.1;
      vec3 Nb = normalize(exitP);
      vec3 r2 = refract(r1, -Nb, ior);
      if (dot(r2, r2) < 1e-4) r2 = reflect(r1, -Nb); // total internal reflection
      vec3 w = spectral(t);
      refr += env(normalize(r2), bias) * w;
      wsum += w;
    }
    refr /= wsum;

    // --- reflection + fresnel ---
    vec3 refl = env(reflect(V, N), uFrost * 6.5);
    float f0 = pow((uIor - 1.0) / (uIor + 1.0), 2.0);
    float F = f0 + (1.0 - f0) * pow(1.0 - NdV, 5.0);

    vec3 col = refr * mix(vec3(1.0), uTint, 0.9);
    // frosted / cloudy glass scatters light: blend toward a diffuse, milky term
    vec3 diffuseEnv = env(N, 7.0);
    float milky = uFrost * 0.75;
    if (uIce > 0.5) {
      // soft trapped-air cloud in the core + thin white fracture lines
      float core = smoothstep(0.42, 0.78, fbm(p * 1.3 + 3.1)) * uCloud;
      float lines = 1.0 - smoothstep(0.0, 0.025, abs(fbm(p * 2.6) - 0.5));
      milky += core * 0.55 + lines * 0.18 * uCloud;
    }
    col = mix(col, diffuseEnv * 1.1 * mix(vec3(1.0), uTint, 0.6) + 0.05, clamp(milky, 0.0, 0.85));
    col = mix(col, refl, F);

    // thin bright rim where the surface turns away (catches the softboxes)
    col += refl * pow(1.0 - NdV, 3.0) * 0.25;

    gl_FragColor = vec4(col * uEnvIntensity, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createGlass(def, env) {
  return new THREE.ShaderMaterial({
    vertexShader: glassVertex,
    fragmentShader: glassFragment,
    uniforms: {
      uEnv: { value: env.cube },
      uEnvRot: { value: new THREE.Matrix3() },
      uEnvIntensity: { value: 1 },
      uTint: { value: new THREE.Color('#ffffff') },
      uIor: { value: 1.5 },
      uDispersion: { value: 0.06 },
      uFrost: { value: def.frost || 0 },
      uRibs: { value: def.ribs || 0 },
      uRibFreq: { value: 90 },
      uRibDepth: { value: 0.28 },
      uIce: { value: def.ice || 0 },
      uCloud: { value: 0.5 },
      uCrack: { value: 0.6 },
      uObjScale: { value: 1 },
      uObjRadius: { value: 1.4 },
    },
  });
}

const GLASS_UNIFORM = {
  ior: 'uIor', dispersion: 'uDispersion', frost: 'uFrost',
  ribFreq: 'uRibFreq', ribDepth: 'uRibDepth', cloud: 'uCloud', crack: 'uCrack',
};

/* ------------------------------------------------------------------ */
/* Factory                                                             */
/* ------------------------------------------------------------------ */

/** Build a material. `env` = { cube, pmrem } from EnvLibrary. */
export function createMaterial(id, env) {
  const def = materialById(id);
  let mat;
  if (def.kind === 'glass') {
    mat = createGlass(def, env);
  } else {
    mat = new THREE.MeshPhysicalMaterial();
    if (id === 'glossy') {
      mat.clearcoatRoughness = 0.04;
    } else if (id === 'chrome') {
      mat.metalness = 1;
    } else if (id === 'brushed') {
      mat.metalness = 1;
      mat.roughnessMap = brushedRoughness();
      mat.anisotropyRotation = 0;
    } else if (id === 'gold') {
      mat.metalness = 1;
      mat.roughnessMap = goldRoughness();
      mat.bumpMap = goldBump();
    } else if (id === 'concrete') {
      mat.map = concreteColor();
      mat.bumpMap = concreteBump();
      mat.roughness = 0.95;
    } else if (id === 'matte') {
      mat.sheen = 0.25;
      mat.sheenRoughness = 0.8;
      mat.sheenColor.set('#ffffff');
    }
  }
  mat.userData.materialId = id;
  return mat;
}

/** Apply panel values (+ colour) to a material made by createMaterial. */
export function applyValues(mat, values) {
  const id = mat.userData.materialId;
  const def = materialById(id);
  if (def.kind === 'glass') {
    const u = mat.uniforms;
    for (const [k, v] of Object.entries(values)) if (GLASS_UNIFORM[k]) u[GLASS_UNIFORM[k]].value = v;
    if (values.color) u.uTint.value.set(values.color);
    return;
  }
  if (values.color) mat.color.set(values.color);
  if ('roughness' in values) mat.roughness = values.roughness;
  if ('clearcoat' in values) mat.clearcoat = values.clearcoat;
  if ('anisotropy' in values) mat.anisotropy = values.anisotropy;
  if (id === 'gold' && 'wear' in values) {
    mat.bumpScale = 0.05 + values.wear * 0.6;
    // wear also pushes the scratches' roughness contrast up
    mat.roughness = (values.roughness ?? mat.roughness) * (0.6 + values.wear * 0.9) + 0.05;
  }
  if (id === 'concrete' && 'grain' in values) {
    mat.bumpScale = 0.2 + values.grain * 1.6;
  }
  mat.needsUpdate = true;
}

/**
 * Box-projected UVs, so procedural textures (scratches, concrete) sit evenly on any shape:
 * each vertex takes the two coordinates perpendicular to its dominant normal axis.
 * `scale` maps geometry units to "object units" (~2 across); `repeat` = tiles per object unit.
 */
export function applyBoxUV(geometry, scale, repeat = 0.6) {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  if (!pos || !nor) return;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * scale, y = pos.getY(i) * scale, z = pos.getZ(i) * scale;
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = z; v = y; }
    else if (ay >= az) { u = x; v = z; }
    else { u = x; v = y; }
    uv[i * 2] = u * repeat + 0.5;
    uv[i * 2 + 1] = v * repeat + 0.5;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Tell the glass shader how big the geometry is, so relief patterns keep their size. */
export function setObjectScale(mat, scale, radius) {
  if (!mat.isShaderMaterial || !mat.uniforms.uObjScale) return;
  mat.uniforms.uObjScale.value = scale;
  if (radius) mat.uniforms.uObjRadius.value = radius;
}

/** Point glass materials at a (new) environment and rotation. */
export function setMaterialEnv(mat, env, rotY, intensity) {
  if (mat.isShaderMaterial && mat.uniforms.uEnv) {
    mat.uniforms.uEnv.value = env.cube;
    // three.js applies scene.environmentRotation to env lookups with the sign flipped;
    // do the same so glass reflections line up with metal ones and the background
    mat.uniforms.uEnvRot.value.setFromMatrix4(new THREE.Matrix4().makeRotationY(-rotY));
    mat.uniforms.uEnvIntensity.value = intensity;
  }
}
