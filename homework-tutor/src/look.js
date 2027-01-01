// How the tutor looks: its on-screen buddy and the colours of its pages.
export const DEFAULTS = { character: 'blob', color: '#6a3fc4', size: 'medium', theme: 'auto', readable: false, name: 'Tutti' };
export const SIZES = { small: 52, medium: 72, large: 100 };

// Each body is drawn in a 100 by 100 box, with the face near (50, 54).
const BODIES = {
  blob: '<path class="b" d="M50 10C78 8 93 30 91 56C89 82 72 93 49 93C24 93 9 80 9 55C9 30 25 12 50 10Z"/>',
  cat: '<path class="b" d="M14 12L36 26Q50 22 64 26L86 12Q94 36 90 58C87 82 70 92 50 92C30 92 13 82 10 58Q6 36 14 12Z"/><path class="d" d="M6 60L24 63M6 72L24 70M94 60L76 63M94 72L76 70"/>',
  robot: '<path class="d" d="M50 20V8"/><circle class="b" cx="50" cy="8" r="6"/><rect class="b" x="10" y="20" width="80" height="70" rx="16"/><rect class="s" x="20" y="36" width="60" height="42" rx="10"/>',
  star: '<path class="b" d="M50 6Q56 6 60 18L66 33L84 34Q98 36 88 48L75 59L80 77Q83 93 69 86L50 76L31 86Q17 93 20 77L25 59L12 48Q2 36 16 34L34 33L40 18Q44 6 50 6Z"/>',
  ghost: '<path class="b" d="M12 92V46C12 22 28 8 50 8S88 22 88 46V92Q80 80 69 91Q60 80 50 91Q40 80 31 91Q20 80 12 92Z"/>',
  orb: '<circle class="b" cx="50" cy="50" r="42"/>',
};
export const CHARACTERS = Object.keys(BODIES);

const clean = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : DEFAULTS.color);

/** Black or white, whichever is easier to read on a colour. */
export function inkOn(color) {
  const [r, g, b] = clean(color).match(/\w\w/g).map((h) => {
    const v = parseInt(h, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#1d2433' : '#ffffff';
}

/** Puts a buddy inside an element. */
export function drawBuddy(parent, { character, color }) {
  const kind = BODIES[character] ? character : DEFAULTS.character;
  const ink = kind === 'robot' ? '#ffffff' : inkOn(color);
  const face = kind === 'orb' ? '<circle class="pulse" cx="50" cy="50" r="18"/>' : `
    <g class="eyes"><ellipse cx="37" cy="50" rx="5" ry="6.5"/><ellipse cx="63" cy="50" rx="5" ry="6.5"/></g>
    <path class="smile" d="M40 65Q50 74 60 65"/><ellipse class="open" cx="50" cy="67" rx="7" ry="6"/>`;
  parent.innerHTML = `<svg class="buddy" viewBox="-4 -4 108 108" aria-hidden="true">${BODIES[kind]}${face}</svg>`; // fixed shapes only
  parent.style.setProperty('--c', clean(color));
  parent.style.setProperty('--i', ink);
}

export const BUDDY_CSS = `
  .buddy{display:block;width:100%;height:100%;overflow:visible}
  .buddy .b{fill:var(--c);stroke:#fff;stroke-width:3;paint-order:stroke}
  .buddy .d{fill:none;stroke:var(--c);stroke-width:3;stroke-linecap:round}
  .buddy .s{fill:#1d2433}
  .buddy .eyes,.buddy .open,.buddy .pulse{fill:var(--i)}
  .buddy .smile{fill:none;stroke:var(--i);stroke-width:4;stroke-linecap:round}
  .buddy .open{display:none}
  .buddy .eyes{transform-origin:50px 50px}
  [data-state=talking] .buddy .smile{display:none}
  [data-state=talking] .buddy .open{display:block;transform-origin:50px 67px;animation:talk .35s ease-in-out infinite alternate}
  [data-state=thinking] .buddy .eyes{transform:translate(4px,-7px)}
  [data-state=thinking] .buddy .pulse,[data-state=talking] .buddy .pulse{transform-origin:50px 50px;animation:talk .6s ease-in-out infinite alternate}
  [data-state=listening] .buddy .eyes{transform:scale(1.18)}
  @keyframes talk{from{transform:scale(.55)}}
  @media (prefers-reduced-motion:reduce){.buddy *{animation:none!important}}`;

/** Applies the saved theme to one of the extension's own pages, and keeps it current. */
export async function applyLook() {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const paint = async () => {
    const look = { ...DEFAULTS, ...(await chrome.storage.local.get('look')).look };
    const root = document.documentElement;
    root.dataset.theme = look.theme === 'auto' ? (dark.matches ? 'dark' : 'light') : look.theme;
    root.classList.toggle('readable', look.readable === true);
    root.style.setProperty('--accent', clean(look.color));
    root.style.setProperty('--on-accent', inkOn(look.color));
    return look;
  };
  dark.addEventListener('change', paint);
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.look) paint(); });
  return paint();
}
