import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const svgPath = path.join(rootDir, 'electron', 'assets', 'app-icon.svg');
const outputDir = path.join(rootDir, 'electron', 'icons');
const pngPath = path.join(outputDir, 'icon.png');
const icoPath = path.join(outputDir, 'icon.ico');

await fs.mkdir(outputDir, { recursive: true });

const svgBuffer = await fs.readFile(svgPath);

await sharp(svgBuffer)
  .resize(512, 512)
  .png()
  .toFile(pngPath);

const icoBuffer = await pngToIco([
  await sharp(svgBuffer).resize(256, 256).png().toBuffer(),
  await sharp(svgBuffer).resize(128, 128).png().toBuffer(),
  await sharp(svgBuffer).resize(64, 64).png().toBuffer(),
  await sharp(svgBuffer).resize(48, 48).png().toBuffer(),
  await sharp(svgBuffer).resize(32, 32).png().toBuffer(),
  await sharp(svgBuffer).resize(16, 16).png().toBuffer()
]);

await fs.writeFile(icoPath, icoBuffer);

console.log(`Generated desktop icons:\n- ${pngPath}\n- ${icoPath}`);
