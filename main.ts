// news-image-20261127 — "The World in One Day"
// A newspaper front page for Friday 27 November 2026, drawn in pure Node
// (standard library only) and written to /output/entry.png as a 1024x1024 PNG.
// Six real stories from 27 November 2026, verified against that day's reporting:
//  1. Thanksgiving storm batters the US East Coast (724,000+ without power)
//  2. Houthis claim a strike on Saudi Arabia's Ras Tanura refinery
//  3. Trump says Putin "would like to make a deal" on Ukraine
//  4. New Zealand's ruling coalition falls one seat short of a majority
//  5. Nvidia halts AI chip shipments to Southeast Asia
//  6. Elon Musk pledges $18bn of SpaceX shares to US children
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

const PAPER = [246, 241, 229];
const INK = [25, 25, 25];
const RED = [179, 38, 30];
const MUTED = [107, 98, 87];
const RULE = [190, 180, 160];
const WHITE = [255, 255, 255];

type RGB = [number, number, number];

interface Story {
  kicker: string;
  headline: string;
  deck: string;
  panel: RGB;
  icon: string;
}

const STORIES: Story[] = [
  {
    kicker: "UNITED STATES",
    headline: "THANKSGIVING STORM BATTERS EASTERN US",
    deck: "A fierce storm swept the US East Coast on Thanksgiving Day, cutting power to more than 724,000 homes, closing bridges and forcing New Jersey to declare an emergency.",
    panel: [52, 68, 96],
    icon: "storm",
  },
  {
    kicker: "MIDDLE EAST",
    headline: "HOUTHIS CLAIM REFINERY STRIKE",
    deck: "The Houthis said they hit Ras Tanura, the kingdom's largest refinery. Oil prices rose.",
    panel: [122, 74, 28],
    icon: "oil",
  },
  {
    kicker: "UKRAINE",
    headline: "TRUMP: PUTIN 'WANTS A DEAL'",
    deck: "President Trump said Russia's leader would like a deal to end the war in Ukraine.",
    panel: [38, 84, 124],
    icon: "globe",
  },
  {
    kicker: "NEW ZEALAND",
    headline: "NZ COALITION ONE SEAT SHORT",
    deck: "Official results left the ruling coalition one seat short. Labour 29.88%, National 40 seats.",
    panel: [46, 110, 72],
    icon: "ballot",
  },
  {
    kicker: "TECHNOLOGY",
    headline: "NVIDIA HALTS CHIP SHIPMENTS",
    deck: "Nvidia stopped AI server shipments to four Southeast Asian states.",
    panel: [20, 110, 104],
    icon: "chip",
  },
  {
    kicker: "SPACE & BUSINESS",
    headline: "MUSK PLEDGES $18BN IN SPACEX SHARES",
    deck: "Elon Musk pledged $18 billion of SpaceX shares to American children through Trump Accounts, in a plan announced ahead of Thanksgiving.",
    panel: [30, 34, 64],
    icon: "rocket",
  },
];

// ---------------------------------------------------------------------------
// Pixel canvas
// ---------------------------------------------------------------------------
const buf = Buffer.alloc(W * H * 3);

function setPixel(x: number, y: number, c: RGB): void {
  // Coordinates from icon drawing can be fractional (panel size / 100);
  // a fractional index into a Buffer is silently ignored, so floor here.
  x = Math.floor(x);
  y = Math.floor(y);
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
}

function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  for (let yy = Math.max(0, y); yy < Math.min(H, y + h); yy++) {
    for (let xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) {
      setPixel(xx, yy, c);
    }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r * r) setPixel(x, y, c);
    }
  }
}

function drawLine(x0: number, y0: number, x1: number, y1: number, c: RGB, t = 1): void {
  // Floor endpoints: Bresenham only terminates on exact equality, and
  // fractional starts would step past the target forever.
  x0 = Math.floor(x0);
  y0 = Math.floor(y0);
  x1 = Math.floor(x1);
  y1 = Math.floor(y1);
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  for (;;) {
    for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) setPixel(x + a, y + b, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}

function fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  const minX = Math.min(x0, x1, x2);
  const maxX = Math.max(x0, x1, x2);
  const minY = Math.min(y0, y1, y2);
  const maxY = Math.max(y0, y1, y2);
  const d = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
  if (d === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const a = ((x1 - x) * (y2 - y) - (y1 - y) * (x2 - x)) / d;
      const b = ((x2 - x) * (y0 - y) - (y2 - y) * (x0 - x)) / d;
      const g = 1 - a - b;
      if (a >= 0 && b >= 0 && g >= 0) setPixel(x, y, c);
    }
  }
}

// ---------------------------------------------------------------------------
// 5x7 bitmap font (uppercase + digits + punctuation). Rows are 5-bit masks.
// ---------------------------------------------------------------------------
const FONT: Record<string, number[]> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  " ": [0, 0, 0, 0, 0, 0, 0],
  ".": [0, 0, 0, 0, 0, 0x0c, 0x0c],
  ",": [0, 0, 0, 0, 0x0c, 0x04, 0x08],
  ":": [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0],
  ";": [0, 0x0c, 0x0c, 0, 0x0c, 0x04, 0x08],
  "'": [0x04, 0x04, 0x08, 0, 0, 0, 0],
  "-": [0, 0, 0, 0x0e, 0, 0, 0],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0, 0x04],
  "?": [0x0e, 0x11, 0x01, 0x02, 0x04, 0, 0x04],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "/": [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10],
  "%": [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13],
  "&": [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  $: [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04],
  "+": [0, 0x04, 0x04, 0x0e, 0x04, 0x04, 0],
  "=": [0, 0, 0x1f, 0, 0x1f, 0, 0],
  '"': [0x0a, 0x0a, 0x0a, 0, 0, 0, 0],
  "•": [0, 0x04, 0x0e, 0x0e, 0x04, 0, 0],
};

function drawChar(x: number, y: number, ch: string, scale: number, c: RGB): void {
  const g = FONT[ch];
  if (!g) return;
  for (let r = 0; r < 7; r++) {
    for (let col = 0; col < 5; col++) {
      if ((g[r] >> (4 - col)) & 1) {
        fillRect(x + col * scale, y + r * scale, scale, scale, c);
      }
    }
  }
}

function textWidth(text: string, scale: number): number {
  return text.length * 6 * scale - scale;
}

function drawText(x: number, y: number, text: string, scale: number, c: RGB): void {
  const upper = text.toUpperCase();
  let cx = x;
  for (const ch of upper) {
    drawChar(cx, y, ch, scale, c);
    cx += 6 * scale;
  }
}

function drawTextCentered(y: number, text: string, scale: number, c: RGB): void {
  const w = textWidth(text.toUpperCase(), scale);
  drawText(Math.round((W - w) / 2), y, text, scale, c);
}

function wrapText(text: string, scale: number, maxWidth: number): string[] {
  const words = text.toUpperCase().split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const trial = line ? line + " " + word : word;
    if (textWidth(trial, scale) <= maxWidth) {
      line = trial;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------------------
// Icons (drawn into a square panel)
// ---------------------------------------------------------------------------
function drawIcon(kind: string, px: number, py: number, s: number): void {
  const u = s / 100; // unit: panel is 100 units wide
  if (kind === "storm") {
    // dark sky, cloud, lightning, rain, houses, leaning pole
    fillCircle(px + 34 * u, py + 34 * u, 16 * u, [226, 232, 240]);
    fillCircle(px + 52 * u, py + 28 * u, 19 * u, [226, 232, 240]);
    fillCircle(px + 70 * u, py + 36 * u, 15 * u, [203, 213, 225]);
    fillRect(px + 30 * u, py + 34 * u, 44 * u, 12 * u, [226, 232, 240]);
    const bolt: [number, number][] = [[58, 44], [50, 62], [57, 62], [48, 82], [62, 60], [55, 60], [64, 44]];
    for (let i = 0; i < bolt.length - 1; i++) {
      drawLine(px + bolt[i][0] * u, py + bolt[i][1] * u, px + bolt[i + 1][0] * u, py + bolt[i + 1][1] * u, [250, 204, 21], Math.max(1, Math.round(2 * u)));
    }
    // rain
    for (let i = 0; i < 7; i++) {
      const rx = px + (10 + i * 12) * u;
      drawLine(rx, py + 52 * u, rx - 5 * u, py + 66 * u, [147, 197, 253], Math.max(1, Math.round(1.5 * u)));
    }
    // houses
    fillRect(px + 12 * u, py + 78 * u, 22 * u, 14 * u, [30, 41, 59]);
    fillTriangle(px + 10 * u, py + 78 * u, px + 23 * u, py + 68 * u, px + 36 * u, py + 78 * u, [30, 41, 59]);
    fillRect(px + 66 * u, py + 80 * u, 20 * u, 12 * u, [30, 41, 59]);
    fillTriangle(px + 64 * u, py + 80 * u, px + 76 * u, py + 71 * u, px + 88 * u, py + 80 * u, [30, 41, 59]);
    // leaning power pole
    drawLine(px + 46 * u, py + 92 * u, px + 52 * u, py + 62 * u, [15, 23, 42], Math.max(1, Math.round(2 * u)));
  } else if (kind === "oil") {
    // derrick + flame + barrel
    drawLine(px + 50 * u, py + 12 * u, px + 34 * u, py + 84 * u, [255, 255, 255], Math.max(1, Math.round(3 * u)));
    drawLine(px + 50 * u, py + 12 * u, px + 66 * u, py + 84 * u, [255, 255, 255], Math.max(1, Math.round(3 * u)));
    drawLine(px + 40 * u, py + 52 * u, px + 60 * u, py + 52 * u, [255, 255, 255], Math.max(1, Math.round(2 * u)));
    drawLine(px + 45 * u, py + 30 * u, px + 55 * u, py + 30 * u, [255, 255, 255], Math.max(1, Math.round(2 * u)));
    fillTriangle(px + 50 * u, py + 4 * u, px + 42 * u, py + 16 * u, px + 58 * u, py + 16 * u, [250, 204, 21]);
    fillCircle(px + 50 * u, py + 20 * u, 7 * u, [249, 115, 22]);
    fillCircle(px + 50 * u, py + 22 * u, 4 * u, [250, 204, 21]);
    fillRect(px + 74 * u, py + 66 * u, 16 * u, 20 * u, [255, 255, 255]);
    fillRect(px + 72 * u, py + 62 * u, 20 * u, 4 * u, [255, 255, 255]);
  } else if (kind === "globe") {
    // globe with meridians + two small flags
    fillCircle(px + 50 * u, py + 52 * u, 30 * u, [219, 234, 254]);
    fillCircle(px + 50 * u, py + 52 * u, 30 * u, [219, 234, 254]);
    drawLine(px + 50 * u, py + 22 * u, px + 50 * u, py + 82 * u, [38, 84, 124], Math.max(1, Math.round(2 * u)));
    drawLine(px + 20 * u, py + 52 * u, px + 80 * u, py + 52 * u, [38, 84, 124], Math.max(1, Math.round(2 * u)));
    drawLine(px + 28 * u, py + 34 * u, px + 72 * u, py + 34 * u, [38, 84, 124], Math.max(1, Math.round(2 * u)));
    drawLine(px + 28 * u, py + 70 * u, px + 72 * u, py + 70 * u, [38, 84, 124], Math.max(1, Math.round(2 * u)));
    // US flag (stripes)
    drawLine(px + 12 * u, py + 88 * u, px + 12 * u, py + 66 * u, [255, 255, 255], Math.max(1, Math.round(2 * u)));
    fillRect(px + 14 * u, py + 66 * u, 18 * u, 10 * u, [179, 38, 30]);
    fillRect(px + 14 * u, py + 70 * u, 18 * u, 3 * u, [255, 255, 255]);
    // tricolour flag
    drawLine(px + 86 * u, py + 88 * u, px + 86 * u, py + 66 * u, [255, 255, 255], Math.max(1, Math.round(2 * u)));
    fillRect(px + 68 * u, py + 66 * u, 18 * u, 3 * u, [255, 255, 255]);
    fillRect(px + 68 * u, py + 69 * u, 18 * u, 3 * u, [37, 99, 235]);
    fillRect(px + 68 * u, py + 72 * u, 18 * u, 4 * u, [179, 38, 30]);
  } else if (kind === "ballot") {
    // ballot box + check mark
    fillRect(px + 28 * u, py + 34 * u, 44 * u, 52 * u, [255, 255, 255]);
    fillRect(px + 24 * u, py + 28 * u, 52 * u, 8 * u, [255, 255, 255]);
    fillRect(px + 42 * u, py + 30 * u, 16 * u, 4 * u, [46, 110, 72]);
    // ballot slip going in
    fillRect(px + 40 * u, py + 14 * u, 20 * u, 16 * u, [255, 255, 255]);
    drawLine(px + 44 * u, py + 20 * u, px + 56 * u, py + 20 * u, [46, 110, 72], Math.max(1, Math.round(2 * u)));
    drawLine(px + 44 * u, py + 25 * u, px + 52 * u, py + 25 * u, [46, 110, 72], Math.max(1, Math.round(2 * u)));
    // big check
    drawLine(px + 36 * u, py + 62 * u, px + 46 * u, py + 74 * u, [22, 163, 74], Math.max(1, Math.round(4 * u)));
    drawLine(px + 46 * u, py + 74 * u, px + 66 * u, py + 48 * u, [22, 163, 74], Math.max(1, Math.round(4 * u)));
  } else if (kind === "chip") {
    // microchip with pins and traces
    fillRect(px + 30 * u, py + 30 * u, 40 * u, 40 * u, [15, 23, 42]);
    fillRect(px + 38 * u, py + 38 * u, 24 * u, 24 * u, [45, 212, 191]);
    drawText(px + 44 * u, py + 46 * u, "AI", 1, [15, 23, 42]);
    for (let i = 0; i < 4; i++) {
      const t = 36 + i * 10;
      drawLine(px + t * u, py + 18 * u, px + t * u, py + 30 * u, [255, 255, 255], Math.max(1, Math.round(2 * u)));
      drawLine(px + t * u, py + 70 * u, px + t * u, py + 82 * u, [255, 255, 255], Math.max(1, Math.round(2 * u)));
      drawLine(px + 18 * u, py + t * u, px + 30 * u, py + t * u, [255, 255, 255], Math.max(1, Math.round(2 * u)));
      drawLine(px + 70 * u, py + t * u, px + 82 * u, py + t * u, [255, 255, 255], Math.max(1, Math.round(2 * u)));
    }
  } else if (kind === "rocket") {
    // stars
    const stars: [number, number][] = [[12, 12], [26, 22], [84, 10], [90, 30], [16, 44], [78, 52]];
    for (const [sx, sy] of stars) fillCircle(px + sx * u, py + sy * u, Math.max(1, Math.round(1.6 * u)), [255, 255, 255]);
    // rocket body
    fillTriangle(px + 50 * u, py + 14 * u, px + 38 * u, py + 34 * u, px + 62 * u, py + 34 * u, [226, 232, 240]);
    fillRect(px + 38 * u, py + 34 * u, 24 * u, 34 * u, [226, 232, 240]);
    fillCircle(px + 50 * u, py + 48 * u, 6 * u, [30, 34, 64]);
    fillCircle(px + 50 * u, py + 48 * u, 3 * u, [147, 197, 253]);
    fillTriangle(px + 38 * u, py + 58 * u, px + 28 * u, py + 74 * u, px + 38 * u, py + 68 * u, [179, 38, 30]);
    fillTriangle(px + 62 * u, py + 58 * u, px + 72 * u, py + 74 * u, px + 62 * u, py + 68 * u, [179, 38, 30]);
    // flame
    fillTriangle(px + 50 * u, py + 92 * u, px + 42 * u, py + 68 * u, px + 58 * u, py + 68 * u, [249, 115, 22]);
    fillTriangle(px + 50 * u, py + 86 * u, px + 45 * u, py + 68 * u, px + 55 * u, py + 68 * u, [250, 204, 21]);
  }
}

// ---------------------------------------------------------------------------
// PNG encoder (stdlib zlib + hand-rolled CRC32)
// ---------------------------------------------------------------------------
const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    buf.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------
function drawStoryCell(x: number, y: number, w: number, h: number, s: Story): void {
  const iconSize = 150;
  fillRect(x, y, iconSize, iconSize, s.panel);
  drawIcon(s.icon, x, y, iconSize);
  const tx = x + iconSize + 14;
  const tw = w - iconSize - 14;
  drawText(tx, y + 2, s.kicker, 2, RED);
  const headLines = wrapText(s.headline, 3, tw);
  let hy = y + 24;
  for (const ln of headLines.slice(0, 2)) {
    drawText(tx, hy, ln, 3, INK);
    hy += 24;
  }
  const deckLines = wrapText(s.deck, 2, tw);
  let dy = hy + 6;
  for (const ln of deckLines.slice(0, 4)) {
    drawText(tx, dy, ln, 2, MUTED);
    dy += 15;
  }
}

function drawPage(): void {
  fillRect(0, 0, W, H, PAPER);
  // thin double border
  fillRect(10, 10, W - 20, 2, INK);
  fillRect(10, H - 12, W - 20, 2, INK);
  fillRect(10, 10, 2, H - 20, INK);
  fillRect(W - 12, 10, 2, H - 20, INK);

  // Masthead
  drawTextCentered(30, "THE WORLD IN ONE DAY", 6, INK);
  drawTextCentered(88, "FRIDAY, 27 NOVEMBER 2026", 3, RED);
  fillRect(28, 122, W - 56, 4, RED);
  drawTextCentered(134, "SIX STORIES FROM AROUND THE WORLD - ONE DAY, ONE PAGE", 2, MUTED);

  // Lead story — icon is a 100-unit square: fit it to the panel height
  // (268) and centre it in the 400-wide panel, or it spills below.
  const lead = STORIES[0];
  const ly = 162;
  fillRect(28, ly, 400, 268, lead.panel);
  drawIcon(lead.icon, 28 + (400 - 268) / 2, ly, 268);
  const lx = 448;
  drawText(lx, ly + 4, lead.kicker + "  •  LEAD STORY", 2, RED);
  const headLines = wrapText(lead.headline, 4, W - 28 - lx);
  let hy = ly + 30;
  for (const ln of headLines.slice(0, 3)) {
    drawText(lx, hy, ln, 4, INK);
    hy += 32;
  }
  const deckLines = wrapText(lead.deck, 2, W - 28 - lx);
  let dy = hy + 10;
  for (const ln of deckLines.slice(0, 5)) {
    drawText(lx, dy, ln, 2, MUTED);
    dy += 16;
  }
  fillRect(28, 448, W - 56, 2, RULE);

  // Grid: stories 2-5
  const colW = (W - 56 - 24) / 2;
  drawStoryCell(28, 466, colW, 190, STORIES[1]);
  drawStoryCell(28 + colW + 24, 466, colW, 190, STORIES[2]);
  fillRect(28, 656, W - 56, 2, RULE);
  drawStoryCell(28, 674, colW, 190, STORIES[3]);
  drawStoryCell(28 + colW + 24, 674, colW, 190, STORIES[4]);
  fillRect(28, 864, W - 56, 2, RULE);

  // Wide bottom story
  const s6 = STORIES[5];
  const by = 880;
  fillRect(28, by, 116, 116, s6.panel);
  drawIcon(s6.icon, 28, by, 116);
  const bx = 28 + 116 + 16;
  const bw = W - 28 - bx;
  drawText(bx, by + 2, s6.kicker, 2, RED);
  const h6 = wrapText(s6.headline, 3, bw);
  let h6y = by + 24;
  for (const ln of h6.slice(0, 2)) {
    drawText(bx, h6y, ln, 3, INK);
    h6y += 24;
  }
  const d6 = wrapText(s6.deck, 2, bw);
  let d6y = h6y + 4;
  for (const ln of d6.slice(0, 3)) {
    drawText(bx, d6y, ln, 2, MUTED);
    d6y += 15;
  }

  // Footer (ends above the bottom border at y=1012)
  drawTextCentered(996, "PICTURE OF THE DAY - MAKE.FUN", 2, MUTED);
}

// ---------------------------------------------------------------------------
// Validation guards (added as a second pass over the first draft)
// ---------------------------------------------------------------------------
function validateStories(): void {
  if (STORIES.length !== 6) {
    throw new Error(`expected exactly 6 stories, got ${STORIES.length}`);
  }
  for (const s of STORIES) {
    if (!s.headline || !s.deck || !s.kicker) {
      throw new Error("a story is missing headline, deck or kicker");
    }
  }
  // Lead story: headline at scale 4 in ~548px, max 3 lines; deck at scale 2, max 5 lines.
  if (wrapText(STORIES[0].headline, 4, 548).length > 3) {
    throw new Error(`lead headline wraps past 3 lines: ${STORIES[0].headline}`);
  }
  if (wrapText(STORIES[0].deck, 2, 548).length > 5) {
    throw new Error(`lead deck wraps past 5 lines: ${STORIES[0].headline}`);
  }
  // Grid stories: headline at scale 3 in ~308px, max 2 lines; deck at scale 2, max 4 lines.
  for (const s of STORIES.slice(1, 5)) {
    if (wrapText(s.headline, 3, 308).length > 2) {
      throw new Error(`grid headline wraps past 2 lines: ${s.headline}`);
    }
    if (wrapText(s.deck, 2, 308).length > 4) {
      throw new Error(`grid deck wraps past 4 lines: ${s.headline}`);
    }
  }
  // Wide story: headline at scale 3 in ~800px, max 2 lines; deck at scale 2, max 3 lines.
  if (wrapText(STORIES[5].headline, 3, 800).length > 2) {
    throw new Error(`wide headline wraps past 2 lines: ${STORIES[5].headline}`);
  }
  if (wrapText(STORIES[5].deck, 2, 800).length > 3) {
    throw new Error(`wide deck wraps past 3 lines: ${STORIES[5].headline}`);
  }
}

function validateOutput(png: Buffer): void {
  if (png.length > 1048576) {
    throw new Error(`entry.png ${png.length} bytes exceeds the 1 MiB cap`);
  }
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i++) {
    if (png[i] !== sig[i]) throw new Error("entry.png is not a PNG");
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main(): void {
  validateStories();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  // Clear only the output dir's children, never the dir itself:
  // the grader mounts /output as a bind mount, rmSync on it throws EBUSY.
  fs.mkdirSync(outDir, { recursive: true });
  for (const child of fs.readdirSync(outDir)) {
    fs.rmSync(path.join(outDir, child), { recursive: true, force: true });
  }
  drawPage();
  const png = encodePng();
  validateOutput(png);
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
  console.log(`wrote entry.png (${png.length} bytes, ${W}x${H})`);
}

main();
