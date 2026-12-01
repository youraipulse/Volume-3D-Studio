import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import fontJson from 'three/examples/fonts/helvetiker_bold.typeface.json';

/* ------------------------------------------------------------------
 * Procedural shapes
 * ------------------------------------------------------------------ */

function blobGeometry() {
  const geo = new THREE.IcosahedronGeometry(1, 64);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n =
      0.16 * Math.sin(v.x * 3.1 + 0.4) * Math.sin(v.y * 2.7 + 1.1) +
      0.10 * Math.sin(v.z * 4.3 + v.x * 1.7) +
      0.05 * Math.sin(v.y * 7.0 + v.z * 3.0);
    v.multiplyScalar(1 + n);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function pillGeometry() {
  return new THREE.CapsuleGeometry(0.5, 1.1, 24, 64);
}

function diamondGeometry() {
  // Faceted gem: crown + pavilion
  const pts = [
    new THREE.Vector2(0, -1.1),
    new THREE.Vector2(1.0, 0.15),
    new THREE.Vector2(0.62, 0.55),
    new THREE.Vector2(0, 0.55),
  ];
  return faceted(new THREE.LatheGeometry(pts, 10));
}

/** Flat faces (faceting). */
function faceted(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  return g;
}

function coinGeometry() {
  return new THREE.CylinderGeometry(1, 1, 0.22, 96, 1);
}

function archGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-1, -1);
  shape.lineTo(-1, 0);
  shape.absarc(0, 0, 1, Math.PI, 0, true);
  shape.lineTo(1, -1);
  shape.lineTo(0.5, -1);
  shape.lineTo(0.5, 0);
  shape.absarc(0, 0, 0.5, 0, Math.PI, false);
  shape.lineTo(-0.5, -1);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.5, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 8, curveSegments: 64,
  });
}

export const SHAPES = [
  { id: 'sphere',  name: 'Sphere',   make: () => new THREE.SphereGeometry(1, 128, 96) },
  { id: 'cube',    name: 'Cube',     make: () => new RoundedBoxGeometry(1.5, 1.5, 1.5, 8, 0.22) },
  { id: 'torus',   name: 'Torus',     make: () => new THREE.TorusGeometry(0.85, 0.36, 64, 160) },
  { id: 'knot',    name: 'Knot',    make: () => new THREE.TorusKnotGeometry(0.7, 0.24, 300, 48) },
  { id: 'pill',    name: 'Capsule', make: pillGeometry },
  { id: 'cone',    name: 'Cone',   make: () => new THREE.ConeGeometry(0.9, 1.7, 128, 1) },
  { id: 'cylinder',name: 'Cylinder', make: () => new THREE.CylinderGeometry(0.8, 0.8, 1.5, 128, 1) },
  { id: 'blob',    name: 'Blob',    make: blobGeometry },
  { id: 'gem',     name: 'Gem',make: diamondGeometry },
  { id: 'coin',    name: 'Coin',  make: coinGeometry },
  { id: 'arch',    name: 'Arch',    make: archGeometry },
  { id: 'ico',     name: 'Icosahedron',make: () => faceted(new THREE.IcosahedronGeometry(1, 0)) },
];

/* ------------------------------------------------------------------
 * Icons (24×24 SVG paths, Material Icons — Apache 2.0)
 * ------------------------------------------------------------------ */

export const ICONS = [
  { id: 'heart', name: 'Heart', d: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z' },
  { id: 'star', name: 'Star', d: 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z' },
  { id: 'bolt', name: 'Bolt', d: 'M7 2v11h3v9l7-12h-4l4-8z' },
  { id: 'check', name: 'Check', d: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z' },
  { id: 'play', name: 'Play', d: 'M8 5v14l11-7z' },
  { id: 'arrow', name: 'Arrow', d: 'M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z' },
  { id: 'cloud', name: 'Cloud', d: 'M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z' },
  { id: 'pin', name: 'Pin', d: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z' },
  { id: 'chat', name: 'Chat', d: 'M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z' },
  { id: 'bell', name: 'Bell', d: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z' },
  { id: 'plus', name: 'Plus', d: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z' },
  { id: 'home', name: 'Home', d: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z' },
];

/** Turns SVG markup into extruded 3D geometry. */
export function geometryFromSvg(svgText, { depth, bevel }) {
  const loader = new SVGLoader();
  const data = loader.parse(svgText);
  const shapes = [];
  for (const path of data.paths) {
    const fill = path.userData?.style?.fill;
    if (fill === 'none') continue;
    shapes.push(...SVGLoader.createShapes(path));
  }
  if (!shapes.length) throw new Error('No filled shapes found in this SVG');

  // Normalise size: source units → ~2 scene units
  const tmp = new THREE.ShapeGeometry(shapes);
  tmp.computeBoundingBox();
  const size = new THREE.Vector3();
  tmp.boundingBox.getSize(size);
  tmp.dispose();
  const unit = Math.max(size.x, size.y) / 2;

  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth: depth * unit,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel * unit,
    bevelSize: bevel * unit * 0.8,
    bevelSegments: 10,
    curveSegments: 48,
  });
  // SVG has Y pointing down. A 180° turn around X flips Y without mirroring,
  // so normals and face winding stay correct.
  geo.rotateX(Math.PI);
  return geo;
}

export function geometryFromIcon(icon, opts) {
  return geometryFromSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${icon.d}"/></svg>`, opts);
}

/* ------------------------------------------------------------------
 * 3D text
 * ------------------------------------------------------------------ */

const font = new FontLoader().parse(fontJson);

export const TEXT_UNSUPPORTED = 'Only Latin letters, digits and basic symbols are supported in 3D text';

/** Characters the bundled font can draw (others would show up as "?"). */
export function supportedText(text) {
  const glyphs = font.data.glyphs;
  return [...(text || '')].filter((ch) => ch === ' ' || glyphs[ch]).join('');
}

export function geometryFromText(text, { depth, bevel }) {
  const clean = supportedText(text).trim();
  if (!clean) throw new Error(TEXT_UNSUPPORTED);
  const size = 1;
  const geo = new TextGeometry(clean, {
    font,
    size,
    depth: depth * size,
    curveSegments: 24,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel * size,
    bevelSize: bevel * size * 0.6,
    bevelSegments: 10,
  });
  if (!geo.attributes.position?.count) {
    geo.dispose();
    throw new Error(TEXT_UNSUPPORTED);
  }
  return geo;
}
