/* Generative Gallery — pure art logic (no DOM, no window/document except for
 * creating the offscreen small canvas in drawLandscape). UMD: window for browser,
 * module.exports in Node.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GalleryEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const W = 840;
  const H = 630;

  const PALETTES = {
    ocean:  { label: 'Ocean',  bg: '#041e2b', stops: ['#041e2b', '#0a4f6b', '#19b5c4', '#3ae0c8', '#d8f3e8'] },
    sunset: { label: 'Sunset', bg: '#2d1b2e', stops: ['#2d1b2e', '#6e2b5c', '#e85d6e', '#f6a65a', '#ffe9c8'] },
    forest: { label: 'Forest', bg: '#1b2a1d', stops: ['#1b2a1d', '#2f5233', '#4f7f43', '#a8c686', '#fff3d6'] },
    neon:   { label: 'Neon',   bg: '#120024', stops: ['#120024', '#31135f', '#5f1f8f', '#8d3bdb', '#d977ff'] },
  };

  const MODES = {
    flow: { label: 'flow field' },
    landscape: { label: 'noise landscape' },
    bauhaus: { label: 'bauhaus' },
  };

  // ---------- seeded randomness ----------
  function xmur3(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      h ^= h >>> 16;
      return h >>> 0;
    };
  }

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rngFor(seed) {
    return mulberry32(xmur3(seed)());
  }

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = (t) => Math.min(1, Math.max(0, t));
  const fade = (t) => t * t * (3 - 2 * t);

  // ---------- value noise ----------
  function makeValueNoise(rand) {
    const p = new Uint8Array(512);
    const arr = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    for (let i = 0; i < 512; i++) p[i] = arr[i & 255];

    return function noise2D(x, y) {
      const xi = Math.floor(x), yi = Math.floor(y);
      const xf = x - xi, yf = y - yi;
      const X = xi & 255, Y = yi & 255;
      const v = (ix, iy) => p[(p[(X + ix) & 255] + ((Y + iy) & 255)) & 255] / 255;
      const u = fade(xf), w = fade(yf);
      return lerp(lerp(v(0, 0), v(1, 0), u), lerp(v(0, 1), v(1, 1), u), w);
    };
  }

  function fbm(noise, x, y, octaves) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < (octaves || 3); i++) {
      sum += amp * noise(x * freq, y * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  // ---------- colors ----------
  function hexToRgb(hex) {
    const m = hex.replace('#', '');
    return [parseInt(m.substring(0, 2), 16), parseInt(m.substring(2, 4), 16), parseInt(m.substring(4, 6), 16)];
  }

  function paletteColor(palette, t) {
    const stops = palette.stops;
    const x = clamp01(t) * (stops.length - 1);
    const i = Math.floor(x);
    const f = x - i;
    const a = hexToRgb(stops[i]);
    const b = hexToRgb(stops[Math.min(i + 1, stops.length - 1)]);
    return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
  }

  function rgbString(rgb, alpha) {
    return 'rgba(' + Math.round(rgb[0]) + ',' + Math.round(rgb[1]) + ',' + Math.round(rgb[2]) + ',' + (alpha == null ? 1 : alpha) + ')';
  }

  // ---------- draw modes ----------
  function drawFlowField(ctx, noise, palette, rand, width, height) {
    width = width || W; height = height || H;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);

    const count = 430;
    for (let i = 0; i < count; i++) {
      let x = rand() * width;
      let y = rand() * height;
      const speed = 6 + rand() * 5;
      const scale = 0.0028 + rand() * 0.0024;
      const steps = 40 + Math.floor(rand() * 60);
      const colorIdx = 2 + Math.floor(rand() * (palette.stops.length - 2));
      ctx.strokeStyle = palette.stops[Math.min(colorIdx, palette.stops.length - 1)];
      ctx.globalAlpha = 0.24 + rand() * 0.3;
      ctx.lineWidth = 1 + rand() * 1.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < steps; s++) {
        const angle = noise(x * scale, y * scale + s * 0.055) * Math.PI * 4 - Math.PI * 2;
        x += Math.cos(angle) * speed;
        y += Math.sin(angle) * speed;
        ctx.lineTo(x, y);
        if (x < -24 || x > width + 24 || y < -24 || y > height + 24) break;
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawLandscape(ctx, noise, palette, width, height) {
    width = width || W; height = height || H;
    const cols = 108, rows = 81;
    const small = document.createElement('canvas');
    small.width = cols;
    small.height = rows;
    const sctx = small.getContext('2d');
    const imageData = sctx.createImageData(cols, rows);
    const data = imageData.data;
    const scale = 0.011;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const t = fbm(noise, x * scale + 7.3, y * scale + 2.1, 4);
        const rgb = paletteColor(palette, t);
        const idx = (y * cols + x) * 4;
        data[idx] = rgb[0];
        data[idx + 1] = rgb[1];
        data[idx + 2] = rgb[2];
        data[idx + 3] = 255;
      }
    }
    sctx.putImageData(imageData, 0, 0);
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, width, height);

    const vignette = ctx.createRadialGradient(width / 2, height / 2, height * 0.34, width / 2, height / 2, width * 0.72);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }

  function drawBauhaus(ctx, rand, palette, width, height) {
    width = width || W; height = height || H;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);

    const margin = 54;
    const cols = 6, rows = 4;
    const gw = (width - margin * 2) / cols;
    const gh = (height - margin * 2) / rows;
    const cellSize = Math.min(gw, gh);
    const stops = palette.stops;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = margin + c * gw;
        const cy = margin + r * gh;
        const midX = cx + gw / 2;
        const midY = cy + gh / 2;
        const size = cellSize * (0.5 + rand() * 0.32);
        const colIdx = 1 + Math.floor(rand() * (stops.length - 1));
        const col = stops[Math.min(colIdx, stops.length - 1)];
        const shape = rand();
        ctx.fillStyle = col;
        ctx.strokeStyle = col;

        if (shape < 0.34) {
          ctx.beginPath();
          ctx.arc(midX, midY, size / 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (shape < 0.52) {
          ctx.beginPath();
          ctx.arc(midX, midY, size / 2, 0, Math.PI);
          ctx.fill();
        } else if (shape < 0.7) {
          ctx.save();
          ctx.translate(midX, midY);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-size / 2, -size / 2, size, size);
          ctx.restore();
        } else if (shape < 0.88) {
          ctx.lineWidth = size * 0.16;
          ctx.beginPath();
          ctx.arc(midX, midY, size / 2, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillRect(midX - size / 2, midY - size * 0.09, size, size * 0.18);
        }
      }
    }
  }

  return {
    W, H, PALETTES, MODES,
    xmur3, mulberry32, rngFor,
    lerp, clamp01, fade, makeValueNoise, fbm,
    hexToRgb, paletteColor, rgbString,
    drawFlowField, drawLandscape, drawBauhaus,
  };
});
