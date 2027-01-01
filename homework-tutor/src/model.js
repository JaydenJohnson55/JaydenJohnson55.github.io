// Simple 3D models built from basic parts: free-body diagrams, molecules,
// beams, mechanisms. The AI lists the parts; this file checks and draws them.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const COLORS = { red: '#d1341f', blue: '#1a5fd0', green: '#0c7a43', orange: '#e07b12', purple: '#6a3fc4', yellow: '#eac02f', grey: '#8d97a8', black: '#2b2f3a', white: '#f4f6fa' };
const SHAPES = ['box', 'wedge', 'sphere', 'cylinder', 'cone', 'arrow', 'line'];
const MAX_PARTS = 120;

const spot = (description) => ({ type: 'array', items: { type: 'number' }, description });
export const PARTS_SCHEMA = {
  type: 'array',
  description: 'Parts of a 3D model, or empty for none. y is up. Keep everything within about 10 units of the origin. Use arrows for forces, fields and axes; spheres and cylinders for molecules; boxes, wedges and cylinders for structures and machines.',
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['shape', 'at', 'to', 'radius', 'turn', 'color', 'see_through', 'label'],
    properties: {
      shape: { type: 'string', enum: SHAPES },
      at: spot('[x, y, z]. sphere: centre. box and wedge: one corner. Others: the start.'),
      to: spot('[x, y, z]. box and wedge: the opposite corner (a wedge is highest at its smallest x and slopes down toward larger x). cylinder, cone, arrow and line: the end or tip. sphere: same as at.'),
      radius: { type: 'number', description: 'For sphere, cylinder, cone and arrow shaft, otherwise 0.' },
      turn: { type: 'number', description: 'Degrees to turn a box about the z-axis through its middle, for a block on a slope. Otherwise 0.' },
      color: { type: 'string', enum: Object.keys(COLORS) },
      see_through: { type: 'boolean' },
      label: { type: 'string', description: 'Short label, or empty.' },
    },
  },
};

const isSpot = (p) => Array.isArray(p) && p.length === 3 && p.every((n) => Number.isFinite(n) && Math.abs(n) <= 1000);

/** Returns the usable parts, dropping any that are malformed. */
export function checkParts(parts) {
  return (Array.isArray(parts) ? parts : []).slice(0, MAX_PARTS).filter((p) => {
    if (!p || !SHAPES.includes(p.shape) || !isSpot(p.at) || !isSpot(p.to)) return false;
    if (p.shape === 'sphere') return p.radius > 0 && p.radius <= 1000;
    const gaps = p.at.map((n, i) => Math.abs(n - p.to[i]));
    if (p.shape === 'box' || p.shape === 'wedge') return gaps.every((g) => g > 0);
    return gaps.some((g) => g > 0);
  });
}

function label(text, color, size) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = '600 44px system-ui';
  ctx.font = font;
  c.width = Math.ceil(ctx.measureText(text).width) + 24;
  c.height = 64;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fff';
  ctx.strokeText(text, 12, 33);
  ctx.fillStyle = color === COLORS.white || color === COLORS.yellow ? COLORS.black : color;
  ctx.fillText(text, 12, 33);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set((size * c.width) / c.height, size, 1);
  s.userData.label = true;
  return s;
}

function between(geometry, from, dir, length) {
  const m = new THREE.Mesh(geometry);
  m.position.copy(from).addScaledVector(dir, length / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  return m;
}

function build(parts) {
  const group = new THREE.Group();
  const reach = Math.max(1, ...parts.flatMap((p) => [...p.at, ...p.to].map(Math.abs)));
  for (const p of parts) {
    const color = COLORS[p.color] ?? COLORS.grey;
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: p.see_through, opacity: p.see_through ? 0.35 : 1, side: THREE.DoubleSide });
    const from = new THREE.Vector3(...p.at);
    const to = new THREE.Vector3(...p.to);
    const middle = from.clone().add(to).multiplyScalar(0.5);
    const dir = to.clone().sub(from);
    const length = dir.length();
    dir.normalize();
    const thin = reach * 0.012;
    const r = p.radius > 0 ? p.radius : p.shape === 'line' ? thin : thin * 2;
    const meshes = [];
    let tag = middle;
    if (p.shape === 'sphere') {
      const m = new THREE.Mesh(new THREE.SphereGeometry(p.radius, 32, 20));
      m.position.copy(from);
      meshes.push(m);
      tag = from.clone().add(new THREE.Vector3(0, p.radius, 0));
    } else if (p.shape === 'box' || p.shape === 'wedge') {
      const [w, h, d] = p.at.map((n, i) => Math.abs(n - p.to[i]));
      let g = new THREE.BoxGeometry(w, h, d);
      if (p.shape === 'wedge') {
        const s = new THREE.Shape([new THREE.Vector2(-w / 2, -h / 2), new THREE.Vector2(w / 2, -h / 2), new THREE.Vector2(-w / 2, h / 2)]);
        g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
      }
      const m = new THREE.Mesh(g);
      m.position.copy(middle);
      if (p.shape === 'box') m.rotation.z = THREE.MathUtils.degToRad(p.turn || 0);
      meshes.push(m);
    } else if (p.shape === 'arrow') {
      const head = Math.min(length * 0.35, Math.max(r * 5, reach * 0.07));
      meshes.push(between(new THREE.CylinderGeometry(r, r, length - head, 16), from, dir, length - head));
      meshes.push(between(new THREE.ConeGeometry(head * 0.42, head, 20), from.clone().addScaledVector(dir, length - head), dir, head));
      tag = to.clone().addScaledVector(dir, reach * 0.07);
    } else {
      const g = p.shape === 'cone' ? new THREE.ConeGeometry(r, length, 32) : new THREE.CylinderGeometry(r, r, length, p.shape === 'line' ? 8 : 32);
      meshes.push(between(g, from, dir, length));
    }
    for (const m of meshes) { m.material = material; group.add(m); }
    if (p.label) {
      const s = label(String(p.label).slice(0, 40), color, reach * 0.14);
      s.position.copy(tag);
      group.add(s);
    }
  }
  return group;
}

/** A model that can be drawn from any angle. Call close() when finished. */
export function createModel(parts, width, height) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(width, height, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f4f7fb');
  scene.add(new THREE.HemisphereLight('#ffffff', '#b9c2d0', 2.4));
  const sun = new THREE.DirectionalLight('#ffffff', 2);
  sun.position.set(5, 9, 7);
  scene.add(sun);
  const group = build(parts);
  scene.add(group);
  const ball = new THREE.Box3().setFromObject(group).getBoundingSphere(new THREE.Sphere());
  const camera = new THREE.PerspectiveCamera(40, width / height, ball.radius / 50, ball.radius * 40);
  const away = (ball.radius / Math.sin(THREE.MathUtils.degToRad(20))) * Math.max(1, height / width) * 0.86;
  const aim = (turn) => {
    camera.position.set(ball.center.x + away * Math.sin(turn) * 0.93, ball.center.y + away * 0.36, ball.center.z + away * Math.cos(turn) * 0.93);
    camera.lookAt(ball.center);
  };
  aim(0.5);

  /** Moves labels up or down on screen until none cover each other. */
  const labels = group.children.filter((o) => o.userData.label);
  function spread() {
    camera.updateMatrixWorld();
    const tall = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const placed = [];
    const boxes = labels.map((s) => {
      const at = s.position.clone().project(camera);
      const scale = 2 / (tall * camera.position.distanceTo(s.position));
      return { s, x: at.x, y: at.y, w: (s.scale.x * scale) / camera.aspect, h: s.scale.y * scale };
    }).sort((a, b) => a.y - b.y);
    for (const b of boxes) {
      const clear = (y) => placed.every((p) => Math.abs(p.x - b.x) >= (p.w + b.w) / 2 || Math.abs(p.y - y) >= (p.h + b.h) * 0.46);
      const shift = [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, 3, 4, 5, 6].find((k) => clear(b.y + k * b.h)) ?? 0;
      b.y += shift * b.h;
      b.s.center.set(0.5, 0.5 - shift);
      placed.push(b);
    }
  }
  return {
    canvas: renderer.domElement,
    draw(turn) { if (turn !== undefined) aim(turn); spread(); renderer.render(scene, camera); },
    camera,
    center: ball.center,
    close() {
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

const live = [];

/** Puts a model the student can spin and zoom into the page. */
export function mountModel(parent, parts, width, height) {
  // Browsers allow only a few 3D views at once, so old ones become pictures.
  while (live.length >= 3) live.shift()();
  const model = createModel(parts, width, height);
  const { canvas } = model;
  canvas.className = 'model';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `3D model. ${parts.map((p) => p.label).filter(Boolean).join(', ')}. Drag or use the arrow keys to turn it.`);
  parent.append(canvas);
  const controls = new OrbitControls(model.camera, canvas);
  controls.target.copy(model.center);
  controls.addEventListener('change', () => model.draw());
  controls.update();
  canvas.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key];
    if (!step) return;
    e.preventDefault();
    const s = new THREE.Spherical().setFromVector3(model.camera.position.clone().sub(model.center));
    s.theta += step[0];
    s.phi = Math.max(0.1, Math.min(3, s.phi + step[1]));
    model.camera.position.setFromSpherical(s).add(model.center);
    controls.update();
  });
  model.draw();
  const retire = () => {
    model.draw();
    const img = new Image();
    img.src = canvas.toDataURL();
    img.alt = canvas.getAttribute('aria-label');
    img.className = 'model';
    canvas.replaceWith(img);
    controls.dispose();
    model.close();
  };
  live.push(retire);
  return () => {
    const i = live.indexOf(retire);
    if (i < 0) return;
    live.splice(i, 1);
    canvas.remove();
    controls.dispose();
    model.close();
  };
}
