// How Tutti looks: the 8-bit pet, its colours, and the theme of each page.
export const DEFAULTS = { character: 'cat', color: '#e8833a', size: 'medium', theme: 'auto', vision: 'standard', moves: true, readable: false, name: 'Tutti' };
export const SIZES = { small: 64, medium: 80, large: 112 };

// Marker colours on the student's page: the tutor's three, then the student's
// pen. The safe set (Okabe and Ito) stays apart for every kind of colour vision.
export const MARKERS = {
  standard: { tutor: ['#d1341f', '#1a5fd0', '#0c7a43'], pen: '#6a3fc4' },
  safe: { tutor: ['#d55e00', '#0072b2', '#000000'], pen: '#b0528a' },
};

// Each pet is the left half of a 16 by 16 picture, mirrored to make the rest.
// o outline, b body, s shade, l light, p pink, w white, k screen, r lamp
const PETS = {
  cat: { eye: [4, 6], mouth: 8, tail: true, rows: ['..o.....', '.obo....', '.obbo.oo', '.obpbobb', '.obbbbbb', 'obbbbbbb', 'obbbbbbb', 'obbbbbbb', 'obpbblll', '.obbblll', '..oobbbb', '..obblll', '..obblll', '..obbbbb'] },
  dog: { eye: [5, 5], mouth: 8, tail: true, rows: ['........', '...ooooo', '.oobbbbb', 'osobbbbb', 'ossobbbb', 'ossobbbb', 'ossobbbb', 'ossobbll', 'osobblll', '.oobblll', '...oobbb', '..obblll', '..obblll', '..obbbbb'] },
  frog: { eye: [3, 1], mouth: 7, rows: ['..ooo...', '.owwwo..', '.owwwooo', '.owwwbbb', 'obbbbbbb', 'obbbbbbb', 'obpbbbbb', 'obbbbbbb', 'obbbllll', '.oobllll', '..obllll', '.obbllll', 'obbbllll', 'obobbbbb'] },
  robot: { eye: [5, 5], mouth: 7, glow: true, rows: ['.......o', '.......r', '..oooooo', '.obbbbbb', '.obkkkkk', 'oobkkkkk', 'osbkkkkk', 'oobkkkkk', '.obkkkkk', '.obbbbbb', '..oooooo', '.oobssss', 'osobbbbb', '.oobbbbb'] },
  dino: { eye: [4, 5], mouth: 8, tail: true, rows: ['......os', '...oooss', '..obbbbs', '.obbbbbb', '.obbbbbb', 'obbbbbbb', 'obbbbbbb', 'obbbbbbb', 'obpbllll', '.obbllll', '..oobbbb', '.obbllll', 'osobllll', '.oobllll'] },
  axolotl: { eye: [4, 5], mouth: 7, rows: ['........', 'p..ooooo', 'pp.obbbb', '.ppobbbb', 'p.obbbbb', 'ppobbbbb', '.pobbbbb', 'p.obpbbb', '...obbbb', '....oobb', '...obbll', '..obblll', '..obblll', '...obbbb'] },
  ghost: { eye: [5, 5], mouth: 8, floats: true, rows: ['.....ooo', '...oobbb', '..obbbbb', '..obbbbb', '.obbbbbb', '.obbbbbb', '.obbbbbb', '.obpbbbb', '.obbbbbb', '.obbbbbb', 'osbbbbbb', 'obbbbbbb', 'obbbbbbs', 'obsbbbss'] },
};
export const CHARACTERS = Object.keys(PETS);

const clean = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : DEFAULTS.color);
const mix = (c, to, n) => `#${clean(c).match(/\w\w/g).map((h, i) => Math.round(parseInt(h, 16) * (1 - n) + to[i] * n).toString(16).padStart(2, '0')).join('')}`;

/** Dark or white ink, whichever is easier to read on a colour. */
export function inkOn(color) {
  const [r, g, b] = clean(color).match(/\w\w/g).map((h) => {
    const v = parseInt(h, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#171a17' : '#ffffff';
}

/** Draws one frame of a pet. beat counts up over time; walking is -1, 0 or 1. */
export function paintPet(canvas, look, { state = 'idle', beat = 0, walking = 0 } = {}) {
  if (canvas.width !== 18) canvas.width = canvas.height = 18; // 16 plus room for the outline and a hop
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 18, 18);
  const pet = PETS[look.character] ?? PETS[DEFAULTS.character];
  const color = clean(look.color);
  const ink = '#171a17';
  const colors = { o: ink, b: color, s: mix(color, [0, 0, 0], 0.28), l: mix(color, [255, 255, 255], 0.55), p: '#f08aa0', w: '#ffffff', k: '#22332c', r: '#ffd34d' };
  const step = beat % 2;
  const up = pet.floats ? [0, 1, 1, 0][(beat >> 1) % 4] : walking ? step : state === 'listening' ? 0 : (beat >> 2) % 2 ? 0 : 1;
  const cells = [];
  const put = (x, y, c) => { if (c && c !== '.') cells.push([x + 1, y + 2 - up, colors[c]]); };

  pet.rows.forEach((row, y) => [...row].forEach((c, x) => { put(x, y, c); put(15 - x, y, c); }));
  if (pet.tail) {
    const wag = (beat >> 1) % 2;
    for (const [x, y] of [[13, 13], [14, 12], [14 + wag, 11], [14 + wag, 10]]) put(x, y, 'o');
    put(13, 12, 'b');
  }
  if (pet.floats) for (const x of [0, 3, 4, 7, 8, 11, 12, 15]) put(x, 14, 'o');
  else {
    // Feet stay on the ground while the body bobs.
    for (const [x, lifted] of [[3, walking && step], [10, walking && !step]]) {
      const y = 16 - (lifted ? 1 : 0);
      for (const [dx, dy, c] of [[0, -1, 'o'], [1, -1, 'b'], [2, -1, 'o'], [0, 0, 'o'], [1, 0, 'o'], [2, 0, 'o']]) cells.push([x + dx + 1, y + dy, colors[c]]);
    }
  }

  const [ex, ey] = pet.eye;
  const shut = beat % 24 === 23;
  const lookUp = state === 'thinking' ? -1 : 0;
  const side = walking || (state === 'thinking' ? 1 : 0);
  for (const x of [ex, 15 - ex]) {
    const dx = look.character === 'frog' || state === 'thinking' ? side : 0;
    if (shut) { put(x, ey + 1, pet.glow ? 'l' : 'o'); continue; }
    put(x + dx, ey + lookUp, pet.glow ? 'l' : 'o');
    put(x + dx, ey + 1 + lookUp, pet.glow ? 'l' : 'o');
    if (state === 'listening') put(x + (x < 8 ? 1 : -1), ey, pet.glow ? 'l' : 'w');
  }
  const c = pet.glow ? 'l' : 'o';
  if (state === 'talking' && step) for (const [x, y] of [[7, 0], [8, 0], [7, 1], [8, 1]]) put(x, pet.mouth + y, y && !pet.glow ? 'p' : c);
  else for (const [x, y] of [[6, 0], [7, 1], [8, 1], [9, 0]]) put(x, pet.mouth + y, c);

  // A one-pixel light edge, so the pet stands out on any background.
  ctx.fillStyle = '#ffffff';
  for (const [x, y] of cells) { ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); }
  for (const [x, y, fill] of cells) { ctx.fillStyle = fill; ctx.fillRect(x, y, 1, 1); }
}

/** Applies the saved theme to one of the extension's own pages, and keeps it current. */
export async function applyLook(onChange = () => {}) {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const paint = async () => {
    const look = { ...DEFAULTS, ...(await chrome.storage.local.get('look')).look };
    const root = document.documentElement;
    root.dataset.theme = look.theme === 'auto' ? (dark.matches ? 'dark' : 'light') : look.theme;
    root.dataset.vision = look.vision;
    root.classList.toggle('readable', look.readable === true);
    root.style.setProperty('--accent', clean(look.color));
    root.style.setProperty('--on-accent', inkOn(look.color));
    onChange(look);
    return look;
  };
  dark.addEventListener('change', paint);
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.look) paint(); });
  return paint();
}
