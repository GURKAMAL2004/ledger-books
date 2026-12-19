/* Generates build/icon.png with no image libraries.
   The mark is an accounting total: three entry rules over a red double rule. */
const zlib = require("zlib");
const fs = require("fs");
const path = require("path");

const SIZE = 512;

const INK = [0x15, 0x17, 0x1c, 0xff];
const PAPER = [0xec, 0xee, 0xf0, 0xff];
const RED = [0xc2, 0x36, 0x2b, 0xff];

const px = new Uint8Array(SIZE * SIZE * 4);

function fill(color) {
  for (let i = 0; i < SIZE * SIZE; i++) {
    px[i * 4] = color[0];
    px[i * 4 + 1] = color[1];
    px[i * 4 + 2] = color[2];
    px[i * 4 + 3] = color[3];
  }
}

function rect(x, y, w, h, color) {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(SIZE, Math.round(x + w));
  const y1 = Math.min(SIZE, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * SIZE + xx) * 4;
      px[i] = color[0];
      px[i + 1] = color[1];
      px[i + 2] = color[2];
      px[i + 3] = color[3];
    }
  }
}

const u = SIZE / 512; // design units

fill(INK);

// three entry rules, decreasing width — the figures being added
rect(96 * u, 146 * u, 320 * u, 34 * u, PAPER);
rect(96 * u, 212 * u, 236 * u, 34 * u, PAPER);
rect(96 * u, 278 * u, 288 * u, 34 * u, PAPER);

// the double rule beneath a total
rect(96 * u, 362 * u, 320 * u, 22 * u, RED);
rect(96 * u, 404 * u, 320 * u, 22 * u, RED);

/* ---- PNG encode ---- */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;  // bit depth
ihdr[9] = 6;  // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

// raw scanlines, filter byte 0 on each
const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  Buffer.from(px.buffer, y * SIZE * 4, SIZE * 4).copy(raw, y * (SIZE * 4 + 1) + 1);
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0))
]);

const out = path.join(__dirname, "..", "build", "icon.png");
fs.writeFileSync(out, png);
console.log("wrote " + out + " (" + SIZE + "x" + SIZE + ", " + png.length + " bytes)");
