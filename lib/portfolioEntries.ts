import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { fetchPortfolio, type PortfolioEntry } from '@/lib/portfolio';
import { loadCutouts, loadHairCutouts, type Cutout } from '@/lib/showcase';

/**
 * Beschrijving bij de vaste nagelsets, in de volgorde van de bestanden in showcase_cutouts.
 * Klopt het aantal niet meer, dan valt alles terug op de neutrale naam uit lib/showcase.ts.
 */
const NAIL_SETS: readonly { title: string; tags: string[] }[] = [
  { title: 'Rood met witte stippen', tags: ['nail art'] },
  { title: 'Pruim met glitteraccent', tags: ['glitter'] },
  { title: 'Bordeaux french', tags: ['french'] },
  { title: 'Roze met sneeuwvlokken', tags: ['nail art', 'french'] },
  { title: 'Oudroze met glitter', tags: ['glitter'] },
  { title: 'Nude met zilveraccent', tags: ['glitter', 'nail art'] },
  { title: 'Bordeaux french met stippen', tags: ['french', 'nail art'] },
  { title: 'Donker bordeaux', tags: ['effen'] },
  { title: 'Naturel nude', tags: ['effen'] },
  { title: 'Wit met blauwe bloemblaadjes', tags: ['nail art'] },
  { title: 'Bruine french met goud', tags: ['french', 'glitter'] },
  { title: 'Lichtblauw met bloemtakjes', tags: ['nail art'] },
  { title: 'Felroze met glitter', tags: ['glitter'] },
  { title: 'Roze en oranje met bloem', tags: ['nail art', 'french'] },
  { title: 'Kobaltblauwe french', tags: ['french'] },
  { title: 'Rode french met hartjes', tags: ['french', 'nail art'] },
  { title: 'Bruin met cat eye', tags: ['cat eye'] },
  { title: 'Zwarte french met strik', tags: ['french', 'nail art'] },
];

/** Volgorde waarin de vaste sets op de homepage komen: afwisselend van kleur en stijl. */
const HOME_NAIL_ORDER = [11, 16, 15, 1] as const;

function toEntries(
  categoryId: PortfolioEntry['categoryId'],
  cutouts: readonly Cutout[],
  details: readonly { title: string; tags: string[] }[] = [],
): PortfolioEntry[] {
  const known = details.length === cutouts.length;
  return cutouts.map((cutout, index) => ({
    id: `${categoryId}-${index + 1}`,
    categoryId,
    src: cutout.src,
    title: known ? details[index].title : cutout.name,
    tags: known ? details[index].tags : [],
    cutout: true,
  }));
}

/**
 * Alle portfoliofoto's. Zolang een categorie nog geen foto's uit /admin heeft,
 * tonen we de vaste uitgeknipte foto's.
 */
export async function loadPortfolioEntries(
  client: SupabaseClient<Database> | null,
): Promise<PortfolioEntry[]> {
  const entries = client ? await fetchPortfolio(client) : [];
  const has = (id: PortfolioEntry['categoryId']) => entries.some((entry) => entry.categoryId === id);
  return [
    ...entries,
    ...(has('nails') ? [] : toEntries('nails', loadCutouts(), NAIL_SETS)),
    ...(has('hair') ? [] : toEntries('hair', loadHairCutouts())),
  ];
}

/** Vijf foto's voor de homepage: vier nagelsets en één haarstyling, aangevuld als er te weinig zijn. */
export function pickHomeWork(entries: readonly PortfolioEntry[]): PortfolioEntry[] {
  const nails = entries.filter((entry) => entry.categoryId === 'nails');
  const hair = entries.filter((entry) => entry.categoryId === 'hair');
  const builtIn = nails.length === NAIL_SETS.length && nails.every((entry) => entry.src.startsWith('/'));
  const chosenNails = builtIn ? HOME_NAIL_ORDER.map((index) => nails[index]) : nails.slice(0, 4);
  const picked = [...chosenNails.slice(0, 3), ...hair.slice(1, 2), ...chosenNails.slice(3)];
  const rest = entries.filter((entry) => !picked.includes(entry));
  return [...picked, ...rest].slice(0, 5);
}
