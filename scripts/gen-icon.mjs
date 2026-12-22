// Generates the SPATE app icon (tide waves over a sand chevron) into
// build/icon.png and build/icons/<size>.png. Run with: npm run gen:icon.
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="1024" height="1024">
  <defs>
    <linearGradient id="bg" x1="8" y1="6" x2="56" y2="60" gradientUnits="userSpaceOnUse">
      <stop stop-color="#2FD3BE"/>
      <stop offset="0.55" stop-color="#0E8985"/>
      <stop offset="1" stop-color="#06333F"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="17" fill="url(#bg)"/>
  <path d="M15 22.5c5.2-5 10.4 5 17.4 1.5 4.5-2.3 8.2-3.1 13.6-.9"
        fill="none" stroke="#F8FFFC" stroke-width="5" stroke-linecap="round"/>
  <path d="M18 33c4.6-4 9.2 4 15.2 1 4-2 7.4-2.6 11.8-.7"
        fill="none" stroke="#F8FFFC" stroke-opacity="0.55" stroke-width="5" stroke-linecap="round"/>
  <path d="M23.5 42.5 32 51l8.5-8.5"
        fill="none" stroke="#F4D7A0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`

const sizes = [16, 32, 48, 64, 128, 256, 512, 1024]

mkdirSync(join(root, 'build', 'icons'), { recursive: true })
for (const size of sizes) {
  const png = await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer()
  await sharp(png).toFile(join(root, 'build', 'icons', `${size}x${size}.png`))
  if (size === 512) await sharp(png).toFile(join(root, 'build', 'icon.png'))
}

console.log('Icons generated into build/')
