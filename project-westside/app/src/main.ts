import * as THREE from 'three';
import './ui/style.css';
import { gunzipJson } from './world/format';
import { CollisionWorld } from './world/collide';
import { Streamer } from './world/streamer';
import { Sky } from './world/sky';
import { Lamps } from './world/lamps';
import { U } from './world/materials';
import { EF, Nav, type Edge } from './world/nav';
import { Controller, DT, idle, type Input, type Mode } from './player/controller';
import { Avatar } from './player/avatar';
import { Autopilot } from './player/autopilot';
import { CarPilot, drivable, lanePath, type LanePath } from './player/cardriver';
import { MapView, inRing, type Manifest } from './ui/mapview';
import { Landmarks } from './landmarks';
import { Heroes } from './heroes';
import { searchable } from './world/labels';
import { Labels, type LabelData } from './world/labels';
import { CityLife } from './sim/citylife';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T, BASE = new URL('data/', document.baseURI).href, t0 = performance.now(), params = new URLSearchParams(location.search);
const json = async <T>(f: string): Promise<T> => { const r = await fetch(BASE + f); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return f.endsWith('.gz') ? gunzipJson<T>(await r.arrayBuffer()) : r.json(); };

/** Start points use real coordinates in world metres (EPSG:26911 minus origin). Yaw 0 = north. */
const SPOTS = [
  { n: 'Santa Monica Pier', d: 'Ocean and Colorado, facing the pier entrance', x: -10, z: 541, yaw: 2.34 },
  { n: 'Third Street Promenade', d: 'The car-free blocks, north of Broadway', x: -96, z: 128, yaw: .76 },
  { n: 'Palisades Park', d: 'Bluff-top path above the Pacific', x: -761, z: -200, yaw: .5 },
  { n: 'Santa Monica College', d: 'Pico Boulevard at the main campus', x: 2194, z: -207, yaw: -1.01 },
  { n: 'Mar Vista', d: 'Venice Boulevard near Grand View', x: 5798, z: 1394, yaw: 2.12 },
];

async function boot() {
  const store = JSON.parse(localStorage.getItem('westside') ?? '{}'), save = () => { try { localStorage.setItem('westside', JSON.stringify(store)); } catch { /* storage may be blocked */ } };
  const canvas = $<HTMLCanvasElement>('#view'); let r: THREE.WebGLRenderer;
  try { r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { $('#load').textContent = 'This page needs WebGL 2. Turn on hardware acceleration in your browser settings, or try another browser.'; return; }
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.22; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(68, 1, .12, 14000), sky = new Sky(); scene.fog = sky.fog; scene.add(sky.group);
  const man = await json<Manifest>('manifest.json'), world = new CollisionWorld(), stream = new Streamer(world, man.tiles, BASE); scene.add(stream.group);
  void sky.backdrop(BASE, man.backdrop).catch(e => console.warn('backdrop', e));
  const lamps = new Lamps(stream); scene.add(lamps.group);
  const me = new Controller(world), avatar = new Avatar(); scene.add(avatar.root);
  const landmarks = new Landmarks(world, stream); scene.add(landmarks.group); const heroes = new Heroes(world, stream); scene.add(heroes.group); stream.onTile = raw => { landmarks.tile(raw); heroes.tile(raw); labels?.tile(raw); }; let labels: Labels | null = null;
  const map = new MapView(man, BASE, $<HTMLCanvasElement>('#mini canvas'), $<HTMLCanvasElement>('#big'), $('#north'));
  let nav: Nav | null = null, places: any[] = [], life: CityLife | null = null, streets: [string, number, number][] = [];

  // ------------------------------------------------------------ graphics
  const G: Record<string, any> = { low: { r: 420, d: 160, t: 70, sh: 0, px: .8 }, medium: { r: 800, d: 280, t: 140, sh: 1024, px: 1.25 }, high: { r: 1400, d: 420, t: 230, sh: 2048, px: 2 } };
  let level = 'medium', scale = 1; const gfx = (l: string) => { level = l; const g = G[l]; stream.radius = g.r; stream.detailRadius = g.d; stream.treeRadius = g.t; sky.shadows(g.sh); r.shadowMap.enabled = g.sh > 0; U.uDetail.value = l === 'low' ? .4 : 1; for (const m of [stream.gmat, stream.mmat, stream.bmat]) m.needsUpdate = true; resize(); };
  const resize = () => { r.setPixelRatio(Math.min(devicePixelRatio, G[level].px) * scale); r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }; addEventListener('resize', resize);
  const choice = params.get('gfx') ?? store.gfx ?? 'auto'; gfx(choice === 'auto' ? ((navigator as any).deviceMemory <= 4 || matchMedia('(pointer:coarse)').matches ? 'low' : 'medium') : choice); $<HTMLSelectElement>('#gfx').value = choice; let auto = choice === 'auto';

  // ------------------------------------------------------------ input
  const keys = new Set<string>(); let first = store.first ?? false, look = { yaw: 0, pitch: -.08, t: 0 }, stick = { x: 0, y: 0 }, touchBrake = false, playing = false, pilot: Autopilot | null = null, jump = false;
  const typing = (e: Event): boolean => /^(INPUT|SELECT)$/.test((e.target as HTMLElement).tagName) && (e.target as HTMLInputElement).type !== 'range';
  addEventListener('keydown', (e: KeyboardEvent) => { if (!playing || typing(e) || e.metaKey || e.ctrlKey || $<HTMLDialogElement>('#map').open && e.code !== 'KeyM') return; keys.add(e.code); if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); if (e.repeat) return; if (e.code === 'Space') jump = true; const a: Record<string, string> = { KeyE: 'mode', KeyV: 'view', KeyM: $<HTMLDialogElement>('#map').open ? 'closemap' : 'map', KeyR: 'reset', KeyL: 'labels', Escape: 'closecard' }; if (a[e.code]) act(a[e.code]); if (e.code === 'Slash') { e.preventDefault(); $('#q').focus(); } });
  addEventListener('keyup', (e: KeyboardEvent) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  let dragging = -1, moved = 0; canvas.addEventListener('pointerup', e => { if (dragging === e.pointerId && moved < 6 && playing) inspect(e.clientX, e.clientY); }); canvas.addEventListener('pointerdown', e => { dragging = e.pointerId; moved = 0; canvas.setPointerCapture(e.pointerId); (document.activeElement as HTMLElement)?.blur?.(); }); canvas.addEventListener('pointermove', e => { if (e.pointerId !== dragging) return; moved += Math.abs(e.movementX) + Math.abs(e.movementY); const k = .0045; if (me.mode === 'walk') { me.yaw -= e.movementX * k; } else { look.yaw -= e.movementX * k; } look.pitch = Math.max(-1.1, Math.min(.9, look.pitch - e.movementY * k)); look.t = 2.2; }); for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => dragging = -1);
  const st = $('#stick'), knob = $('#stick i'); let sid = -1; const mv = (e: PointerEvent) => { const b = st.getBoundingClientRect(), x = (e.clientX - b.left - 60) / 50, y = (e.clientY - b.top - 60) / 50, l = Math.max(1, Math.hypot(x, y)); stick = { x: x / l, y: y / l }; knob.style.transform = `translate(${stick.x * 35}px,${stick.y * 35}px)`; }; st.addEventListener('pointerdown', e => { sid = e.pointerId; st.setPointerCapture(sid); mv(e); }); st.addEventListener('pointermove', e => { if (e.pointerId === sid) mv(e); }); for (const n of ['pointerup', 'pointercancel']) st.addEventListener(n, () => { sid = -1; stick = { x: 0, y: 0 }; knob.style.transform = ''; });
  $('#brake').addEventListener('pointerdown', () => touchBrake = true); for (const n of ['pointerup', 'pointerleave', 'pointercancel']) $('#brake').addEventListener(n, () => touchBrake = false);
  const input = (): Input => { const i = idle(), k = (...c: string[]) => c.some(q => keys.has(q)) ? 1 : 0; i.fwd = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - stick.y; const s = k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight') - stick.x; if (me.mode === 'walk') { i.strafe = -(k('KeyA') - k('KeyD')); i.steer = k('ArrowLeft') - k('ArrowRight') - stick.x; i.jump = jump; } else i.steer = Math.max(-1, Math.min(1, s)); i.fwd = Math.max(-1, Math.min(1, i.fwd)); i.brake = !!k('Space') || touchBrake; i.boost = !!k('ShiftLeft', 'ShiftRight') || Math.hypot(stick.x, stick.y) > .97 && me.mode === 'walk'; jump = false; if (pilot && (i.fwd || i.steer || i.brake || i.strafe)) stopPilot(); return i; };

  // ------------------------------------------------------------ actions
  const NEXT: Record<Mode, string> = { walk: 'Ride bike', bike: 'Drive car', car: 'Walk' }, AUTO: Record<Mode, string> = { walk: 'Walk it for me', bike: 'Ride it for me', car: 'Drive it for me' };
  const setMode = (m: Mode) => { const from = me.mode; stopPilot(); me.speed = 0; me.lean = me.steerAngle = me.roll = 0; me.mode = m; $('[data-act=mode]').textContent = NEXT[m]; $('#auto').textContent = AUTO[m]; if (!spawned) return; if (m === 'car') parkCar(); else if (from === 'car') { for (const s of [1.5, -1.5]) { const x = me.x - Math.cos(me.yaw) * s, z = me.z + Math.sin(me.yaw) * s, y = me.y; if (!world.crosses(me.x, me.z, x, z, y) && !world.resolve(x, z, y, .35, 1.7).hit) { me.spawn(x, z, me.yaw, y + .4); break; } } } if (route && map.marks.dest) goTo(map.marks.dest[0], map.marks.dest[1], route.name); };
  /** Put the car on a legal lane. A car already standing on a drivable surface stays where it is unless `force`. */
  const parkCar = (force = false) => {
    const h = nav?.nearestCar(me.x, me.z), g = h && nav!.edges[h.e].pts, along = !g || h.d > 12 || Math.abs(Math.cos(Math.atan2(-(g[h.seg + 2] - g[h.seg]), -(g[h.seg + 3] - g[h.seg + 1])) - me.yaw)) > .7;
    if (!force && along && drivable(world, me.x, me.z, me.y) && me.spawn(me.x, me.z, me.yaw, me.y + .3)) return; if (!nav || !h) return; const e = nav.edges[h.e], m = nav.carParts().main;
    let best: { x: number; z: number; yaw: number; d: number } | null = null; for (const fwd of [true, false]) { if (!Nav.allowed(e, 'car', fwd) || !m[h.e * 2 + (fwd ? 0 : 1)]) continue; const P = lanePath(nav, [{ e: h.e, fwd }]).pts, a = nav.nodes[fwd ? e.a : e.b][2], b = nav.nodes[fwd ? e.b : e.a][2]; P.forEach((p, i) => { const q = P[Math.min(P.length - 1, i + 3)], r = P[Math.max(0, i - 3)], yaw = Math.atan2(-(q[0] - r[0]), -(q[1] - r[1])), d = Math.hypot(p[0] - h.x, p[1] - h.z) + (Math.cos(yaw - me.yaw) < 0 ? 6 : 0) + (i < 5 || i > P.length - 5 ? 4 : 0); if (best && d >= best.d) return; if (!world.has(p[0], p[1])) { best = { x: p[0], z: p[1], yaw, d }; return; } const y = a + (b - a) * i / Math.max(1, P.length - 1) + .5; if (me.spawn(p[0], p[1], yaw, y) && Math.hypot(me.x - p[0], me.z - p[1]) < .6) best = { x: me.x, z: me.z, yaw, d }; }); }
    const p = best as { x: number; z: number; yaw: number } | null; if (!p) return; if (world.has(p.x, p.z)) me.spawn(p.x, p.z, p.yaw); else { target = p as any; me.x = p.x; me.z = p.z; me.yaw = p.yaw; spawned = false; } camYaw = p.yaw; look.yaw = 0;
  };
  const act = (a: string) => {
    if (a === 'mode') setMode(me.mode === 'walk' ? 'bike' : me.mode === 'bike' ? 'car' : 'walk');
    if (a === 'view') { first = !first; store.first = first; save(); $('[data-act=view]').textContent = first ? 'Third person' : 'First person'; }
    if (a === 'reset' && me.mode === 'car') { stopPilot(); parkCar(true); } else if (a === 'reset') { stopPilot(); const n = nav?.nearest(me.x, me.z, e => !!(e.fl & EF.WALK) && !(e.fl & (EF.TUNNEL | EF.PRIVATE | EF.BRIDGE | EF.INDOOR))); if (n) me.spawn(n.x, n.z, me.yaw); else me.reset(); }
    if (a === 'settings') { const s = $('#settings'); s.hidden = !s.hidden; $('[data-act=settings]').setAttribute('aria-expanded', String(!s.hidden)); }
    if (a === 'labels') { const c = $<HTMLInputElement>('#names'); c.checked = !c.checked; c.onchange?.(new Event('change')); } if (a === 'closecard') { $('#card').hidden = true; labels?.deselect(); }
    if (a === 'map') { $<HTMLDialogElement>('#map').showModal(); keys.clear(); map.open(); } if (a === 'closemap') $<HTMLDialogElement>('#map').close();
  };
  document.querySelectorAll<HTMLElement>('[data-act]').forEach(b => b.addEventListener('click', () => { act(b.dataset.act!); b.blur(); })); $('[data-act=view]').textContent = first ? 'Third person' : 'First person';
  document.querySelectorAll<HTMLElement>('[data-layer]').forEach(b => b.addEventListener('click', () => { document.querySelectorAll('[data-layer]').forEach(q => q.setAttribute('aria-pressed', String(q === b))); void map.setLayer(b.dataset.layer as any, $('#legend')); $('#maphelp').hidden = b.dataset.layer === 'data'; }));
  $<HTMLSelectElement>('#gfx').onchange = e => { const v = (e.target as HTMLSelectElement).value; store.gfx = v; save(); auto = v === 'auto'; scale = 1; gfx(auto ? 'medium' : v); };
  const hr = $<HTMLInputElement>('#hour'), showHour = () => { const h = sky.hour, m = Math.floor(h % 1 * 60); $('#hourv').textContent = `${(Math.floor(h) + 11) % 12 + 1}:${String(m).padStart(2, '0')} ${h % 24 < 12 ? 'am' : 'pm'}`; hr.value = String(h); }; sky.hour = +(params.get('hour') ?? store.hour ?? 16); hr.oninput = () => { sky.hour = +hr.value; store.hour = sky.hour; save(); showHour(); }; showHour();
  const li = $<HTMLInputElement>('#life'); li.value = params.get('life') ?? store.life ?? '0.5'; li.oninput = () => { life?.setDensity(+li.value); store.life = li.value; save(); }; const kmh = $<HTMLInputElement>('#metric'); kmh.checked = !!store.kmh; const nm = $<HTMLInputElement>('#names'); nm.checked = store.names ?? true; nm.onchange = () => { if (labels) labels.on = nm.checked; store.names = nm.checked; save(); }; kmh.onchange = () => { store.kmh = kmh.checked; save(); }; $<HTMLInputElement>('#stats').onchange = e => $('#perf').hidden = !(e.target as HTMLInputElement).checked;

  // ------------------------------------------------------------ building card
  const caster = new THREE.Raycaster(), inspect = (px: number, py: number) => {
    caster.setFromCamera(new THREE.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), cam); const f = labels?.identify(caster.ray), c = $('#card'); c.hidden = !f; if (!f) return; const ft = Math.round(f.height * 3.28084);
    $('#card h2').textContent = f.title; $('#card .kind').textContent = [f.kind === f.title ? '' : f.kind, f.address].filter(Boolean).join(', '); $('#card .size').textContent = `${ft} ft tall (${f.height.toFixed(1)} m)${f.floors ? `, ${f.floors} ${f.floors === 1 ? 'floor' : 'floors'}` : ''}`;
    const ul = $('#card ul'); ul.replaceChildren(...f.tenants.slice(0, 8).map(t => { const l = document.createElement('li'); l.textContent = t; return l; })); if (f.tenants.length > 8) { const l = document.createElement('li'); l.textContent = `and ${f.tenants.length - 8} more`; ul.append(l); } ul.hidden = !f.tenants.length; $('#card .src').textContent = `${f.measured ? 'Height measured from aerial lidar.' : 'Height estimated.'} Windows, materials and colors are approximate.`;
  };

  // ------------------------------------------------------------ routes
  const rmat = new THREE.MeshBasicMaterial({ color: 0xe0662f, transparent: true, opacity: .8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); let rmesh: THREE.Mesh | null = null, route: { pts: number[][]; name: string; len: number; lane?: LanePath } | null = null, follow: Autopilot | null = null;
  const stopPilot = () => { if (pilot) { pilot = null; $('#auto').textContent = AUTO[me.mode]; } };
  const endRoute = () => { route = null; follow = null; stopPilot(); map.marks.route = map.marks.dest = undefined; $('#guide').hidden = true; if (rmesh) { scene.remove(rmesh); rmesh.geometry.dispose(); rmesh = null; } };
  const drawRoute = () => { if (!route || !follow) return; if (rmesh) { scene.remove(rmesh); rmesh.geometry.dispose(); } const v: number[] = [], ix: number[] = [], P = route.pts; let py = me.y; for (let i = Math.max(0, follow.i - 4), run = 0; i < P.length - 1 && run < 420; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < .05) continue; const n = Math.ceil(l / 2.5), nx = -(bz - az) / l * .28, nz = (bx - ax) / l * .28; for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n, s = world.surface(x, z, py + 1, 1.5); if (!s) continue; py = s.y; const o = v.length / 3; v.push(x + nx, s.y + .07, z + nz, x - nx, s.y + .07, z - nz); if (k) ix.push(o - 2, o, o - 1, o - 1, o, o + 1); } run += l; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); rmat.side = THREE.DoubleSide; rmesh = new THREE.Mesh(g, rmat); rmesh.frustumCulled = false; scene.add(rmesh); };
  const goTo = (x: number, z: number, name: string) => {
    if (!nav) return; if (me.mode === 'car') { const p = nav.carPlan(me.x, me.z, me.yaw, x, z); endRoute(); if (!p) { $('#guide').hidden = false; $('#guide strong').textContent = 'No legal route found'; $('#guide span').textContent = `Try another point near ${name}.`; return; } const lane = lanePath(nav, p.legs, p.skip, p.cut); route = { pts: lane.pts, name, len: lane.len, lane }; follow = new CarPilot(lane); map.marks.route = lane.pts; map.marks.dest = [x, z]; $('#guide').hidden = false; $('#guide strong').textContent = name; drawRoute(); return; }
    const mode = me.mode, ok = (e: Edge) => Nav.allowed(e, mode), a = nav.nearest(me.x, me.z, ok, 12), b = nav.nearest(x, z, ok, 12); if (!a || !b) return; const ea = nav.edges[a.e], eb = nav.edges[b.e], d = (n: number, q: any) => Math.hypot(nav!.nodes[n][0] - q.x, nav!.nodes[n][1] - q.z), na = d(ea.a, a) < d(ea.b, a) ? ea.a : ea.b, nb = d(eb.a, b) < d(eb.b, b) ? eb.a : eb.b, p = nav.route(na, nb, mode);
    endRoute(); if (!p || p.pts.length < 2) { $('#guide').hidden = false; $('#guide strong').textContent = 'No legal route found'; $('#guide span').textContent = `Try another point near ${name}.`; return; }
    route = { pts: p.pts, name, len: p.len }; follow = new Autopilot(p.pts, 7); map.marks.route = p.pts; map.marks.dest = [x, z]; $('#guide').hidden = false; $('#guide strong').textContent = name; drawRoute();
  };
  $('#endroute').onclick = endRoute; $('#auto').onclick = () => { if (pilot) return stopPilot(); if (!route) return; if (me.mode === 'car' || Math.hypot(route.pts[0][0] - me.x, route.pts[0][1] - me.z) > 60) goTo(map.marks.dest![0], map.marks.dest![1], route.name); if (!route) return; pilot = follow = route.lane ? new CarPilot(route.lane) : new Autopilot(route.pts, me.mode === 'bike' ? 7 : 4); $('#auto').textContent = 'Take over'; };
  map.onPick = (x, z) => { goTo(x, z, nameAt(x, z) || 'Dropped pin'); map.drawBig(); };
  const nameAt = (x: number, z: number) => { const n = nav?.nearest(x, z, e => !!e.name && !e.cls.startsWith('footway'), 2); return n && n.d < 90 ? nav!.edges[n.e].name : ''; };

  // ------------------------------------------------------------ search
  // Named buildings, landmarks and shops arrive with the labels, separately from the public-place list.
  let extra: any[] = []; const merge = (p: any[]) => { const at = new Map<string, any[]>(); for (const e of p) { const k = e[0].toLowerCase(), l = at.get(k); l ? l.push(e) : at.set(k, [e]); } return [...p, ...extra.filter(e => { const k = e[0].toLowerCase(), l = at.get(k); if (l?.some(o => Math.hypot(o[2] - e[2], o[3] - e[3]) < 150)) return false; l ? l.push(e) : at.set(k, [e]); return true; })]; };
  const q = $<HTMLInputElement>('#q'), hits = $('#hits'); let sel = 0;
  const find = () => { const s = q.value.trim().toLowerCase(); hits.innerHTML = ''; hits.hidden = !s; if (!s) return; const sc = (n: string) => { const l = n.toLowerCase(); return l === s ? 0 : l.startsWith(s) ? 1 : l.includes(' ' + s) ? 2 : l.includes(s) ? 3 : 9; }, o: [number, string, string, number, number][] = []; for (const [n, x, z] of streets) { const k = sc(n); if (k < 9) o.push([k, n, 'Street', x, z]); } for (const p of places) { const k = sc(p[0]); if (k < 9) o.push([k + .2 - (p[4] === 1 ? .15 : 0), p[0], p[1], p[2], p[3]]); } o.sort((a, b) => a[0] - b[0] || Math.hypot(a[3] - me.x, a[4] - me.z) - Math.hypot(b[3] - me.x, b[4] - me.z)); if (!o.length) { const l = document.createElement('li'); l.className = 'none'; l.textContent = nav ? 'Nothing by that name here. Try a street, park or business.' : 'Search is still loading.'; hits.append(l); return; } sel = 0; o.slice(0, 7).forEach((h, i) => { const l = document.createElement('li'), b = document.createElement('button'), m = document.createElement('small'), d = Math.hypot(h[3] - me.x, h[4] - me.z) / 1609.34; b.type = 'button'; b.textContent = h[1]; m.textContent = `${h[2][0].toUpperCase()}${h[2].slice(1)}, ${d < .19 ? Math.round(d * 5280 / 50) * 50 + ' ft' : d.toFixed(1) + ' mi'} away`; b.append(m); b.setAttribute('aria-selected', String(!i)); b.onclick = () => { hits.hidden = true; q.value = ''; q.blur(); goTo(h[3], h[4], h[1]); }; l.append(b); hits.append(l); }); };
  q.oninput = find; q.onfocus = find; q.onkeydown = e => { const b = [...hits.querySelectorAll('button')]; if (e.key === 'Escape') { q.value = ''; find(); q.blur(); } if (/Arrow(Up|Down)/.test(e.key) && b.length) { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : b.length - 1)) % b.length; b.forEach((x, i) => x.setAttribute('aria-selected', String(i === sel))); } }; $('#search').onsubmit = e => { e.preventDefault(); ([...hits.querySelectorAll('button')][sel] as HTMLElement)?.click(); }; document.addEventListener('pointerdown', e => { if (!$('#search').contains(e.target as Node)) hits.hidden = true; });

  // ------------------------------------------------------------ start
  let camPos = new THREE.Vector3(), camYaw = 0, spawned = false, target = SPOTS[0], first3 = 0; const spots = $('#spots');
  const place = (s: { x: number; z: number; yaw: number }) => { target = s as any; me.x = s.x; me.z = s.z; me.yaw = camYaw = s.yaw; spawned = false; endRoute(); };
  SPOTS.forEach(s => { const b = document.createElement('button'), m = document.createElement('small'); b.textContent = s.n; m.textContent = s.d; b.append(m); b.onclick = () => { place(s); $('#start').hidden = true; $('#hud').hidden = false; playing = true; canvas.focus(); }; spots.append(b); });
  const at = params.get('at')?.split(',').map(Number); place(at && at.length >= 2 && at.every(Number.isFinite) ? { x: at[0], z: at[1], yaw: at[2] ?? 0 } : SPOTS[0]); if (params.has('play')) { $('#start').hidden = true; $('#hud').hidden = false; playing = true; }
  void Promise.all([json<any>('nav.json.gz'), json<any[]>('places.json.gz')]).then(([n, p]) => { nav = new Nav(n); labels?.setNav(nav); places = merge(p); const m = new Map<string, [number, number, number]>(); for (const e of nav.edges) if (e.name && !e.cls.startsWith('footway')) { const k = m.get(e.name), i = (e.pts.length >> 2) * 2; if (!k || e.len > k[2]) m.set(e.name, [e.pts[i], e.pts[i + 1], e.len]); } streets = [...m].map(([k, v]) => [k, v[0], v[1]]); life = new CityLife(nav, world, 1337); life.setDensity(+li.value); scene.add(life.group); }).catch(e => { console.error(e); $('#blade span').textContent = 'Search and routes could not load. Reload to try again.'; });

  void Promise.all([json<LabelData>('labels.json.gz'), document.fonts.load('800 20px Overpass'), document.fonts.load('600 20px Overpass')]).then(([d]) => { labels = new Labels(world, stream, d, $('#tags')); extra = searchable(d); places = merge(places); labels.on = nm.checked; scene.add(labels.group); if (nav) labels.setNav(nav); }).catch(e => console.warn('labels', e));

  // ------------------------------------------------------------ loop
  let last = performance.now(), acc = 0, slow = 0, blade = '', ft: number[] = [], hudT = 0, rT = 0; const focus = new THREE.Vector3(), prev = { x: 0, y: 0, z: 0, yaw: 0 }, sm = { y: 0 };
  const district = (x: number, z: number) => man.bounds.santa_monica.some(k => inRing(x, z, k)) ? 'Santa Monica' : man.bounds.mar_vista.some(k => inRing(x, z, k)) ? 'Mar Vista, Los Angeles' : z > -400 || x > 0 ? 'Los Angeles' : '';
  const frame = (now: number) => {
    const raw = (now - last) / 1000, dt = Math.min(.1, raw); last = now; stream.update(me.x, me.z); if ($<HTMLInputElement>('#flow').checked) { sky.hour = (sky.hour + dt / 60) % 24; showHour(); }
    if (!spawned && world.has(me.x, me.z)) { me.spawn(target.x, target.z, target.yaw); spawned = true; if (me.mode === 'car') parkCar(); sm.y = me.y; look.yaw = 0; if (!first3) { first3 = (performance.now() - t0) / 1000; $('#load').textContent = ''; } }
    if (spawned) { acc = Math.min(acc + dt, .1); while (acc >= DT) { Object.assign(prev, { x: me.x, y: me.y, z: me.z, yaw: me.yaw }); const i = playing ? pilot ? (input(), pilot ? pilot.step(me, DT) : idle()) : input() : idle(); me.step(i); acc -= DT; if (pilot?.done) endRoute(); } }
    const f = acc / DT, vx = prev.x + (me.x - prev.x) * f, vz = prev.z + (me.z - prev.z) * f, jumpd = Math.hypot(me.x - prev.x, me.z - prev.z) > 3, x = jumpd ? me.x : vx, z = jumpd ? me.z : vz; sm.y += (me.y - sm.y) * (Math.abs(me.y - sm.y) > 2 ? 1 : Math.min(1, dt * 14)); const y = sm.y;
    look.t -= dt; if (look.t < 0 && Math.abs(me.speed) > 1 && me.mode !== 'walk') { look.yaw *= 1 - Math.min(1, dt * 2); look.pitch += (-.08 - look.pitch) * Math.min(1, dt * 1.5); }
    if (first && me.mode === 'car') camYaw = me.yaw; camYaw += Math.atan2(Math.sin(me.yaw - camYaw), Math.cos(me.yaw - camYaw)) * Math.min(1, dt * (first ? 14 : me.mode === 'walk' ? 12 : 5)); const a = camYaw + look.yaw, car = me.mode === 'car', eye = me.mode === 'bike' ? 1.62 : 1.68; focus.set(x, y, z);
    if (!playing) { const q = now * .00004; cam.position.set(x + Math.sin(q + 2.2) * 95, y + 42, z + Math.cos(q + 2.2) * 95); cam.lookAt(x - 14, y + 5, z); }
    else if (first && car) { const cs = Math.cos(me.yaw), sn = Math.sin(me.yaw); cam.position.set(x - cs * .37 + sn * .14, y + 1.23 - Math.sin(me.pitch) * .14 + me.roll * -.37, z + sn * .37 + cs * .14); cam.rotation.set(look.pitch + .02 + me.pitch, a, me.roll + me.lean * .5, 'YXZ'); }
    else if (first) { camPos.set(x - Math.sin(me.yaw) * .1, y + eye, z - Math.cos(me.yaw) * .1); cam.position.copy(camPos); cam.rotation.set(look.pitch + me.pitch * .5, a, me.lean * .55, 'YXZ'); }
    else { const d = car ? 7.6 : me.mode === 'bike' ? 4.6 : 3.6, up = (car ? 2.3 : 1.75) - look.pitch * d; let k = 1; for (let i = 1; i <= 8; i++) { const cx = x + Math.sin(a) * d * i / 8, cz = z + Math.cos(a) * d * i / 8; if (world.crosses(x, z, cx, cz, y + .8) || (i > 1 && world.resolve(cx, cz, y + .8, .12, .8).hit)) { k = (i - 1) / 8; break; } } const cx = x + Math.sin(a) * d * Math.max(.18, k), cz = z + Math.cos(a) * d * Math.max(.18, k), g = world.surface(cx, cz, y + 1, 1); cam.position.set(cx, Math.max(y + up, (g?.y ?? y) + .4), cz); cam.lookAt(x - Math.sin(a) * 1.5, y + 1.45, z - Math.cos(a) * 1.5); }
    const save3 = { x: me.x, y: me.y, z: me.z }; me.x = x; me.y = y; me.z = z; avatar.update(me, dt, playing && spawned); Object.assign(me, save3); if (first && playing) { me.x = x; me.y = y; me.z = z; avatar.firstPerson(true, me); Object.assign(me, save3); }
    sky.update(cam, focus, now / 1000, stream.radius); lamps.update(focus, now, 1 - sky.day); life?.update(dt, focus, 1 - sky.day); landmarks.update(dt, now / 1000, focus, 1 - sky.day); heroes.update(dt, now / 1000, focus, 1 - sky.day);
    if (route && follow) { if (follow !== pilot) follow.step(me, 0); if (now - rT > 1500) { rT = now; drawRoute(); } if (follow.done) endRoute(); }
    if (playing && now - hudT > 90) { hudT = now; const v = Math.abs(me.speed); $('#speed output').textContent = String(Math.round(v * (kmh.checked ? 3.6 : 2.23694))); $('#speed span').textContent = kmh.checked ? 'km/h' : 'mph'; const n = nameAt(me.x, me.z), d = district(me.x, me.z), key = n + d; if (key !== blade) { blade = key; $('#blade b').textContent = n || d || 'Santa Monica Beach'; $('#blade span').textContent = n ? d : ''; } map.marks.x = me.x; map.marks.z = me.z; map.marks.yaw = me.yaw + (me.mode === 'bike' ? 0 : 0); map.drawMini(); if (route && follow) { const m = (follow.total - follow.s); $('#guide span').textContent = `${(m / 1609.34).toFixed(1)} mi left, about ${Math.max(1, Math.round(m / (me.mode === 'car' ? 10 : me.mode === 'bike' ? 5 : 1.4) / 60))} min`; } }
    cam.updateMatrixWorld(); labels?.update(cam, innerWidth, innerHeight, now, 1 - sky.day, playing);
    r.render(scene, cam);
    ft.push(raw * 1000); if (ft.length > 90) ft.shift(); if (ft.length === 90 && !document.hidden) { const m = [...ft].sort((p, q) => p - q)[45]; if (auto && playing) { slow = m > 30 ? slow + 1 : m < 14 ? slow - 1 : 0; if (slow > 120) { slow = 0; if (scale > .65) { scale -= .12; resize(); } else if (level !== 'low') { scale = 1; gfx(level === 'high' ? 'medium' : 'low'); } } else if (slow < -900) { slow = 0; if (scale < 1) { scale = Math.min(1, scale + .12); resize(); } else if (level === 'medium') gfx('high'); } }
      if (!$('#perf').hidden) $('#perf').textContent = `${(1000 / m).toFixed(0)} fps median (${m.toFixed(1)} ms)\n${level} graphics, ${Math.round(scale * 100)}% resolution\n${(r.info.render.triangles / 1e6).toFixed(2)}M triangles, ${r.info.render.calls} draws\n${stream.live.size} tiles, ${(stream.downloaded / 1e6).toFixed(1)} MB loaded\nready in ${first3.toFixed(1)} s\n${(me.x + man.origin[0]).toFixed(1)} E, ${(man.origin[1] - me.z).toFixed(1)} N, ${me.y.toFixed(2)} m`; }
    requestAnimationFrame(frame);
  }; requestAnimationFrame(frame);
  const m0 = params.get('mode'); if (m0 === 'car' || m0 === 'walk') setMode(m0);
  Object.assign(window, { __ws: { me, setMode, world, stream, sky, cam, r, scene, map, goTo, place, act, gfx, get nav() { return nav; }, get life() { return life; }, get labels() { return labels; }, inspect, get ready() { return spawned; }, get startSeconds() { return first3; }, get route() { return route; }, get ft() { return ft; }, setInput(k: string, on: boolean) { on ? keys.add(k) : keys.delete(k); } } });
}
boot().catch(e => { console.error(e); $('#load').textContent = 'The map data could not load. Check your connection and reload the page.'; });
