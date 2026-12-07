// SILT LANTERN — render.js
// One job: everything the eye sees — painted scenes, Nia, hotspot rings,
// the lantern beam, inventory strip, dialogue box, and the win banner.
// All art is flat canvas shapes + gradients + seeded grain, so every frame
// is deterministic: the same state always paints the same pixels.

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

// Stepped painterly sky (fix pass 5): the smooth 24-bit gradient is
// replaced by 7 UNEVEN bands with wavy hand-painted boundaries and a
// seeded +/-3 colour jitter per band. Flat colour areas compress far
// better in PNG (the reclaim that pays for the environment overhaul),
// and the uneven heights + wavy edges keep it reading as illustration,
// not banding — probe at true 256 before trusting it. When the lantern
// is lit the low sky warms toward dusk pink, so shot 2 (unlit dusk) and
// shot 3 (lit) read as different atmospheres at 256.
function sky(ctx, horizonY, top, mid, low) {
  const H = horizonY + 40;
  const r = rng(GRAIN_SEED + 77);
  const lowC = world.flags.lanternLit ? mixHex(low, PAL.duskPink, 0.35) : low;
  const stops = [[0, top], [0.62, mid], [1, lowC]];
  const bands = 7;
  const weights = [];
  let wsum = 0;
  for (let i = 0; i < bands; i++) {
    const w = 0.7 + r() * 0.7;
    weights.push(w);
    wsum += w;
  }
  const bounds = [0];
  for (let i = 0; i < bands; i++) bounds.push(bounds[i] + (H * weights[i]) / wsum);
  // Wavy boundary phases, seeded; boundary 0 is flat (the canvas top).
  const phases = [[0, 0]];
  for (let i = 1; i <= bands; i++) phases.push([r() * 6.28, r() * 6.28]);
  const wave = (bi, x) => {
    if (bi === 0) return 0;
    const [p1, p2] = phases[bi];
    return 3 * Math.sin(x / 190 + p1) + 2 * Math.sin(x / 73 + p2);
  };
  for (let i = 0; i < bands; i++) {
    const kc = ((bounds[i] + bounds[i + 1]) / 2 / H);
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
  // A few early stars, high up where the dusk is darkest.
  const rs = rng(GRAIN_SEED + 31);
  ctx.fillStyle = '#e8ecf5';
  for (let i = 0; i < 26; i++) {
    ctx.globalAlpha = 0.25 + rs() * 0.55;
    ctx.fillRect(rs() * W, rs() * 110, 2, 2);
  }
  ctx.globalAlpha = 1;
}

// Stepped radial wash (fix pass 5): concentric RINGS with uneven widths
// and slight alpha jitter instead of a smooth radial gradient — same
// painterly look, far cheaper PNG bytes. Rings are STROKED (not filled
// discs): filled discs would stack their alphas toward the centre and
// read ~2.4x too bright; a stroked ring lays down exactly one alpha
// layer per radius, matching the smooth gradient's falloff profile.
function steppedRadial(ctx, x, y, rad, rgb, maxA, steps, seedOff) {
  const r = rng(GRAIN_SEED + seedOff);
  const w = [];
  let ws = 0;
  for (let i = 0; i < steps; i++) {
    const v = 0.7 + r() * 0.6;
    w.push(v);
    ws += v;
  }
  const bounds = [0];
  for (let i = 0; i < steps; i++) bounds.push(bounds[i] + (rad * w[i]) / ws);
  for (let i = 0; i < steps; i++) {
    const mid = (bounds[i] + bounds[i + 1]) / 2;
    const a = maxA * (1 - mid / rad) * (0.92 + r() * 0.16);
    ctx.strokeStyle = `rgba(${rgb},${a.toFixed(3)})`;
    ctx.lineWidth = bounds[i + 1] - bounds[i] + 1; // +1 closes hairline gaps
    ctx.beginPath();
    ctx.arc(x, y, mid, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// Smooth radial wash (fix pass 6): a true canvas radial gradient —
// used ONLY where the stepped rings read as banding (the shed lamp
// glow and the low sun glow). Same linear falloff profile as the
// stepped version (alpha maxA at the centre, 0 at rad).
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

// Nia: mustard oilskin silhouette with hood, hand lantern glowing.
// Drawn big (about 150px tall) so she reads as the human focal at 256x160.
// Fix pass 3 sculpt: placket + brass buttons + collar, a mustard-light
// rim along the coat's left edge and the hood so she separates from dark
// backgrounds, and a handled lantern with brighter glass. All detail stays
// inside the old silhouette footprint (hood circle unchanged, coat within
// +/-30) so no prior clearance changes: the hood still clears the ferry's
// portholes and the coat still clears the sluice post.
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
  // Coat: flared oilskin, mustard. Fix pass 4: the flare kicks out
  // only below the waist (local y -30), so the hem reads as a coat
  // skirt at thumbnail scale while the upper coat keeps the 11px
  // clearance from the sluice's left post (380) in the bank scene
  // (at local y -50 the half-width is still ~20, as before).
  ctx.fillStyle = PAL.mustard;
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
  ctx.fillStyle = PAL.mustardDark;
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
  ctx.strokeStyle = PAL.mustardDark;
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
  // Collar: two small mustard-dark triangles at the neck.
  ctx.fillStyle = PAL.mustardDark;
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
  // Hood + face shadow. Fix pass 4: the hood is a touch smaller and
  // higher (centre -112, r 18) so the head reads separate from the
  // shoulders at thumbnail scale, not one merged pawn blob.
  ctx.fillStyle = PAL.mustardDark;
  ctx.beginPath();
  ctx.arc(0, -112, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#241a10';
  ctx.beginPath();
  ctx.arc(2, -110, 12, 0, Math.PI * 2);
  ctx.fill();
  // Expressive profile (fix pass 5): a warm skin crescent on the
  // lantern-facing side of the face opening, a small nose bump on the
  // hood's right edge, a pale eye + brow — so the head reads as a face
  // in profile at full size and as a warm patch (not a black circle)
  // at 256. The bump points RIGHT, away from the ferry portholes
  // (left), so no clearance changes.
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath();
  ctx.arc(6, -108, 6, 0, Math.PI * 2);
  ctx.fill();
  // Rounded nose dome (fix pass 6): the pointed triangle read slightly
  // bird-like/beak-like at 256 (re-audit 5). Same reach (x 18), same
  // skin colour, but a soft circular profile instead of a sharp point.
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
  // Rim light (drawn AFTER the hood fill, or the opaque hood would
  // paint over it): a mustard-light stroke along the coat's left edge
  // and the hood's left edge, so Nia reads against the dark gate
  // and water.
  ctx.strokeStyle = PAL.mustardLight;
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
  ctx.strokeStyle = PAL.mustardDark;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(12, -84);
  ctx.lineTo(38, -58);
  ctx.stroke();
  // Cuff: a mustard-light band at the wrist.
  ctx.strokeStyle = PAL.mustardLight;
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

// The silt lantern post: tall, dark, with a glass lamp housing on top.
// When lit, the lamp burns amber and throws the beam.
function paintLanternPost(ctx, x, baseY, lit, t) {
  ctx.save();
  // Post.
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(x - 7, baseY - 300, 14, 300);
  ctx.fillStyle = PAL.wood;
  ctx.fillRect(x - 11, baseY - 306, 22, 10);
  // Crossbar + hanging lamp housing.
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(x - 7, baseY - 330, 14, 26);
  const flick = lit ? 0.86 + 0.14 * Math.sin(t / TIMING.beamFlickerMs) : 0;
  if (lit) {
    const g = ctx.createRadialGradient(x, baseY - 318, 4, x, baseY - 318, 90);
    g.addColorStop(0, `rgba(247,200,115,${0.85 * flick})`);
    g.addColorStop(1, 'rgba(247,200,115,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, baseY - 318, 90, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = lit ? PAL.amber : '#3a3f4a';
  ctx.beginPath();
  ctx.moveTo(x - 16, baseY - 330);
  ctx.lineTo(x + 16, baseY - 330);
  ctx.lineTo(x + 11, baseY - 300);
  ctx.lineTo(x - 11, baseY - 300);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(x - 18, baseY - 334, 36, 6);
  ctx.restore();
}

// The beam: a warm shaft across the water, the game's separator.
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
  // No hard core line: a bright 3px stroke along the beam read as a taut
  // wire through Nia, the barrel and the bell post (re-audit 2). The soft
  // gradient polygon alone carries the beam.
}

// Amber light lying on the water under a beam: a soft wash along the
// beam's over-water run, so the beam reads as light ON the creek.
function paintBeamReflection(ctx, waterX, waterY, toX, toY) {
  const g = ctx.createLinearGradient(waterX, waterY, toX, toY);
  g.addColorStop(0, 'rgba(247,200,115,0.26)');
  g.addColorStop(1, 'rgba(247,200,115,0.06)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(waterX, waterY + 22);
  ctx.lineTo(toX, toY + 22);
  ctx.lineTo(toX, toY + 58);
  ctx.lineTo(waterX, waterY + 58);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(247,200,115,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const yy = waterY + 34 + i * 12;
    const xx = waterX - 40 - i * 50;
    ctx.beginPath();
    ctx.moveTo(xx, yy);
    ctx.lineTo(xx + 130, yy + 4);
    ctx.stroke();
  }
}

function water(ctx, y, h, t) {
  // Stepped painterly water (fix pass 5): 6 uneven bands with wavy
  // boundaries, water -> deepWater, instead of a smooth gradient —
  // same PNG reclaim as the sky, reading as depth strata.
  const r = rng(GRAIN_SEED + 91);
  const stops = [[0, PAL.water], [1, PAL.deepWater]];
  const bands = 6;
  const weights = [];
  let wsum = 0;
  for (let i = 0; i < bands; i++) {
    const w = 0.7 + r() * 0.7;
    weights.push(w);
    wsum += w;
  }
  const bounds = [y];
  for (let i = 0; i < bands; i++) bounds.push(bounds[i] + (h * weights[i]) / wsum);
  const phases = [[0, 0]];
  for (let i = 1; i <= bands; i++) phases.push([r() * 6.28, r() * 6.28]);
  const wave = (bi, x) => {
    if (bi === 0) return 0;
    const [p1, p2] = phases[bi];
    return 2 * Math.sin(x / 160 + p1) + 1.5 * Math.sin(x / 61 + p2);
  };
  for (let i = 0; i < bands; i++) {
    const kc = ((bounds[i] + bounds[i + 1]) / 2 - y) / h;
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
  // Shimmer lines, drifting slowly with time.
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
}

// ---- Scenes ----

function paintShed(ctx, t) {
  // Back wall + floor.
  planks(ctx, 0, 0, W, 470, '#4a3421', '#2e2013', 9);
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(0, 470, W, 130);
  planks(ctx, 0, 470, W, 130, '#3e2b1a', '#241708', 4);
  // Shed structure (fix pass 5 — the environment overhaul): a ceiling
  // beam, two full-height corner posts and one short drop post, so the
  // shed reads as a built room, not a flat brown wall. The beam sits
  // below the title plaque (bottom 68, +8px) and flush on the window
  // frame top (90); the posts clear the shelf (x 86+) and the window
  // (ends 930); the drop post lands on the door frame top (132) and
  // clear of the shelf zone. Fix pass 6: the second drop post (x 300)
  // stopped in mid-air over empty plank wall — removed, no element may
  // end floating. Wall hooks with a coiled rope and dried
  // herbs fill the bare wall between Nia and the door; a braided rug
  // and straw scatter warm the floor.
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
  // Wall hook + coiled rope (560, 215): clear of the door (648+) and
  // of the lamp glow (480,110 r46).
  ctx.strokeStyle = PAL.brassDark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(560, 196);
  ctx.quadraticCurveTo(570, 204, 560, 210);
  ctx.stroke();
  ctx.strokeStyle = '#b08a4a';
  ctx.lineWidth = 3;
  for (const rr of [17, 12, 7]) {
    ctx.beginPath();
    ctx.arc(560, 224, rr, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(560, 241);
  ctx.lineTo(556, 254);
  ctx.stroke();
  // Wall hook + dried herbs (330, 195): clear of Nia (coat ends 287,
  // hood top ~324).
  ctx.strokeStyle = PAL.brassDark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(330, 186);
  ctx.quadraticCurveTo(340, 194, 330, 200);
  ctx.stroke();
  ctx.strokeStyle = PAL.leaf;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(330, 200);
  ctx.lineTo(326, 234);
  ctx.moveTo(334, 200);
  ctx.lineTo(338, 232);
  ctx.moveTo(330, 200);
  ctx.lineTo(330, 236);
  ctx.stroke();
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(324, 198, 14, 4);
  // (No rug or straw scatter: the dialogue box covers y 488..600, so
  // anything on the floor below 488 is invisible — the visible floor
  // is only the 18px strip at 470..488, already planked above.)
  // Warm wash from the hanging lamp: the shed's focal light, so the wall
  // reads lit rather than flat dark brown.
  // Smooth radial (fix pass 6): the stepped rings read as a bull's-eye
  // banding artifact at 256 (re-audit 5). The wavy sky/water strata
  // stay stepped — only the circular glows go smooth.
  smoothRadial(ctx, 480, 110, 260, '247,200,115', 0.20);
  // Pool of lamplight on the floorboards.
  ctx.fillStyle = 'rgba(247,200,115,0.10)';
  ctx.beginPath();
  ctx.ellipse(480, 520, 220, 42, 0, 0, Math.PI * 2);
  ctx.fill();
  // NOTE (fix pass 3): a smooth cool-blue wash over the left wall was
  // tried here and REMOVED — a smooth gradient over the flat plank wall
  // dithers under PNG rounding and cost ~55 KiB, pushing shot 1 over the
  // 256 KiB cap (222,620 -> 305,201 B). The cool/warm contrast is
  // carried by the moon in the window alone (below), which is cheap.
  // Window: dusk outside, right side.
  ctx.fillStyle = PAL.skyMid;
  ctx.fillRect(830, 90, 100, 130);
  ctx.fillStyle = PAL.duskPink;
  ctx.fillRect(830, 190, 100, 30);
  // Early moon in the top-right pane: a pale disc with a soft halo,
  // the cool counterpoint to the warm lamp. Inside the pane
  // (880..930, 90..155), clear of the title plaque above (bottom 68).
  // Stepped halo (fix pass 5): rings, not a smooth radial.
  steppedRadial(ctx, 905, 118, 30, '232,236,245', 0.5, 4, 102);
  ctx.fillStyle = '#e8ecf5';
  ctx.beginPath();
  ctx.arc(905, 118, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PAL.woodDark;
  ctx.lineWidth = 8;
  ctx.strokeRect(830, 90, 100, 130);
  ctx.beginPath();
  ctx.moveTo(880, 90);
  ctx.lineTo(880, 220);
  ctx.moveTo(830, 155);
  ctx.lineTo(930, 155);
  ctx.stroke();
  // Shelf (left) with flask + wick while unclaimed.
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
  // Crate (center-left), key glinting underneath while unclaimed.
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
  // Crate grain: a few short horizontal strokes, fixed positions.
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
    // Fix pass 5: the glint + key dot sat at y 505, 5px BELOW the crate
    // hotspot rect (ends y 500) — clicking exactly on the glint missed.
    // They now sit at y 478: on the crate's bottom plank, inside the
    // rect, and above the dialogue box (covers y 488+) so the key is
    // actually visible in live play — matching the hotspot glint, which
    // clamps to the same y 478. The old 495/505 spots were both hidden
    // under the dialogue overlay.
    paintGlint(ctx, 470, 478, t);
    ctx.fillStyle = PAL.brass;
    ctx.beginPath();
    ctx.arc(470, 478, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Shed door (right-center): shut planks, or open dusk beyond.
  if (world.flags.doorOpen) {
    ctx.fillStyle = PAL.skyMid;
    ctx.fillRect(648, 132, 158, 338);
    ctx.fillStyle = PAL.duskPink;
    ctx.fillRect(648, 400, 158, 70);
    ctx.fillStyle = PAL.leafDark;
    ctx.beginPath();
    ctx.moveTo(648, 470);
    ctx.lineTo(720, 380);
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
  // Hanging oil lamp, center-top, burning low.
  ctx.strokeStyle = PAL.brassDark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(480, 0);
  ctx.lineTo(480, 60);
  ctx.stroke();
  const g = ctx.createRadialGradient(480, 110, 2, 480, 110, 46);
  g.addColorStop(0, 'rgba(247,200,115,0.75)');
  g.addColorStop(1, 'rgba(247,200,115,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(480, 110, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PAL.brassDark;
  ctx.fillRect(468, 96, 24, 30);
  ctx.fillStyle = PAL.amber;
  ctx.fillRect(472, 102, 16, 18);
  // Miso the cat on a barrel, right of the crate.
  ctx.fillStyle = PAL.wood;
  ctx.beginPath();
  ctx.ellipse(551, 492, 52, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PAL.woodDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(551, 478, 52, 10, 0, 0, Math.PI);
  ctx.stroke();
  // Cat: dark slate body, tail curled, ears up, eyes amber.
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
  grain(ctx, 'shed', 0, 0, W, H, 260, '#000000', 0.05);
  // Cover title lockup (screenshot poses only): a brass-rimmed plaque
  // that reads at 256x160, so the cover names the game. It sits clear
  // of the hanging lamp cord (x 480, +14px) and the window's top frame
  // (y ~86, +18px): plaque bottom 68, left edge 494.
  if (world.showTitle) {
    ctx.fillStyle = 'rgba(10,16,28,0.78)';
    ctx.fillRect(494, 12, 440, 56);
    ctx.strokeStyle = PAL.brass;
    ctx.lineWidth = 2;
    ctx.strokeRect(494, 12, 440, 56);
    ctx.fillStyle = PAL.amber;
    ctx.font = `700 ${TYPE.titleLockup}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('SILT LANTERN', 714, 57);
  }
}

// A smooth coastal headland (fix pass 5): two overlapping Bezier ridges
// replacing the identical sawtooth treeline. When rimLit, the ridge's
// lantern-facing slope carries a warm amber rim.
function paintHeadland(ctx, x0, x1, baseY, peakY, color, rimLit) {
  const mid = (x0 + x1) / 2;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x0, baseY);
  ctx.quadraticCurveTo(x0 + (x1 - x0) * 0.25, peakY, mid, peakY + 8);
  ctx.quadraticCurveTo(x0 + (x1 - x0) * 0.75, peakY + 14, x1, baseY - 4);
  ctx.lineTo(x1, baseY);
  ctx.lineTo(x0, baseY);
  ctx.closePath();
  ctx.fill();
  if (rimLit) {
    ctx.strokeStyle = 'rgba(247,200,115,0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0, baseY);
    ctx.quadraticCurveTo(x0 + (x1 - x0) * 0.25, peakY, mid, peakY + 8);
    ctx.stroke();
  }
}

function paintBank(ctx, t) {
  sky(ctx, 330, PAL.skyTop, PAL.skyMid, PAL.skyLow);
  // Low sun glow on the horizon (fix pass 6): smooth radial — the
  // stepped semi-circles cut across the wavy sky bands as a banding
  // artifact (re-audit 5). The wavy strata stay stepped.
  smoothRadial(ctx, 180, 330, 180, '232,165,107', 0.8);
  // Coastal headlands (fix pass 5): two overlapping smooth Bezier
  // ridges replacing the identical sawtooth treeline. When the lantern
  // is lit the near ridge carries a warm amber rim on its
  // lantern-facing slope, so shot 2 (unlit dusk) and shot 3 (lit) read
  // as different atmospheres. Drawn before the water, the sluice, the
  // ferry and Nia — all of which paint over them where they overlap.
  paintHeadland(ctx, 0, 560, 330, 288, '#24455c', false);
  paintHeadland(ctx, 380, 960, 330, 292, PAL.leafDark, world.flags.lanternLit);
  // The creek: water from 330 down.
  water(ctx, 330, 270, t);
  // Ferry, riding ON the water past the silt bar — hull in the water,
  // reflection and wake beneath it, never in the sky. Fix pass 3:
  // bow wedge, gunwale stripe, cabin windows, roof railing, brass-banded
  // funnel, and a bow lamp that burns once the way in is lit — so the
  // ferry reads as a boat, not a black block. The ferry advances toward
  // the open sluice once the lantern is lit and the gate is open
  // (180, +30 from 150): bow at 350, still 12px clear of the sluice's
  // left post (380), and Nia's hood (bank spot 345) still clears the
  // rightmost porthole (300..310) by 11px.
  ctx.fillStyle = '#0e1826';
  const ferryX = world.flags.bellRung
    ? 330
    : world.flags.gateOpen && world.flags.lanternLit
      ? 180
      : 150;
  const ferryY = 348;
  const ferryLit = world.flags.gateOpen && world.flags.lanternLit;
  ctx.fillRect(ferryX, ferryY, 170, 34);
  ctx.fillRect(ferryX + 40, ferryY - 26, 90, 26);
  ctx.fillRect(ferryX + 64, ferryY - 44, 12, 20);
  // Bow wedge: the hull rakes up to a point at the bow (right end).
  ctx.beginPath();
  ctx.moveTo(ferryX + 170, ferryY);
  ctx.lineTo(ferryX + 188, ferryY + 17);
  ctx.lineTo(ferryX + 170, ferryY + 34);
  ctx.closePath();
  ctx.fill();
  // Gunwale stripe along the hull top, so the hull separates from the water.
  ctx.fillStyle = 'rgba(247,200,115,0.45)';
  ctx.fillRect(ferryX, ferryY, 170, 3);
  // Brass band on the funnel.
  ctx.fillStyle = PAL.brass;
  ctx.fillRect(ferryX + 64, ferryY - 44, 12, 4);
  // Cabin windows (the cabin had none) + roof railing.
  ctx.fillStyle = '#f7c873';
  ctx.globalAlpha = ferryLit ? 1 : 0.9;
  ctx.fillRect(ferryX + 52, ferryY - 20, 10, 10);
  ctx.fillRect(ferryX + 76, ferryY - 20, 10, 10);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = PAL.brassDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ferryX + 40, ferryY - 28);
  ctx.lineTo(ferryX + 130, ferryY - 28);
  ctx.stroke();
  for (const rx of [48, 70, 92, 114]) {
    ctx.beginPath();
    ctx.moveTo(ferryX + rx, ferryY - 32);
    ctx.lineTo(ferryX + rx, ferryY - 26);
    ctx.stroke();
  }
  // Hull windows: three amber squares, brighter once the way in is lit.
  ctx.fillStyle = '#f7c873';
  ctx.globalAlpha = ferryLit ? 1 : 0.85;
  ctx.fillRect(ferryX + 18, ferryY + 8, 10, 10);
  ctx.fillRect(ferryX + 52, ferryY + 8, 10, 10);
  ctx.fillRect(ferryX + 120, ferryY + 8, 10, 10);
  ctx.globalAlpha = 1;
  // Bow lamp, mounted on the cabin roof once the ferry is coming in.
  // Fix pass 4: the pass-3 short mast at the bow (ferryX+172,
  // ferryY-16) put its glowing bulb directly atop Nia's crown at
  // 256x160 — a "helmet antenna" tangent. A prow-nose lamp is
  // impossible here too: the prow tip (ferryX+188, ferryY+17) sits
  // inside Nia's hood circle. So the lamp rides the cabin roof at
  // (ferryX+100, ferryY-38): 27px clear of the hood's left edge,
  // 18px above its crown, between the railing posts, clear of the
  // funnel — a lit lamp on the ferry, with no tangent to Nia.
  if (ferryLit) {
    ctx.strokeStyle = PAL.woodDark;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ferryX + 100, ferryY - 28);
    ctx.lineTo(ferryX + 100, ferryY - 36);
    ctx.stroke();
    const bg = ctx.createRadialGradient(ferryX + 100, ferryY - 38, 2, ferryX + 100, ferryY - 38, 16);
    bg.addColorStop(0, 'rgba(247,200,115,0.7)');
    bg.addColorStop(1, 'rgba(247,200,115,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(ferryX + 100, ferryY - 38, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.amber;
    ctx.beginPath();
    ctx.arc(ferryX + 100, ferryY - 38, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Soft mirror of the hull on the water, and a wake trailing behind.
  ctx.fillStyle = 'rgba(10,20,34,0.35)';
  ctx.fillRect(ferryX + 8, ferryY + 38, 154, 9);
  ctx.fillRect(ferryX + 24, ferryY + 50, 122, 5);
  ctx.fillStyle = 'rgba(10,20,34,0.22)';
  ctx.fillRect(ferryX + 40, ferryY + 58, 90, 4);
  ctx.strokeStyle = 'rgba(120,170,205,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ferryX - 6, ferryY + 40);
  ctx.lineTo(ferryX - 52, ferryY + 50);
  ctx.moveTo(ferryX - 6, ferryY + 46);
  ctx.lineTo(ferryX - 38, ferryY + 56);
  ctx.stroke();
  // Bank: silt foreground, bottom strip.
  ctx.fillStyle = PAL.silt;
  ctx.beginPath();
  ctx.moveTo(0, 470);
  ctx.quadraticCurveTo(240, 430, 480, 462);
  ctx.quadraticCurveTo(720, 492, W, 452);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PAL.siltDark;
  ctx.beginPath();
  ctx.moveTo(0, 520);
  ctx.quadraticCurveTo(300, 496, 620, 522);
  ctx.quadraticCurveTo(800, 540, W, 516);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  // The shed's corner at the far left edge: a wooden wall + door back inside.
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
  // Rain barrel (left): a tall staved barrel, not a mound — hoops, rim,
  // and dark water in the top, standing proud of the silt.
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
    paintGlint(ctx, 196, 404, t);
  }
  // Tide gate: wooden sluice in the creek, center.
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(372, 296, 216, 24);
  if (world.flags.gateOpen) {
    // Gate raised: posts rise out of the water, top beam across, the
    // panel lifted clear — the gap shows the creek itself, and water
    // runs through it. No flat blue cutout.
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
    // Water running through the open gap.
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
  // Lantern post (right), the silt lantern itself.
  paintLanternPost(ctx, 770, 520, world.flags.lanternLit, t);
  if (world.flags.lanternLit) {
    // The beam runs DOWN onto the water, widening toward the ferry bow,
    // with amber light lying on the creek beneath it. It ends on the
    // ferry's bow (ferryX + 170), never in the foreground rain barrel.
    // The reflection starts where the beam crosses the waterline (y 330).
    const bowX = ferryX + 170;
    const rx = Math.round(770 + (bowX - 770) * (125 / 163));
    paintBeam(ctx, 770, 205, bowX, 368, 70, t);
    paintBeamReflection(ctx, rx, 330, bowX, 368);
    // Hero reflection (fix pass 5): a second, wider amber wash on the
    // water under the beam, so the beam is the composition driver of
    // shot 3. Alpha stays low (0.16) so the affordance chain (hotspots,
    // dialogue, inventory) stays crisp — the beam must not wash it out.
    const hw = ctx.createLinearGradient(rx, 330, bowX, 368);
    hw.addColorStop(0, 'rgba(247,200,115,0.16)');
    hw.addColorStop(1, 'rgba(247,200,115,0.04)');
    ctx.fillStyle = hw;
    // Fix pass 6: the wash's right edge was a crisp vertical line
    // beside Nia's shoulder (re-audit 5) — taper it to a point at the
    // lantern end so the wash feathers out instead of ending on an
    // edge. The left edge stays hidden behind Nia.
    ctx.beginPath();
    ctx.moveTo(rx - 30, 372);
    ctx.lineTo(bowX, 356);
    ctx.lineTo(bowX, 396);
    ctx.closePath();
    ctx.fill();
    // Golden shimmer on the open water past the bow, toward the sluice
    // gap (410..510, below the gap's flow lines): light spreading from
    // the beam across the creek. Kept clear of the ferry reflection
    // (ends 342) and the sluice posts (380..400, 560..580).
    ctx.strokeStyle = 'rgba(247,200,115,0.32)';
    ctx.lineWidth = 2;
    for (const [sx, sy, sl] of [[412, 402, 66], [442, 416, 68], [422, 430, 66], [368, 392, 74], [486, 404, 62]]) {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + sl, sy + 2);
      ctx.stroke();
    }
  }
  // Reeds on the far shore, between the sluice and the lantern post:
  // thin dark-green stems with seed heads, rising off the waterline.
  ctx.strokeStyle = PAL.leafDark;
  ctx.lineWidth = 2;
  for (const [rx, rh] of [[622, 26], [634, 34], [646, 22], [658, 30]]) {
    ctx.beginPath();
    ctx.moveTo(rx, 332);
    ctx.lineTo(rx + 2, 332 - rh);
    ctx.stroke();
    ctx.fillStyle = PAL.leaf;
    ctx.beginPath();
    ctx.ellipse(rx + 2, 332 - rh - 2, 3, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Jetty planks (far right, exit to the channel), visible above the
  // dialogue box.
  planks(ctx, 812, 428, 148, 62, PAL.woodLight, PAL.woodDark, 4);
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(812, 428, 148, 8);
  grain(ctx, 'bank', 0, 330, W, 270, 200, '#ffffff', 0.04);
}

function paintChannel(ctx, t) {
  sky(ctx, 300, PAL.skyTop, PAL.skyMid, PAL.skyLow);
  water(ctx, 300, 300, t);
  // The beam road: when lit, amber light lies across the water — a beam
  // that runs along the creek, never up into the sky. Fix pass 3: the
  // beam and its reflection now run to x 1100, past the 960 viewport
  // edge, so the wash fades off-frame instead of ending on a faint
  // vertical boundary mid-frame (re-audit 2 note on shot 4).
  if (world.flags.lanternLit) {
    // The bank lantern's beam reaches across from off-screen left: the
    // channel is lit, and the ferry has a lit road home.
    paintBeam(ctx, -40, 360, 1100, 440, 90, t);
    paintBeamReflection(ctx, -40, 360, 1100, 440);
  }
  // Layered horizon (fix pass 5): a distant headland on the left, a
  // second small islet with reeds, and a mooring post with a buoy —
  // the channel end gains depth instead of bare water. The headland
  // ends at x 430, clear of the ferry (starts 243 at winProgress 0.65,
  // funnel 321..335 — the ferry paints over it where they overlap);
  // the islet ends at x 214, clear of the hull; the mooring post
  // (672..680) is clear of the bell post (748) and the buoy (628,402)
  // is clear of the hull (ends 473) and the jetty foreground (470+).
  paintHeadland(ctx, 0, 430, 306, 288, '#24455c', false);
  ctx.fillStyle = PAL.leafDark;
  ctx.beginPath();
  ctx.ellipse(180, 306, 34, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PAL.leafDark;
  ctx.lineWidth = 2;
  for (const [rx, rh] of [[172, 20], [188, 16]]) {
    ctx.beginPath();
    ctx.moveTo(rx, 306);
    ctx.lineTo(rx + 2, 306 - rh);
    ctx.stroke();
    ctx.fillStyle = PAL.leaf;
    ctx.beginPath();
    ctx.ellipse(rx + 2, 306 - rh - 2, 3, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(672, 336, 8, 84);
  ctx.fillRect(664, 336, 24, 6);
  ctx.strokeStyle = 'rgba(242,232,213,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(676, 344);
  ctx.quadraticCurveTo(656, 380, 632, 400);
  ctx.stroke();
  ctx.fillStyle = '#b08a4a';
  ctx.beginPath();
  ctx.ellipse(628, 402, 10, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Reeds on the far shore, right of the ferry's path: thin dark-green
  // stems with seed heads. Fix pass 4: the pass-3 reeds rose from
  // y 318 with no land beneath — floating stalks on open water. They
  // now grow from a dark low marsh spit (a small islet on the horizon
  // line, y 302..322), so the cluster is anchored.
  ctx.fillStyle = PAL.leafDark;
  ctx.beginPath();
  ctx.ellipse(583, 312, 58, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PAL.leafDark;
  ctx.lineWidth = 2;
  for (const [rx, rh] of [[566, 24], [578, 32], [590, 20], [600, 28]]) {
    ctx.beginPath();
    ctx.moveTo(rx, 318);
    ctx.lineTo(rx + 2, 318 - rh);
    ctx.stroke();
    ctx.fillStyle = PAL.leaf;
    ctx.beginPath();
    ctx.ellipse(rx + 2, 318 - rh - 2, 3, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // The ferry, sliding in on the water when the bell rang. Same pass-3
  // anatomy as the bank ferry: bow wedge, gunwale stripe, cabin
  // windows, roof railing, brass-banded funnel, bow lamp when lit.
  const p = world.winProgress === null ? 0 : world.winProgress;
  const fx = 120 + p * 190;
  const fy = 330 - p * 8;
  ctx.fillStyle = '#0e1826';
  ctx.fillRect(fx, fy, 210, 42);
  ctx.fillRect(fx + 50, fy - 32, 110, 32);
  ctx.fillRect(fx + 78, fy - 54, 14, 24);
  // Bow wedge: the hull rakes up to a point at the bow (right end).
  ctx.beginPath();
  ctx.moveTo(fx + 210, fy);
  ctx.lineTo(fx + 230, fy + 21);
  ctx.lineTo(fx + 210, fy + 42);
  ctx.closePath();
  ctx.fill();
  // Gunwale stripe along the hull top.
  ctx.fillStyle = 'rgba(247,200,115,0.45)';
  ctx.fillRect(fx, fy, 210, 3);
  // Brass band on the funnel.
  ctx.fillStyle = PAL.brass;
  ctx.fillRect(fx + 78, fy - 54, 14, 4);
  // Cabin windows (the cabin had none) + roof railing.
  ctx.fillStyle = '#f7c873';
  ctx.globalAlpha = 0.9;
  ctx.fillRect(fx + 62, fy - 24, 12, 12);
  ctx.fillRect(fx + 88, fy - 24, 12, 12);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = PAL.brassDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(fx + 50, fy - 34);
  ctx.lineTo(fx + 160, fy - 34);
  ctx.stroke();
  for (const rx of [58, 85, 112, 139]) {
    ctx.beginPath();
    ctx.moveTo(fx + rx, fy - 38);
    ctx.lineTo(fx + rx, fy - 32);
    ctx.stroke();
  }
  // Hull windows.
  ctx.fillStyle = '#f7c873';
  ctx.globalAlpha = 0.9;
  for (let i = 0; i < 4; i++) ctx.fillRect(fx + 22 + i * 44, fy + 10, 12, 12);
  ctx.globalAlpha = 1;
  // Bow lamp + glow at the bow when the way in is lit.
  if (world.flags.lanternLit) {
    const bg = ctx.createRadialGradient(fx + 218, fy + 12, 2, fx + 218, fy + 12, 22);
    bg.addColorStop(0, 'rgba(247,200,115,0.7)');
    bg.addColorStop(1, 'rgba(247,200,115,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(fx + 218, fy + 12, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.amber;
    ctx.beginPath();
    ctx.arc(fx + 218, fy + 12, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Soft mirror of the hull on the water.
  ctx.fillStyle = 'rgba(10,20,34,0.35)';
  ctx.fillRect(fx + 10, fy + 46, 190, 10);
  ctx.fillRect(fx + 30, fy + 60, 150, 6);
  ctx.fillStyle = 'rgba(10,20,34,0.22)';
  ctx.fillRect(fx + 50, fy + 70, 110, 4);
  // Ferry wake.
  ctx.strokeStyle = 'rgba(63,107,143,0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(fx - 10, fy + 46);
  ctx.lineTo(fx - 70, fy + 60);
  ctx.moveTo(fx - 10, fy + 50);
  ctx.lineTo(fx - 50, fy + 66);
  ctx.stroke();
  // Jetty foreground.
  planks(ctx, 0, 470, W, 130, PAL.wood, PAL.woodDark, 4);
  // A small signpost at the left: the way back to the bank. Cream type
  // on dark wood, so it reads instead of vanishing into the brown.
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(78, 420, 10, 80);
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(44, 408, 84, 30);
  ctx.strokeStyle = PAL.brass;
  ctx.lineWidth = 2;
  ctx.strokeRect(44, 408, 84, 30);
  ctx.fillStyle = PAL.cream;
  ctx.font = '700 20px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('← BANK', 86, 430);
  // Bell post (right).
  ctx.fillStyle = PAL.woodDark;
  ctx.fillRect(748, 140, 14, 330);
  ctx.fillStyle = PAL.wood;
  ctx.fillRect(700, 140, 110, 12);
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
  grain(ctx, 'channel', 0, 300, W, 300, 160, '#ffffff', 0.04);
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
  const hint = world.flags.won
    ? `${SCENE_NAMES[world.scene]}  ·  click anywhere to play again`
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
  // Backing card so the banner reads cleanly over the scene. It sits in
  // the SKY (y 116..256), clear of the inventory strip above (bottom 110)
  // and of the ferry below (funnel top ~271, +15px), and its right edge
  // (640) clears the bell post's crossbeam (x 700+, +60px) — so the
  // "ferry is home" moment stays visible under the banner. Not shifted
  // higher: the inventory strip caps the top at y 110.
  ctx.fillStyle = 'rgba(10,16,28,0.92)';
  ctx.fillRect(80, 116, 560, 140);
  ctx.strokeStyle = PAL.brass;
  ctx.lineWidth = 3;
  ctx.strokeRect(80, 116, 560, 140);
  ctx.fillStyle = PAL.amber;
  ctx.font = `700 ${TYPE.banner}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText('THE FERRY IS HOME', 360, 172);
  ctx.fillStyle = PAL.cream;
  ctx.font = '24px Georgia, serif';
  ctx.fillText('The silt lantern burns steady over the creek.', 360, 210);
  ctx.font = `${TYPE.dialogueSmall}px Georgia, serif`;
  ctx.fillStyle = PAL.creamDim;
  ctx.fillText('SILT LANTERN — click anywhere to play again', 360, 238);
  ctx.restore();
}

// Nia's stand position per scene (feet x, feet y, scale). She is the
// silhouette focal: 1.35 in the shed so she reads at thumbnail scale.
// Bank spot is +45px right of the original 300 (345) so her hood clears
// the ferry's rightmost porthole (300..310) by 11px when the ferry has
// advanced to 180 in shot 3, and her coat clears the sluice's left post
// (380) — re-audit 2 fix 5 preserved.
export const NIA_SPOTS = {
  shed: [236, 500, 1.35],
  bank: [345, 500, 1.2],
  channel: [330, 500, 1.2],
};

// Main draw. `hover` is the hotspot under the mouse (null in shots).
// `t` is ms; shots pass a frozen t so renders are deterministic.
// The canvas bitmap is 1280x800; the game paints in its 960x600 logical
// space, scaled 4:3 onto the bitmap, so the scene fills a 1280x800
// screenshot frame edge to edge with no letterboxing.
export function draw(ctx, t, hover, fadeAlpha) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, DW, DH);
  ctx.setTransform(4 / 3, 0, 0, 4 / 3, 0, 0);
  if (world.scene === 'shed') paintShed(ctx, t);
  else if (world.scene === 'bank') paintBank(ctx, t);
  else paintChannel(ctx, t);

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

