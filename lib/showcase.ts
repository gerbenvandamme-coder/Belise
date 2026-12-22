import { readdirSync } from 'node:fs';
import path from 'node:path';

/** Uitgeknipte PNG's in public/assets/<map>/, gelezen tijdens de build. */
export type Cutout = { src: string; name: string };

function readCutouts(folder: string, nameFor: (file: string, index: number) => string): Cutout[] {
  let files: string[];
  try {
    files = readdirSync(path.join(process.cwd(), 'public', 'assets', folder));
  } catch {
    return [];
  }
  return files
    .filter((file) => file.toLowerCase().endsWith('.png'))
    .sort((a, b) => a.localeCompare(b, 'nl', { numeric: true }))
    .map((file, index) => ({
      src: `/assets/${folder}/${encodeURIComponent(file)}`,
      name: nameFor(file, index),
    }));
}

/** Nagelsets in public/assets/showcase_cutouts/. */
export function loadCutouts(): Cutout[] {
  return readCutouts('showcase_cutouts', (_, index) => `Set ${String(index + 1).padStart(2, '0')}`);
}

/** Titels voor de haarfoto's; onbekende bestanden krijgen een titel uit de bestandsnaam. */
const HAIR_TITLES: Record<string, string> = {
  'haar-01-bob-balayage.png': 'Laagjesbob met highlights',
  'haar-02-volume-brushing.png': 'Brushing met volume',
  'haar-03-krullen.png': 'Korte krullen',
};

/** Haarstylings in public/assets/hair_cutouts/ (bv. haar-04-opsteek.png → "Opsteek"). */
export function loadHairCutouts(): Cutout[] {
  return readCutouts('hair_cutouts', (file) => {
    if (HAIR_TITLES[file]) return HAIR_TITLES[file];
    const words = file.replace(/\.png$/i, '').replace(/^haar-\d+-/i, '').replace(/[-_]+/g, ' ').trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Haarstyling';
  });
}
