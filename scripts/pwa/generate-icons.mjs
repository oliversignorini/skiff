// Generates the PWA icons as plain PNGs (no image dependency): the brand
// colour with a white "page" glyph. `pnpm icons:generate`; output is committed.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'

const BRAND = [0x1a, 0x6b, 0x8a]
const WHITE = [0xff, 0xff, 0xff]
const OUT = join(import.meta.dirname, '../../public/icons')

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

/** `glyph` is the fraction of the canvas the page glyph spans; maskable icons
 * keep it inside the 80% safe zone. */
function png(size, glyph) {
  const w = Math.round(size * glyph * 0.72)
  const h = Math.round(size * glyph)
  const x0 = Math.round((size - w) / 2)
  const y0 = Math.round((size - h) / 2)
  const lineH = Math.max(2, Math.round(size * 0.035))
  const raw = Buffer.alloc((size * 3 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const inPage = x >= x0 && x < x0 + w && y >= y0 && y < y0 + h
      // Three "text" lines cut out of the page in the brand colour.
      const rel = y - (y0 + Math.round(h * 0.22))
      const inLine =
        inPage &&
        [0, 1, 2].some((i) => {
          const top = i * Math.round(h * 0.22)
          return rel >= top && rel < top + lineH && x > x0 + w * 0.15 && x < x0 + w * 0.85
        })
      const [r, g, b] = inPage && !inLine ? WHITE : BRAND
      const o = y * (size * 3 + 1) + 1 + x * 3
      raw[o] = r
      raw[o + 1] = g
      raw[o + 2] = b
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // truecolour
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

mkdirSync(OUT, { recursive: true })
const icons = [
  ['icon-192.png', 192, 0.62],
  ['icon-512.png', 512, 0.62],
  ['maskable-512.png', 512, 0.5],
  ['apple-touch-icon.png', 180, 0.62],
]
for (const [name, size, glyph] of icons) writeFileSync(join(OUT, name), png(size, glyph))
console.log(`icons: wrote ${icons.length} files to public/icons`)
