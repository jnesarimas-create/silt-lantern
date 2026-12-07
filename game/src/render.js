// CLOCKWORK ATTIC — render.js
// One job: everything the eye sees — painted scenes, Nia, hotspot glints,
// the beacon beam, inventory strip, dialogue box, and the win banner.
// Art is LAYERED PAINTERLY procedural canvas: stepped wavy colour strata
// for sky/walls/water (flat areas compress well in PNG), smooth radial
// glows ONLY for round light sources (stepped rings read as banding at
// 256), layered silhouettes for depth, seeded grain baked in.
// Each scene's static background is painted ONCE into a cached bitmap
// keyed by scene + the flags it depends on, then drawn with drawImage;
// only the animated layer (beam flicker, water shimmer, airship, bell
// swing, Nia, glints) is repainted per frame. All randomness is seeded,
// so every frame is deterministic: the same state always paints the
// same pixels.

import { W, H, DW, DH, PAL, TYPE, INVENTORY, GRAIN_SEED, TIMING } from './config.js';
import { world, hotspotsFor, ITEMS, SCENE_NAMES, verbFor } from './world.js';

// Seeded LCG (mulberry32): deterministic speckle, identical every load.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const grainCache = new Map();
function grain(ctx, key, x, y, w, h, n, color, alpha) {
  let pts = grainCache.get(key);
  if (!pts) {
    const r = rng(GRAIN_SEED + key.length * 7919 + key.charCodeAt(0));
    pts = [];
    for (let i = 0; i < n; i++) pts.push([x + r() * w, y + r() * h]);
    grainCache.set(key, pts);
  }
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  for (const [gx, gy] of pts) ctx.fillRect(gx, gy, 1.6, 1.6);
  ctx.globalAlpha = 1;
}

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixHex(a, b, t) {
  const [ar, ag, ab] = hexRgb(a);
  const [br, bg, bb] = hexRgb(b);
  const m = (x, y) => Math.max(0, Math.min(255, Math.round(x + (y - x) * t)));
  const h = (v) => v.toString(16).padStart(2, '0');
  return `#${h(m(ar, br))}${h(m(ag, bg))}${h(m(ab, bb))}`;
}
// Sample a 3-stop colour ramp at k in 0..1; returns [r, g, b].
function rampColor(stops, k) {
  const kk = Math.max(0, Math.min(1, k));
  for (let i = 0; i < stops.length - 1; i++) {
    const [p0, c0] = stops[i];
    const [p1, c1] = stops[i + 1];
    if (kk <= p1) {
      const t = (kk - p0) / (p1 - p0);
      const [ar, ag, ab] = hexRgb(c0);
      const [br, bg, bb] = hexRgb(c1);
      const m = (x, y) => Math.max(0, Math.min(255, Math.round(x + (y - x) * t)));
      return [m(ar, br), m(ag, bg), m(ab, bb)];
    }
  }
  return hexRgb(stops[stops.length - 1][1]);
}

// Stepped painterly strata: a smooth gradient is replaced by 7 UNEVEN
// bands with wavy hand-painted boundaries and a seeded +/-3 colour jitter
// per band. Flat colour areas compress far better in PNG, and the uneven
// heights + wavy edges keep it reading as illustration, not banding —
// probe at true 256 before trusting it. Used for sky, walls and water.
function paintBands(ctx, y0, y1, stops, seedOff, bands) {
  const Hh = y1 - y0;
  const r = rng(GRAIN_SEED + seedOff);
  const weights = [];
  let wsum = 0;
  for (let i = 0; i < bands; i++) {
    const w = 0.7 + r() * 0.7;
    weights.push(w);
    wsum += w;
  }
  const bounds = [y0];
  for (let i = 0; i < bands; i++) bounds.push(bounds[i] + (Hh * weights[i]) / wsum);
  const phases = [[0, 0]];
  for (let i = 1; i <= bands; i++) phases.push([r() * 6.28, r() * 6.28]);
  const wave = (bi, x) => {
    if (bi === 0) return 0;
    const [p1, p2] = phases[bi];
    return 3 * Math.sin(x / 190 + p1) + 2 * Math.sin(x / 73 + p2);
  };
  for (let i = 0; i < bands; i++) {
    const kc = ((bounds[i] + bounds[i + 1]) / 2 - y0) / Hh;
    let [cr, cg, cb] = rampColor(stops, kc);
    cr = Math.max(0, Math.min(255, cr + Math.round(r() * 6 - 3)));
    cg = Math.max(0, Math.min(255, cg + Math.round(r() * 6 - 3)));
    cb = Math.max(0, Math.min(255, cb + Math.round(r() * 6 - 3)));
    ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
    ctx.beginPath();
    ctx.moveTo(0, bounds[i] + wave(i, 0));
    for (let x = 0; x <= W; x += 40) ctx.lineTo(x, bounds[i] + wave(i, x));
    for (let x = W; x >= 0; x -= 40) ctx.lineTo(x, bounds[i + 1] + wave(i + 1, x));
    ctx.closePath();
    ctx.fill();
  }
}

// Stepped painterly sky. When the beacon is lit the low sky warms toward
// amber, so the unlit and lit states read as different atmospheres at 256.
// `stars` is false in the bright morning sky — no stars by daylight.
function sky(ctx, horizonY, top, mid, low, stars) {
  const lowC = world.flags.lanternLit ? mixHex(low, PAL.amberDeep, 0.3) : low;
  const stops = [[0, top], [0.62, mid], [1, lowC]];
  paintBands(ctx, 0, horizonY + 40, stops, 77, 7);
  if (!stars) return;
  const rs = rng(GRAIN_SEED + 31);
  ctx.fillStyle = '#e8ecf5';
  for (let i = 0; i < 26; i++) {
    ctx.globalAlpha = 0.25 + rs() * 0.55;
    ctx.fillRect(rs() * W, rs() * 110, 2, 2);
  }
  ctx.globalAlpha = 1;
}

// Smooth radial wash: a true canvas radial gradient — used ONLY for round
// light sources (sun, lamp glows). Stepped rings read as bull's-eye
// banding at 256 (R1 re-audit 5); the wavy strata stay stepped.
function smoothRadial(ctx, x, y, rad, rgb, maxA) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
  g.addColorStop(0, `rgba(${rgb},${maxA})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, Math.PI * 2);
  ctx.fill();
}

function planks(ctx, x, y, w, h, base, dark, lines) {
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2;
  const step = h / lines;
  for (let i = 1; i < lines; i++) {
    ctx.beginPath();
    ctx.moveTo(x, y + i * step);
    ctx.lineTo(x + w, y + i * step);
    ctx.stroke();
  }
  // Wood grain: short horizontal strokes, seeded so they never move.
  const r = rng(GRAIN_SEED + x + y);
  ctx.strokeStyle = dark;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1;
  for (let i = 0; i < 40; i++) {
    const gy = y + r() * h;
    const gx = x + r() * (w - 60);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + 20 + r() * 40, gy);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// A brass gear: toothed rim, hub, spokes, bolt dots. All fixed geometry,
// no randomness — deterministic by construction.
function paintGear(ctx, x, y, r, teeth, color, dark) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  for (let i = 0; i < teeth; i++) {
    ctx.save();
    ctx.rotate((i / teeth) * Math.PI * 2);
    ctx.fillRect(-r * 0.09, -r - r * 0.14, r * 0.18, r * 0.16);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 4;
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i / 6) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r * 0.68);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, r * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Layered rooftop silhouettes: a far pale ridge, then near terracotta
// gables with chimneys and a domed tower. Fixed geometry — the skyline
// never moves.
function paintRoofs(ctx, baseY, far) {
  if (far) {
    ctx.fillStyle = PAL.roofFar;
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    ctx.lineTo(0, 300);
    ctx.quadraticCurveTo(140, 288, 300, 298);
    ctx.quadraticCurveTo(460, 290, 620, 300);
    ctx.quadraticCurveTo(800, 292, 960, 300);
    ctx.lineTo(960, baseY);
    ctx.closePath();
    ctx.fill();
    // Far chimneys + a domed tower on the ridge.
    ctx.fillRect(180, 282, 12, 20);
    ctx.fillRect(540, 284, 12, 18);
    ctx.fillRect(820, 280, 12, 22);
    ctx.beginPath();
    ctx.arc(700, 296, 22, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(694, 296, 12, 6);
    return;
  }
  // Near gables: three terracotta roofs with chimneys.
  const gables = [
    [0, 250, 300, 326],
    [240, 520, 330, 326],
    [500, 760, 318, 326],
    [720, 960, 306, 326],
  ];
  for (const [x0, x1, peakY, by] of gables) {
    ctx.fillStyle = PAL.roof;
    ctx.beginPath();
    ctx.moveTo(x0, by);
    ctx.lineTo((x0 + x1) / 2, peakY);
    ctx.lineTo(x1, by);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PAL.roofDark;
    ctx.beginPath();
    ctx.moveTo(x0, by);
    ctx.lineTo((x0 + x1) / 2, peakY);
    ctx.lineTo((x0 + x1) / 2, by);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = PAL.roofDark;
  for (const [cx, cy, cw, ch] of [[120, 288, 14, 26], [420, 296, 14, 22], [660, 284, 14, 28], [880, 292, 14, 20]]) {
    ctx.fillRect(cx, cy, cw, ch);
  }
  // Warm windows on the near roofs, so the town reads inhabited.
  ctx.fillStyle = '#ffd9a0';
  for (const [wx, wy] of [[90, 312], [160, 312], [340, 314], [560, 312], [780, 310], [880, 312]]) {
    ctx.fillRect(wx, wy, 8, 10);
  }
}

// Nia: vermilion coat with hood, hand lantern glowing. Drawn big (about
// 150px tall) so she reads as the human focal at 256x160. Coat, placket,
// brass buttons, collar, rim light along the coat's left edge and hood so
// she separates from both warm wood and blue sky; the face reads as a
// warm profile patch at thumbnail scale, not a black circle.
function paintNia(ctx, x, footY, s, opts = {}) {
  const glow = opts.glow !== false;
  ctx.save();
  ctx.translate(x, footY);
  ctx.scale(s, s);
  // Ground shadow.
  ctx.fillStyle = 'rgba(8,12,22,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 46, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Coat: flared, vermilion. The flare kicks out only below the waist
  // (local y -30), so the hem reads as a coat skirt at thumbnail scale.
  ctx.fillStyle = PAL.coat;
  ctx.beginPath();
  ctx.moveTo(-38, 0);
  ctx.quadraticCurveTo(-40, -45, -24, -72);
  ctx.quadraticCurveTo(-20, -88, -14, -96);
  ctx.lineTo(14, -96);
  ctx.quadraticCurveTo(20, -88, 24, -72);
  ctx.quadraticCurveTo(40, -45, 38, 0);
  ctx.closePath();
  ctx.fill();
  // Coat shading + belt.
  ctx.fillStyle = PAL.coatDark;
  ctx.fillRect(-37, -34, 74, 7);
  // Belt buckle: small brass square at the centre of the belt.
  ctx.fillStyle = PAL.brass;
  ctx.fillRect(-4, -36, 8, 11);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.moveTo(14, -96);
  ctx.quadraticCurveTo(20, -88, 24, -72);
  ctx.quadraticCurveTo(40, -45, 38, 0);
  ctx.lineTo(12, 0);
  ctx.quadraticCurveTo(16, -70, 8, -96);
  ctx.closePath();
  ctx.fill();
  // Centre placket + three brass buttons down the front.
  ctx.strokeStyle = PAL.coatDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -94);
  ctx.lineTo(0, -6);
  ctx.stroke();
  ctx.fillStyle = PAL.brass;
  for (const by of [-80, -58, -36]) {
    ctx.beginPath();
    ctx.arc(0, by, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Collar: two small dark triangles at the neck.
  ctx.fillStyle = PAL.coatDark;
  ctx.beginPath();
  ctx.moveTo(-12, -96);
  ctx.lineTo(-2, -86);
  ctx.lineTo(-14, -86);
  ctx.closePath();
  ctx.moveTo(12, -96);
  ctx.lineTo(2, -86);
  ctx.lineTo(14, -86);
  ctx.closePath();
  ctx.fill();
  // Hood + face shadow: a touch smaller and higher (centre -112, r 18)
  // so the head reads separate from the shoulders at thumbnail scale.
  ctx.fillStyle = PAL.coatDark;
  ctx.beginPath();
  ctx.arc(0, -112, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#241a10';
  ctx.beginPath();
  ctx.arc(2, -110, 12, 0, Math.PI * 2);
  ctx.fill();
  // Expressive profile: a warm skin crescent on the lantern-facing side
  // of the face opening, a soft rounded nose dome on the hood's right
  // edge (never a pointed triangle — that read beak-like at 256), a pale
  // eye + brow.
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath();
  ctx.arc(6, -108, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(14, -108, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PAL.cream;
  ctx.beginPath();
  ctx.arc(7, -112, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,14,8,0.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(4, -115);
  ctx.quadraticCurveTo(7, -116, 10, -115);
  ctx.stroke();
  // A warm cheek of light from her hand lantern.
  ctx.fillStyle = PAL.amber;
  ctx.beginPath();
  ctx.arc(8, -106, 4, 0, Math.PI * 2);
  ctx.fill();
  // Chin strap: a thin dark line under the face opening.
  ctx.strokeStyle = 'rgba(20,14,8,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-8, -98);
  ctx.quadraticCurveTo(2, -94, 12, -98);
  ctx.stroke();
  // Rim light (drawn AFTER the hood fill): a light stroke along the
  // coat's left edge and the hood's left edge, so Nia reads against
  // dark and warm backgrounds alike.
  ctx.strokeStyle = PAL.coatLight;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-38, -2);
  ctx.quadraticCurveTo(-40, -45, -24, -72);
  ctx.quadraticCurveTo(-20, -88, -14, -96);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -112, 18, Math.PI * 0.75, Math.PI * 1.35);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // Arm + hand lantern.
  ctx.strokeStyle = PAL.coatDark;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(12, -84);
  ctx.lineTo(38, -58);
  ctx.stroke();
  // Cuff: a light band at the wrist.
  ctx.strokeStyle = PAL.coatLight;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(32, -64);
  ctx.lineTo(38, -58);
  ctx.stroke();
  if (glow) {
    const g = ctx.createRadialGradient(44, -52, 2, 44, -52, 30);
    g.addColorStop(0, 'rgba(247,200,115,0.9)');
    g.addColorStop(1, 'rgba(247,200,115,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(44, -52, 30, 0, Math.PI * 2);
    ctx.fill();
  }
  // Lantern: brass frame, brighter glass with a vertical highlight,
  // and a handle arc above it.
  ctx.strokeStyle = PAL.brassDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(40, -66);
  ctx.quadraticCurveTo(44, -74, 48, -66);
  ctx.stroke();
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(38, -66, 12, 16);
  ctx.fillStyle = PAL.amber;
  ctx.fillRect(40, -62, 8, 11);
  ctx.fillStyle = 'rgba(255,244,214,0.9)';
  ctx.fillRect(42, -61, 2, 9);
  ctx.restore();
}

// The tower beacon post: tall brass post with a big glass lamp on top.
// When lit, the lamp burns amber. The glow itself is painted dynamically
// (it flickers); the post and glass are static background.
function paintBeaconPostBg(ctx, x, baseY, lit) {
  ctx.save();
  // Post.
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(x - 7, baseY - 300, 14, 300);
  ctx.fillStyle = PAL.brass;
  ctx.fillRect(x - 11, baseY - 306, 22, 10);
  // Crossbar + lamp housing.
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(x - 7, baseY - 330, 14, 26);
  ctx.fillStyle = lit ? PAL.amber : '#3a3f4a';
  ctx.beginPath();
  ctx.moveTo(x - 16, baseY - 330);
  ctx.lineTo(x + 16, baseY - 330);
  ctx.lineTo(x + 11, baseY - 300);
  ctx.lineTo(x - 11, baseY - 300);
  ctx.closePath();
  ctx.fill();
  if (lit) {
    ctx.fillStyle = 'rgba(255,244,214,0.9)';
    ctx.fillRect(x - 6, baseY - 326, 3, 20);
  }
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(x - 18, baseY - 334, 36, 6);
  ctx.restore();
}

// The beacon beam: a warm shaft across the sky, the game's separator.
// Painted BEFORE Nia, so her silhouette occludes it — never a wire
// through her. No hard core line (that read as a taut wire in R1).
function paintBeam(ctx, fromX, fromY, toX, toY, spread, t) {
  const flick = 0.9 + 0.1 * Math.sin(t / TIMING.beamFlickerMs + 1.3);
  const g = ctx.createLinearGradient(fromX, fromY, toX, toY);
  g.addColorStop(0, `rgba(247,200,115,${0.55 * flick})`);
  g.addColorStop(1, 'rgba(247,200,115,0.02)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(fromX, fromY - 8);
  ctx.lineTo(toX, toY - spread);
  ctx.lineTo(toX, toY + spread);
  ctx.lineTo(fromX, fromY + 8);
  ctx.closePath();
  ctx.fill();
}

// Warm wash where the beam falls on the rooftops: a soft amber polygon
// that TAPERS to a point at the beacon end, so it feathers out instead
// of ending on a crisp vertical edge (R1 re-audit 5).
function paintBeamWash(ctx, fromX, fromY, toX, toY) {
  const g = ctx.createLinearGradient(fromX, fromY, toX, toY);
  g.addColorStop(0, 'rgba(247,200,115,0.16)');
  g.addColorStop(1, 'rgba(247,200,115,0.04)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(fromX, fromY - 6);
  ctx.lineTo(toX, toY - 26);
  ctx.lineTo(toX, toY + 26);
  ctx.closePath();
  ctx.fill();
}

// The mail airship: a striped balloon with a gondola, floating over the
// rooftops. When lit, its windows burn amber. Painted BEFORE Nia.
function paintAirship(ctx, x, y, lit, t) {
  ctx.save();
  // Soft shadow on the rooftops below.
  ctx.fillStyle = 'rgba(8,12,22,0.18)';
  ctx.beginPath();
  ctx.ellipse(x + 110, y + 78, 76, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Ropes from balloon to gondola.
  ctx.strokeStyle = PAL.woodDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 50, y - 14);
  ctx.lineTo(x + 66, y + 12);
  ctx.moveTo(x + 170, y - 14);
  ctx.lineTo(x + 154, y + 12);
  ctx.stroke();
  // Gondola: dark wood box, brass trim, amber windows.
  ctx.fillStyle = '#241a10';
  ctx.fillRect(x + 60, y + 12, 100, 30);
  ctx.fillStyle = PAL.brass;
  ctx.fillRect(x + 60, y + 12, 100, 3);
  ctx.fillStyle = lit ? '#f7c873' : '#8a7a5a';
  ctx.fillRect(x + 72, y + 20, 12, 12);
  ctx.fillRect(x + 104, y + 20, 12, 12);
  ctx.fillRect(x + 136, y + 20, 12, 12);
  // Balloon: striped red/cream ellipse, clipped so the stripes stay
  // inside. Kept compact (rx 90) so it reads as a ship, not a beach
  // ball, and never swallows the sun or Nia's head.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x + 110, y - 34, 90, 44, 0, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? PAL.flower : PAL.cream;
    ctx.fillRect(x + 20 + i * 22.5, y - 80, 22.5, 92);
  }
  // Shading: darker on the lower half, bright cap on top.
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(x + 20, y - 34, 180, 46);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.ellipse(x + 110, y - 66, 64, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = PAL.brassDark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(x + 110, y - 34, 90, 44, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Tail fin + tiny brass nose cap.
  ctx.fillStyle = PAL.flower;
  ctx.beginPath();
  ctx.moveTo(x + 190, y - 56);
  ctx.lineTo(x + 210, y - 38);
  ctx.lineTo(x + 190, y - 14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PAL.brass;
  ctx.beginPath();
  ctx.arc(x + 200, y - 34, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Canal water: stepped painterly bands, teal -> deep teal (static part).
function waterBands(ctx, y, h) {
  paintBands(ctx, y, y + h, [[0, PAL.water], [1, PAL.deepWater]], 91, 6);
}

// Shimmer lines on the canal, drifting slowly with time (dynamic part).
// Clipped to OPEN WATER only: the shimmer is a dynamic layer painted
// over the static background, so without the clip it drew across the
// foreground left wall, rain barrel, sluice gate, quay pier, beacon
// post and stairs. The even-odd clip cuts those rects out of the
// canal region, so the ripples render strictly behind them.
function waterShimmer(ctx, y, h, t) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y, W, h);
  ctx.rect(0, 296, 80, 204); // left wooden wall
  ctx.rect(90, 425, 140, 105); // rain barrel
  ctx.rect(372, 290, 216, 200); // sluice gate
  ctx.rect(596, 320, 128, 150); // quay pier under the geraniums
  ctx.rect(752, 190, 36, 330); // beacon post
  ctx.rect(808, 425, 152, 65); // belfry stairs
  ctx.clip('evenodd');
  ctx.strokeStyle = PAL.waterLight;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const yy = y + 14 + i * 18;
    const off = ((t / 90 + i * 67) % 120) - 60;
    ctx.beginPath();
    ctx.moveTo(40 + off, yy);
    ctx.lineTo(220 + off, yy);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(560 - off, yy + 9);
    ctx.lineTo(760 - off, yy + 9);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// ---- Scene backgrounds (static, cached per flag signature) ----

function paintAtticBg(ctx) {
  // Warm plaster wall in stepped strata, honey floor. The floor starts
  // at y 464, 6px above the wall's wavy bottom edge (which rises to
  // y 465): the strata's last band never leaves a gap showing the
  // canvas background as a dark-navy sliver along the floor edge.
  paintBands(ctx, 0, 470, [[0, '#f2e2bd'], [0.55, PAL.plaster], [1, PAL.plasterDark]], 55, 6);
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(0, 464, W, 136);
  planks(ctx, 0, 464, W, 136, '#3e2b1a', '#241708', 4);
  // Ceiling beam, corner posts, one drop post landing on the door frame.
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(0, 76, W, 14);
  ctx.fillStyle = PAL.wood;
  ctx.fillRect(0, 76, W, 3);
  ctx.fillStyle = PAL.woodDark;
  for (const sx of [240, 480, 720]) ctx.fillRect(sx, 76, 3, 14);
  ctx.fillStyle = PAL.wood;
  ctx.fillRect(0, 0, 14, 470);
  ctx.fillRect(946, 0, 14, 470);
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(11, 0, 3, 470);
  ctx.fillRect(946, 0, 3, 470);
  ctx.fillStyle = PAL.wood;
  ctx.fillRect(660, 90, 14, 42); // the one drop post: lands on the door frame top (132)
  // Warm wash from the window + cool shade on the left wall: the
  // warm-vs-cool light pools of the attic. Both smooth and low-alpha,
  // so they never dither the flat plaster into PNG noise.
  smoothRadial(ctx, 700, 320, 220, '247,200,115', 0.10);
  smoothRadial(ctx, 120, 300, 240, '90,130,180', 0.07);
  // Arched window: blue morning sky, sun, rooftops. The arch frame's
  // top (y 88) clears the title plaque's gold border (bottom 69) by
  // 19px; the sun sits fully inside the pane — no gold disc clipped
  // at any frame edge.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(830, 252);
  ctx.lineTo(830, 142);
  ctx.arc(880, 142, 50, Math.PI, 0);
  ctx.lineTo(930, 252);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = PAL.skyMid;
  ctx.fillRect(830, 92, 100, 160);
  ctx.fillStyle = PAL.skyLow;
  ctx.fillRect(830, 222, 100, 30);
  smoothRadial(ctx, 905, 150, 30, '255,233,176', 0.6);
  ctx.fillStyle = PAL.sunCore;
  ctx.beginPath();
  ctx.arc(905, 150, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PAL.roof;
  ctx.beginPath();
  ctx.moveTo(830, 252);
  ctx.lineTo(868, 224);
  ctx.lineTo(906, 252);
  ctx.closePath();
  ctx.moveTo(896, 252);
  ctx.lineTo(930, 228);
  ctx.lineTo(930, 252);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = PAL.woodDark;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(830, 252);
  ctx.lineTo(830, 142);
  ctx.arc(880, 142, 50, Math.PI, 0);
  ctx.lineTo(930, 252);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(880, 94);
  ctx.lineTo(880, 252);
  ctx.moveTo(830, 187);
  ctx.lineTo(930, 187);
  ctx.stroke();
  // Wall gears: the clockmaker's trade, between Nia and the door.
  // A meshing gear train on a small wooden wall bracket: the big gear
  // drives the middle gear (centres 44px apart = r26+r18), which drives
  // the small gear (30px apart = r18+r12), so the teeth interleave
  // instead of floating disconnected. Clear of the door (648+) and of
  // the lamp glow (480,110 r46). The bracket is a slim vertical wood
  // rail behind the axles with brass screws, plus a foot under the
  // lowest gear — drawn before the gears, so the train mounts on it.
  ctx.fillStyle = PAL.wood;
  ctx.fillRect(580, 198, 8, 82);
  ctx.fillStyle = PAL.wood;
  ctx.fillRect(556, 278, 32, 7);
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(582, 202, 4, 4);
  ctx.fillRect(582, 272, 4, 4);
  paintGear(ctx, 560, 210, 26, 10, PAL.brass, PAL.brassDark);
  paintGear(ctx, 585, 246, 18, 8, PAL.brass, PAL.brassDark);
  paintGear(ctx, 564, 267, 12, 8, PAL.brassDark, PAL.woodDark);
  // Workbench shelf (left) with flask + wick while unclaimed.
  ctx.fillStyle = PAL.wood;
  ctx.fillRect(86, 250, 190, 14);
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(96, 264, 10, 40);
  ctx.fillRect(256, 264, 10, 40);
  if (!world.flags.hasFlask) {
    ctx.fillStyle = '#7fae8e';
    ctx.beginPath();
    ctx.moveTo(130, 250);
    ctx.lineTo(130, 210);
    ctx.quadraticCurveTo(130, 196, 144, 196);
    ctx.quadraticCurveTo(158, 196, 158, 210);
    ctx.lineTo(158, 250);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#4a7a5c';
    ctx.fillRect(138, 188, 12, 10);
  }
  if (!world.flags.hasWick) {
    ctx.strokeStyle = PAL.cream;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(216, 232, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(216, 232, 8, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Tool crate (center-left), key glinting underneath while unclaimed.
  ctx.fillStyle = PAL.woodLight;
  ctx.fillRect(318, 396, 168, 104);
  ctx.strokeStyle = PAL.woodDark;
  ctx.lineWidth = 3;
  ctx.strokeRect(318, 396, 168, 104);
  ctx.beginPath();
  ctx.moveTo(318, 448);
  ctx.lineTo(486, 448);
  ctx.moveTo(402, 396);
  ctx.lineTo(402, 500);
  ctx.stroke();
  ctx.strokeStyle = PAL.woodDark;
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 1;
  for (const [gx, gy, gl] of [[330, 412, 34], [420, 424, 44], [340, 470, 40], [428, 482, 36]]) {
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + gl, gy);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (!world.flags.hasKey) {
    paintGlint(ctx, 470, 478, 1200);
    ctx.fillStyle = PAL.brass;
    ctx.beginPath();
    ctx.arc(470, 478, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Attic door (right-center): shut planks, or open morning beyond.
  if (world.flags.doorOpen) {
    ctx.fillStyle = PAL.skyMid;
    ctx.fillRect(648, 132, 158, 338);
    ctx.fillStyle = PAL.skyLow;
    ctx.fillRect(648, 400, 158, 70);
    ctx.fillStyle = PAL.roof;
    ctx.beginPath();
    ctx.moveTo(648, 470);
    ctx.lineTo(720, 400);
    ctx.lineTo(806, 470);
    ctx.closePath();
    ctx.fill();
  } else {
    planks(ctx, 648, 132, 158, 338, PAL.wood, PAL.woodDark, 5);
    ctx.fillStyle = PAL.brassDark;
    ctx.beginPath();
    ctx.arc(786, 300, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = PAL.woodDark;
  ctx.lineWidth = 8;
  ctx.strokeRect(648, 132, 158, 338);
  // Hanging oil lamp, center-top, burning low. The cord runs clean
  // from the ceiling down through the beam to the lamp top — never a
  // floating lamp with the cord stopping short above the beam.
  ctx.strokeStyle = PAL.brassDark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(480, 0);
  ctx.lineTo(480, 96);
  ctx.stroke();
  smoothRadial(ctx, 480, 110, 46, '247,200,115', 0.75);
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(468, 96, 24, 30);
  ctx.fillStyle = PAL.amber;
  ctx.fillRect(472, 102, 16, 18);
  // Workbench under Miso, right of the crate.
  ctx.fillStyle = PAL.wood;
  ctx.fillRect(499, 478, 104, 16);
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(510, 494, 8, 22);
  ctx.fillRect(583, 494, 8, 22);
  // Miso the cat: dark slate body, tail curled, ears up, amber eyes.
  ctx.fillStyle = '#2c3442';
  ctx.beginPath();
  ctx.ellipse(551, 448, 34, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(551, 414, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(538, 402);
  ctx.lineTo(534, 384);
  ctx.lineTo(546, 396);
  ctx.closePath();
  ctx.moveTo(564, 402);
  ctx.lineTo(568, 384);
  ctx.lineTo(556, 396);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2c3442';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(582, 462);
  ctx.quadraticCurveTo(612, 452, 606, 428);
  ctx.stroke();
  ctx.fillStyle = PAL.amber;
  ctx.beginPath();
  ctx.arc(545, 412, 2.6, 0, Math.PI * 2);
  ctx.arc(557, 412, 2.6, 0, Math.PI * 2);
  ctx.fill();
  grain(ctx, 'attic', 0, 0, W, H, 260, '#000000', 0.05);
  // Cover title lockup (screenshot poses only): a brass-rimmed plaque
  // that reads at 256x160, so the cover names the game. It sits clear
  // of the hanging lamp cord (x 480, +14px) and the window's top frame
  // (y 88, +19px over the plaque's gold border): plaque bottom 68, left edge 494. Its right edge
  // (934) stops 26px short of the frame — no clipped gold pill.
  if (world.showTitle) {
    ctx.fillStyle = 'rgba(10,16,28,0.78)';
    ctx.fillRect(494, 12, 440, 56);
    ctx.strokeStyle = PAL.brass;
    ctx.lineWidth = 2;
    ctx.strokeRect(494, 12, 440, 56);
    ctx.fillStyle = PAL.amber;
    ctx.font = `700 ${TYPE.titleLockup}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('CLOCKWORK ATTIC', 714, 57);
  }
}

function paintBalconyBg(ctx) {
  sky(ctx, 330, PAL.skyTop, PAL.skyMid, PAL.skyLow, false);
  // Morning sun, fully inside the frame and clear of the airship's
  // balloon (top y 252): disc + smooth halo, no stepped rings (the R1
  // stepped sun read as banding at 256).
  smoothRadial(ctx, 110, 170, 140, '255,214,140', 0.8);
  ctx.fillStyle = PAL.sunCore;
  ctx.beginPath();
  ctx.arc(110, 170, 20, 0, Math.PI * 2);
  ctx.fill();
  // Layered rooftops: pale far ridge, then terracotta near gables.
  paintRoofs(ctx, 330, true);
  paintRoofs(ctx, 330, false);
  // The canal: teal bands from 330 down.
  waterBands(ctx, 330, 140);
  // Terrace floor: stone tiles, bottom strip.
  ctx.fillStyle = '#c9b18a';
  ctx.fillRect(0, 470, W, 130);
  ctx.strokeStyle = '#a8906a';
  ctx.lineWidth = 2;
  for (let i = 0; i < 13; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 80, 470);
    ctx.lineTo(i * 80, 600);
    ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 470 + i * 30);
    ctx.lineTo(W, 470 + i * 30);
    ctx.stroke();
  }
  // The attic's corner at the far left edge: a wooden wall + door back inside.
  planks(ctx, 0, 296, 80, 204, PAL.wood, PAL.woodDark, 4);
  ctx.fillStyle = '#e8a56b';
  ctx.fillRect(18, 330, 44, 56);
  ctx.strokeStyle = PAL.woodDark;
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 330, 44, 56);
  ctx.beginPath();
  ctx.moveTo(40, 330);
  ctx.lineTo(40, 386);
  ctx.stroke();
  // Rain barrel (left): a tall staved barrel — hoops, rim, dark water
  // in the top, standing proud of the terrace.
  ctx.fillStyle = PAL.wood;
  ctx.beginPath();
  ctx.ellipse(159, 448, 62, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(97, 448, 124, 76);
  ctx.strokeStyle = PAL.woodDark;
  ctx.lineWidth = 2;
  for (const sx of [121, 144, 167, 190]) {
    ctx.beginPath();
    ctx.moveTo(sx, 452);
    ctx.lineTo(sx, 520);
    ctx.stroke();
  }
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(97, 466, 124, 6);
  ctx.fillRect(97, 498, 124, 6);
  ctx.fillStyle = '#1d3a58';
  ctx.beginPath();
  ctx.ellipse(159, 448, 52, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(242,232,213,0.35)';
  ctx.fillRect(104, 452, 8, 68);
  if (!world.flags.hasCrank) {
    ctx.strokeStyle = PAL.brass;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(150, 448);
    ctx.lineTo(196, 404);
    ctx.stroke();
    ctx.fillStyle = PAL.brassDark;
    ctx.beginPath();
    ctx.arc(196, 404, 9, 0, Math.PI * 2);
    ctx.fill();
    paintGlint(ctx, 196, 404, 1200);
  }
  // Sluice gate: a clockwork water gate in the canal, center. The crank
  // socket is the brass hub on its panel.
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(372, 296, 216, 24);
  if (world.flags.gateOpen) {
    // Gate raised: posts rise out of the water, top beam across, the
    // panel lifted clear — the gap shows the canal itself, and water
    // runs through it. No flat cutout.
    ctx.fillStyle = PAL.wood;
    ctx.fillRect(380, 190, 20, 250);
    ctx.fillRect(560, 190, 20, 250);
    ctx.fillStyle = PAL.woodLight;
    ctx.fillRect(372, 190, 216, 18);
    ctx.fillStyle = PAL.wood;
    ctx.fillRect(404, 208, 152, 56);
    ctx.strokeStyle = PAL.woodDark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(404, 236);
    ctx.lineTo(556, 236);
    ctx.stroke();
    ctx.strokeStyle = PAL.waterLight;
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const yy = 348 + i * 22;
      ctx.beginPath();
      ctx.moveTo(408, yy);
      ctx.lineTo(552, yy);
      ctx.stroke();
    }
  } else {
    planks(ctx, 380, 296, 200, 190, PAL.wood, PAL.woodDark, 4);
    ctx.fillStyle = PAL.brassDark;
    ctx.beginPath();
    ctx.arc(480, 390, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.woodDark;
    ctx.beginPath();
    ctx.arc(480, 390, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // A brass gear wheel rides the gate's top beam, mounted proud of the
  // panel (drawn after it, so the panel never buries it).
  paintGear(ctx, 480, 296, 24, 10, PAL.brass, PAL.brassDark);
  // Tower beacon post (right).
  paintBeaconPostBg(ctx, 770, 520, world.flags.lanternLit);
  // Geranium pots on the quay wall, between the sluice and the beacon:
  // terracotta pots with green leaves and red flowers, rooted on stone.
  // The slab is the pier's cap: a stone pier rises from the canal to
  // the terrace beneath it, so the slab never floats over open water.
  ctx.fillStyle = '#8a8a7a';
  ctx.fillRect(600, 322, 120, 14);
  ctx.fillStyle = '#7d7d6e';
  ctx.fillRect(600, 336, 120, 134);
  ctx.fillStyle = '#6a6a5c';
  ctx.fillRect(600, 336, 120, 5);
  ctx.strokeStyle = '#5c5c4e';
  ctx.lineWidth = 2;
  ctx.strokeRect(600, 336, 120, 134);
  // Weathered stone-block masonry: warm-tinted blocks + staggered
  // joints, so the pier reads as canal architecture, not a flat slab.
  ctx.fillStyle = '#8a8478';
  ctx.fillRect(602, 338, 38, 30);
  ctx.fillRect(662, 406, 38, 30);
  ctx.fillStyle = '#7a7668';
  ctx.fillRect(642, 372, 36, 30);
  ctx.strokeStyle = '#5c5c4e';
  ctx.lineWidth = 2;
  for (const jy of [370, 404, 438]) {
    ctx.beginPath();
    ctx.moveTo(600, jy);
    ctx.lineTo(720, jy);
    ctx.stroke();
  }
  for (const [jx, y0, y1] of [[640, 336, 370], [680, 336, 370], [620, 370, 404], [660, 370, 404], [700, 370, 404], [640, 404, 438], [680, 404, 438], [620, 438, 470], [660, 438, 470], [700, 438, 470]]) {
    ctx.beginPath();
    ctx.moveTo(jx, y0);
    ctx.lineTo(jx, y1);
    ctx.stroke();
  }
  // Small canal arch at the waterline: a dark culvert mouth with a
  // waterline shadow, centred on the pier's base.
  ctx.fillStyle = PAL.deepWater;
  ctx.beginPath();
  ctx.moveTo(636, 470);
  ctx.lineTo(636, 452);
  ctx.arc(660, 452, 24, Math.PI, 0);
  ctx.lineTo(684, 470);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = PAL.waterLight;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(644, 462);
  ctx.lineTo(676, 462);
  ctx.stroke();
  ctx.strokeStyle = '#3a3a2e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(660, 452, 24, Math.PI, 0);
  ctx.stroke();
  // Brass mooring ring on the pier's face, clear of the geranium pots.
  ctx.strokeStyle = PAL.brass;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(706, 392, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PAL.brassDark;
  ctx.beginPath();
  ctx.arc(706, 392, 2, 0, Math.PI * 2);
  ctx.fill();
  for (const [px, ph] of [[622, 26], [640, 34], [658, 22]]) {
    ctx.strokeStyle = PAL.leafDark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 322);
    ctx.lineTo(px + 2, 322 - ph);
    ctx.stroke();
    ctx.fillStyle = PAL.flower;
    ctx.beginPath();
    ctx.arc(px + 2, 322 - ph - 3, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.roof;
    ctx.fillRect(px - 6, 318, 16, 8);
  }
  // Stone stairs (far right, exit up to the belfry), visible above the
  // dialogue box.
  ctx.fillStyle = '#b8a888';
  ctx.fillRect(812, 470, 148, 18);
  ctx.fillRect(830, 450, 130, 20);
  ctx.fillRect(848, 430, 112, 20);
  ctx.strokeStyle = PAL.woodDark;
  ctx.lineWidth = 2;
  ctx.strokeRect(812, 470, 148, 18);
  ctx.strokeRect(830, 450, 130, 20);
  ctx.strokeRect(848, 430, 112, 20);
  grain(ctx, 'balcony', 0, 330, W, 270, 200, '#ffffff', 0.04);
}

function paintBelfryBg(ctx) {
  sky(ctx, 300, PAL.skyTop, PAL.skyMid, PAL.skyLow, false);
  // Rooftop panorama, closer and bigger than the balcony's: the town
  // below the tower, with a weather vane on the nearest roof.
  paintRoofs(ctx, 300, true);
  paintRoofs(ctx, 300, false);
  // Weather vane on the nearest roof's peak: the pole stands ON the
  // gable (base y 318), 48px clear of the win plaque (bottom 236) —
  // the old vane floated with its top touching the plaque's
  // bottom-right gold border.
  ctx.strokeStyle = PAL.brassDark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(630, 318);
  ctx.lineTo(630, 288);
  ctx.stroke();
  ctx.fillStyle = PAL.brass;
  ctx.fillRect(614, 290, 32, 4);
  ctx.beginPath();
  ctx.moveTo(646, 292);
  ctx.lineTo(638, 286);
  ctx.lineTo(638, 298);
  ctx.closePath();
  ctx.fill();
  // Belfry floor: stone, with a balustrade along its front edge.
  ctx.fillStyle = '#c9b18a';
  ctx.fillRect(0, 470, W, 130);
  ctx.fillStyle = '#a8906a';
  ctx.fillRect(0, 470, W, 10);
  ctx.fillStyle = '#b8a888';
  for (let i = 0; i < 12; i++) ctx.fillRect(20 + i * 80, 478, 10, 12);
  // Two pigeons on the balustrade.
  ctx.fillStyle = '#3a3f4a';
  for (const [px, py] of [[200, 470], [232, 472]]) {
    ctx.beginPath();
    ctx.ellipse(px, py, 8, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px + 6, py - 5, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // A small signpost at the left: the way back down. Cream type on dark
  // wood, so it reads instead of vanishing into the stone. The box is
  // 160px wide for the 125px "← BALCONY" line (17px padding each side),
  // centred on its pole — the text never overflows the frame.
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(91, 420, 10, 80);
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(16, 408, 160, 30);
  ctx.strokeStyle = PAL.brass;
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 408, 160, 30);
  ctx.fillStyle = PAL.cream;
  ctx.font = '700 20px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('← BALCONY', 96, 430);
  // Bell frame (right): stone posts + crossbeam. The bell itself swings
  // dynamically in draw().
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(748, 140, 14, 330);
  ctx.fillStyle = PAL.wood;
  ctx.fillRect(700, 140, 110, 12);
  grain(ctx, 'belfry', 0, 300, W, 300, 160, '#ffffff', 0.04);
}

// ---- Macro mechanism close-up (shot 3 pose only) ----
// The clockwork fills the frame: interlocking brass gears, the glowing
// beacon lamp at the main hub, and the trade's tools laid out on a bench
// ledge below — oil flask, wick coil, crank. Interaction is obvious at
// 256px: the lamp is the lit centre, the tools are the puzzle's parts.
function paintMacro(ctx, t) {
  paintBands(ctx, 0, 600, [[0, '#2a1c10'], [0.55, '#3a2812'], [1, '#54371a']], 201, 6);
  // Warm-vs-cool comes from the strata themselves (dark top, warm base);
  // NO large smooth radial washes here — a r300 gradient over the whole
  // frame dithers into PNG noise and pushed this shot to 373 KiB (over
  // the 256 KiB cap). Only the lamp's own glow is a smooth radial.
  // Gears, big to small, interlocking across the frame. The upper-left
  // medium gear sits at (305,195) r42: its topmost tooth (y 147) clears
  // the inventory strip (bottom 110) by 37px — no gear, tooth or rim
  // touches or hides behind the strip. (The old (300,140) gear's rim
  // was sliced by the strip's bottom edge and two teeth poked up beside
  // the CRANK box; a pixel scan found 1,827 brass pixels in the strip's
  // 18px halo.) Clipped strictly ABOVE the bench ledge (y 468) and clear
  // of the inventory strip: the big bottom gears' teeth used to poke
  // below the ledge and bleed through the semi-transparent dialogue bar.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, 468);
  ctx.rect(12, 4, 310, 110);
  ctx.clip('evenodd');
  paintGear(ctx, 480, 270, 140, 16, PAL.brass, PAL.brassDark);
  paintGear(ctx, 700, 430, 105, 12, PAL.brass, PAL.brassDark);
  paintGear(ctx, 245, 430, 88, 12, PAL.brassDark, PAL.woodDark);
  paintGear(ctx, 640, 130, 58, 10, PAL.brass, PAL.brassDark);
  paintGear(ctx, 305, 195, 42, 8, PAL.brassDark, PAL.woodDark);
  paintGear(ctx, 150, 225, 40, 8, PAL.brassDark, PAL.woodDark);
  ctx.restore();
  // The beacon lamp at the main hub: a framed brass glass lantern, the
  // lit centre — arched brass frame, glowing amber glass with a bright
  // core, mullions, cap and base. Deep amber glass (not pale) so the
  // lamp reads lit, not washed out; never a flat trapezoid on a gear.
  const flick = 0.86 + 0.14 * Math.sin(t / TIMING.beamFlickerMs);
  smoothRadial(ctx, 480, 270, 150, '247,200,115', 0.8 * flick);
  // Brass frame: arched top, straight sides, flat base.
  ctx.fillStyle = PAL.brassDark;
  ctx.beginPath();
  ctx.moveTo(448, 316);
  ctx.lineTo(448, 244);
  ctx.quadraticCurveTo(448, 216, 480, 216);
  ctx.quadraticCurveTo(512, 216, 512, 244);
  ctx.lineTo(512, 316);
  ctx.closePath();
  ctx.fill();
  // Inner glass: bright core fading to deep amber at the frame.
  const glass = ctx.createRadialGradient(480, 268, 4, 480, 268, 52);
  glass.addColorStop(0, 'rgba(255,244,214,0.95)');
  glass.addColorStop(0.55, PAL.amber);
  glass.addColorStop(1, PAL.amberDeep);
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(456, 310);
  ctx.lineTo(456, 246);
  ctx.quadraticCurveTo(456, 224, 480, 224);
  ctx.quadraticCurveTo(504, 224, 504, 246);
  ctx.lineTo(504, 310);
  ctx.closePath();
  ctx.fill();
  // Mullions: vertical centre bar + horizontal bar across the glass.
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(477, 224, 6, 86);
  ctx.fillRect(456, 264, 48, 5);
  // Cap + finial above the arch, base below the glass.
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(442, 208, 76, 9);
  ctx.beginPath();
  ctx.arc(480, 204, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(442, 310, 76, 9);
  // Bench ledge along the bottom, tools laid out above the dialogue box.
  ctx.fillStyle = PAL.wood;
  ctx.fillRect(0, 468, W, 18);
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(0, 468, W, 3);
  // Oil flask (left), wick coil (centre-left), crank (centre). The crank
  // sits in the clear ledge gap between the left gear and the main gear
  // (hub 169px from the main hub, clear of its teeth) — never on
  // brass-on-brass, where it vanished.
  ctx.fillStyle = '#7fae8e';
  ctx.beginPath();
  ctx.moveTo(180, 468);
  ctx.lineTo(180, 428);
  ctx.quadraticCurveTo(180, 414, 194, 414);
  ctx.quadraticCurveTo(208, 414, 208, 428);
  ctx.lineTo(208, 468);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#4a7a5c';
  ctx.fillRect(188, 406, 12, 10);
  ctx.strokeStyle = PAL.cream;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(300, 446, 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(300, 446, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = PAL.brass;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(375, 464);
  ctx.lineTo(425, 430);
  ctx.stroke();
  ctx.fillStyle = PAL.brassDark;
  ctx.beginPath();
  ctx.arc(425, 430, 11, 0, Math.PI * 2);
  ctx.fill();
  grain(ctx, 'macro', 0, 0, W, 600, 120, '#000000', 0.05);
}

// A warm glint star + soft halo marking a hotspot that can be used
// right now. Subtle and diegetic: no wireframe rings, no markers on
// solved props, nothing that can clip the dialogue bar or a banner.
// The star sits at the hotspot's glint anchor (its key, socket, lamp,
// crank, bell, or the cat's head), clamped above the dialogue box.
function paintHotspotGlint(ctx, h, t) {
  const [gx, gy] = h.glint || [h.rect[0] + h.rect[2] - 14, h.rect[1] + 14];
  const cy = Math.min(gy, H - 122);
  const pulse = 0.6 + 0.3 * Math.sin(t / TIMING.glintMs + gx);
  const halo = ctx.createRadialGradient(gx, cy, 2, gx, cy, 26);
  halo.addColorStop(0, `rgba(247,200,115,${0.5 * pulse})`);
  halo.addColorStop(1, 'rgba(247,200,115,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(gx, cy, 26, 0, Math.PI * 2);
  ctx.fill();
  paintGlint(ctx, gx, cy, t);
}

function paintGlint(ctx, x, y, t) {
  const s = 7 + 3 * Math.sin(t / TIMING.glintMs);
  ctx.save();
  ctx.translate(x, y);
  // Warm dark-amber outer halo behind the pale star, so it pops on the
  // cream plaster instead of washing out (the wick star and Miso's star
  // were near-invisible at thumbnail scale).
  const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, s * 2.4);
  halo.addColorStop(0, 'rgba(146,84,20,0.55)');
  halo.addColorStop(1, 'rgba(146,84,20,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, s * 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,240,200,0.95)';
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.28, -s * 0.28);
  ctx.lineTo(s, 0);
  ctx.lineTo(s * 0.28, s * 0.28);
  ctx.lineTo(0, s);
  ctx.lineTo(-s * 0.28, s * 0.28);
  ctx.lineTo(-s, 0);
  ctx.lineTo(-s * 0.28, -s * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function paintInventory(ctx) {
  if (world.inventory.length === 0) return;
  const { slot, gap, x, y, labelH } = INVENTORY;
  ctx.save();
  // Strip backing: tall enough that the labels sit INSIDE it, clear of
  // the gold border they used to clip.
  const w = world.inventory.length * (slot + gap) - gap + 16;
  const h = slot + labelH + 8;
  ctx.fillStyle = 'rgba(10,16,28,0.72)';
  ctx.fillRect(x - 8, y - 8, w, h);
  ctx.strokeStyle = 'rgba(216,178,94,0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 8, y - 8, w, h);
  world.inventory.forEach((id, i) => {
    const item = ITEMS[id];
    const sx = x + i * (slot + gap);
    ctx.fillStyle = 'rgba(242,232,213,0.12)';
    ctx.fillRect(sx, y, slot, slot);
    ctx.strokeStyle = item.color;
    ctx.lineWidth = 2;
    ctx.strokeRect(sx, y, slot, slot);
    // Item glyph, drawn big enough to read at thumbnail scale.
    ctx.fillStyle = item.color;
    if (id === 'key') {
      ctx.beginPath();
      ctx.arc(sx + 24, y + 30, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(sx + 31, y + 27, 20, 7);
      ctx.fillRect(sx + 44, y + 27, 4, 11);
      ctx.fillRect(sx + 50, y + 27, 4, 11);
    } else if (id === 'flask') {
      ctx.beginPath();
      ctx.moveTo(sx + 20, y + 54);
      ctx.lineTo(sx + 20, y + 24);
      ctx.quadraticCurveTo(sx + 20, y + 13, sx + 32, y + 13);
      ctx.quadraticCurveTo(sx + 44, y + 13, sx + 44, y + 24);
      ctx.lineTo(sx + 44, y + 54);
      ctx.closePath();
      ctx.fill();
    } else if (id === 'wick') {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(sx + 32, y + 32, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx + 32, y + 32, 7, 0, Math.PI * 2);
      ctx.stroke();
    } else if (id === 'crank') {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(sx + 18, y + 46);
      ctx.lineTo(sx + 46, y + 18);
      ctx.stroke();
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(sx + 46, y + 18, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    // Label in bold caps, inside the backing, above its bottom border.
    ctx.fillStyle = PAL.cream;
    ctx.font = '700 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(item.name.toUpperCase(), sx + slot / 2, y + slot + 22);
  });
  ctx.restore();
}

function paintDialogue(ctx) {
  const boxY = H - 112;
  ctx.save();
  ctx.fillStyle = 'rgba(10,16,28,0.82)';
  ctx.fillRect(0, boxY, W, 112);
  ctx.strokeStyle = 'rgba(216,178,94,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, boxY);
  ctx.lineTo(W, boxY);
  ctx.stroke();
  ctx.fillStyle = PAL.cream;
  ctx.font = `700 ${TYPE.dialogue}px Georgia, serif`;
  ctx.textAlign = 'left';
  // 40px leading for 36px type: two lines fit with the hint clear below.
  wrapText(ctx, world.dialogue, 28, boxY + 38, W - 56, 40);
  ctx.fillStyle = PAL.creamDim;
  ctx.font = `${TYPE.hint}px Georgia, serif`;
  ctx.textAlign = 'right';
  // In the macro close-up there are no glints on screen, so the footer
  // never says "click what glints" there — it names the state instead.
  const hint = world.flags.won
    ? `${SCENE_NAMES[world.scene]}  ·  click anywhere to play again`
    : world.macroView
      ? `${SCENE_NAMES[world.scene]}  ·  the clockwork is ready  ·  M mutes`
      : `${SCENE_NAMES[world.scene]}  ·  click what glints  ·  M mutes`;
  ctx.fillText(hint, W - 24, boxY + 100);
  ctx.restore();
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineH;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, x, yy);
}

function paintHoverLabel(ctx, hover) {
  if (!hover) return;
  const [x, y, w, hh] = hover.rect;
  ctx.save();
  ctx.font = `700 ${TYPE.label}px Georgia, serif`;
  const text = `${verbFor(hover)} — ${hover.label}`;
  const tw = ctx.measureText(text).width;
  const bx = Math.max(12, Math.min(W - tw - 24, x + w / 2 - tw / 2));
  const by = Math.max(12, y - 34);
  ctx.fillStyle = 'rgba(10,16,28,0.85)';
  ctx.fillRect(bx - 8, by - 20, tw + 16, 30);
  ctx.strokeStyle = PAL.brass;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(bx - 8, by - 20, tw + 16, 30);
  ctx.fillStyle = PAL.amber;
  ctx.textAlign = 'left';
  ctx.fillText(text, bx, by + 2);
  ctx.restore();
}

function paintWinBanner(ctx) {
  if (!world.flags.won) return;
  ctx.save();
  ctx.fillStyle = 'rgba(10,16,28,0.55)';
  ctx.fillRect(0, 0, W, H);
  // Compact win plaque: 560x120 = 11.4% of the frame (<18%). It sits in
  // the SKY (y 116..236), clear of the inventory strip above (bottom 110)
  // and of the airship below (balloon top ~250 at winProgress 0.65,
  // +14px clear of the plaque's bottom gold border), and its right edge
  // (640) clears the bell frame's crossbeam (x 700+, +60px). The fill is
  // 100% OPAQUE navy: the old 0.92 alpha let the balloon's ghost arc
  // bleed through behind CLOCKWORK ATTIC (R2 micro-fix). Line 3 names
  // the game ONLY — the "click anywhere to play again" instruction lives
  // in the dialogue hint alone now (R1 had it in both places: the
  // REPLAY clash).
  ctx.fillStyle = '#0a101c';
  ctx.fillRect(80, 116, 560, 120);
  ctx.strokeStyle = PAL.brass;
  ctx.lineWidth = 3;
  ctx.strokeRect(80, 116, 560, 120);
  ctx.fillStyle = PAL.amber;
  ctx.font = `700 ${TYPE.banner}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText('THE AIRSHIP IS HOME', 360, 168);
  ctx.fillStyle = PAL.cream;
  ctx.font = '24px Georgia, serif';
  ctx.fillText('The beacon burns steady over the rooftops.', 360, 202);
  ctx.font = `${TYPE.dialogueSmall}px Georgia, serif`;
  ctx.fillStyle = PAL.creamDim;
  ctx.fillText('CLOCKWORK ATTIC', 360, 226);
  ctx.restore();
}

// Nia's stand position per scene (feet x, feet y, scale). She is the
// silhouette focal: 1.35 in the attic so she reads at thumbnail scale.
export const NIA_SPOTS = {
  shed: [236, 500, 1.35],
  bank: [345, 500, 1.2],
  channel: [330, 500, 1.2],
};

// ---- Cached backgrounds ----
// One bitmap per (scene, flag-signature): the static layer is painted once
// and reused, so the grain, strata and props never move or re-randomise.
const bgCache = new Map();

function bgSignature(scene) {
  const f = world.flags;
  if (scene === 'shed') return `shed|${f.doorOpen}|${f.hasKey}|${f.hasFlask}|${f.hasWick}|${world.showTitle}`;
  if (scene === 'bank') return `bank|${f.gateOpen}|${f.lanternLit}|${f.hasCrank}`;
  return 'channel';
}

function backgroundFor(scene) {
  const sig = bgSignature(scene);
  let bg = bgCache.get(sig);
  if (bg) return bg;
  bg = document.createElement('canvas');
  bg.width = W;
  bg.height = H;
  const bctx = bg.getContext('2d');
  if (scene === 'shed') paintAtticBg(bctx);
  else if (scene === 'bank') paintBalconyBg(bctx);
  else paintBelfryBg(bctx);
  bgCache.set(sig, bg);
  return bg;
}

// The tower bell, drawn dynamically (it swings once rung).
function paintBell(ctx, t) {
  const swing = world.flags.bellRung ? Math.sin(t / 120) * 0.12 : 0;
  ctx.save();
  ctx.translate(755, 152);
  ctx.rotate(swing);
  ctx.fillStyle = PAL.brass;
  ctx.beginPath();
  ctx.moveTo(-24, 66);
  ctx.quadraticCurveTo(-24, 18, 0, 12);
  ctx.quadraticCurveTo(24, 18, 24, 66);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(-26, 64, 52, 7);
  ctx.restore();
  if (world.flags.bellRung) {
    ctx.strokeStyle = 'rgba(247,200,115,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(755, 190, 44, -0.9, 0.9);
    ctx.arc(755, 190, 58, -0.7, 0.7);
    ctx.stroke();
  }
}

// Dynamic scene layer: everything that moves with time or with the win
// sequence, painted over the cached background and BEFORE Nia, so she
// occludes the beam and the airship instead of being crossed by them.
function paintDynamics(ctx, t) {
  if (world.scene === 'bank') {
    waterShimmer(ctx, 330, 140, t);
    // The airship: waiting at 150, advanced to 180 once lit + gate open.
    // Raised to y 330 so its gondola (bottom 372) clears Nia's coat top
    // (385) and its balloon (top 252) clears the sun — no tangents.
    const shipX = world.flags.gateOpen && world.flags.lanternLit ? 180 : 150;
    paintAirship(ctx, shipX, 330, world.flags.gateOpen && world.flags.lanternLit, t);
    if (world.flags.lanternLit) {
      const flick = 0.86 + 0.14 * Math.sin(t / TIMING.beamFlickerMs);
      smoothRadial(ctx, 770, 202, 90, '247,200,115', 0.85 * flick);
      // The beam runs from the beacon to the airship's balloon, widening
      // toward it — a road of light across the rooftops.
      paintBeam(ctx, 770, 205, shipX + 170, 320, 60, t);
      paintBeamWash(ctx, 770, 250, shipX + 170, 380);
    }
  } else if (world.scene === 'channel') {
    // The airship, sliding in on the sky when the bell rang. Base
    // (180, 333): at winProgress 0.65 the balloon crown (top ~250)
    // clears the win plaque's bottom gold border (236) by ~14px of
    // clean sky, and the balloon's underside over Nia's hood clears
    // her hood top (344) by ~18px — the +4 base (R2 micro-fix) opens
    // the crown gap without reintroducing the hood tangent. The
    // gondola (x 364+) still sits right of Nia's hood (right edge 352).
    const p = world.winProgress === null ? 0 : world.winProgress;
    const fx = 180 + p * 190;
    const fy = 333 - p * 8;
    paintAirship(ctx, fx, fy, world.flags.lanternLit, t);
    if (world.flags.lanternLit) {
      // The beacon's beam reaches across from off-screen left: the
      // belfry is lit, and the airship has a lit road home.
      paintBeam(ctx, -40, 360, 1100, 440, 90, t);
      paintBeamWash(ctx, 60, 400, 1100, 470);
    }
    paintBell(ctx, t);
  }
}

// Main draw. `hover` is the hotspot under the mouse (null in shots).
// `t` is ms; shots pass a frozen t so renders are deterministic.
// The canvas bitmap is 1280x800; the game paints in its 960x600 logical
// space, scaled 4:3 onto the bitmap, so the scene fills a 1280x800
// screenshot frame edge to edge with no letterboxing.
export function draw(ctx, t, hover, fadeAlpha) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, DW, DH);
  ctx.setTransform(4 / 3, 0, 0, 4 / 3, 0, 0);
  if (world.macroView) {
    // Macro close-up pose: the clockwork fills the frame. No Nia, no
    // glints — the mechanism is the whole shot.
    paintMacro(ctx, t);
    paintInventory(ctx);
    paintDialogue(ctx);
    paintHoverLabel(ctx, hover);
    return;
  }
  ctx.drawImage(backgroundFor(world.scene), 0, 0);
  paintDynamics(ctx, t);

  // Nia, walking if a walk is in progress.
  const [nx, ny, ns] = NIA_SPOTS[world.scene];
  let drawX = nx;
  if (world.walk) {
    const k = Math.min(1, world.walk.t / TIMING.walkMs);
    drawX = world.walk.fromX + (world.walk.toX - world.walk.fromX) * k;
  }
  paintNia(ctx, drawX, ny, ns);

  // Hotspot glints on what can be used right now — never on solved props,
  // never on the win screen.
  if (!world.flags.won) {
    for (const h of hotspotsFor(world.scene)) {
      if (h.can()) paintHotspotGlint(ctx, h, t);
    }
  }

  paintInventory(ctx);
  paintWinBanner(ctx);
  paintDialogue(ctx);
  paintHoverLabel(ctx, hover);

  // Scene-change fade.
  if (fadeAlpha > 0) {
    ctx.fillStyle = `rgba(8,12,22,${fadeAlpha})`;
    ctx.fillRect(0, 0, W, H);
  }
}
