import type { Metadata } from 'next';
import JsonLd from '@/components/JsonLd';
import { pageMetadata } from '@/lib/seo';
import { pageSchema } from '@/lib/structuredData';
import PageHeader from '@/components/PageHeader';
import PortfolioGallery from '@/components/PortfolioGallery';
import { fetchPortfolioFrames, NO_FRAMES } from '@/lib/portfolio';
import { loadPortfolioEntries } from '@/lib/portfolioEntries';
import { createPublicSupabase } from '@/lib/supabasePublic';

const TITLE = 'Portfolio | Belise Beauty Opwijk';
const DESCRIPTION =
  'Recent werk van Belise in Opwijk: gelnagels, nail art en haarverzorging, te filteren op stijl zoals French of chroom.';

const PATH = '/portfolio';
const TYPE = 'CollectionPage';

export const metadata: Metadata = pageMetadata(PATH, TITLE, DESCRIPTION);

// Nieuwe foto's uit /admin verschijnen binnen een minuut.
export const revalidate = 60;

export default async function PortfolioPage() {
  const client = createPublicSupabase();
  const [entries, frames] = await Promise.all([
    loadPortfolioEntries(client),
    client ? fetchPortfolioFrames(client) : NO_FRAMES,
  ]);

  return (
    <main className="flex-1">
      <JsonLd data={pageSchema({ path: PATH, name: TITLE, description: DESCRIPTION, type: TYPE })} />
      <section className="mx-auto max-w-7xl px-6 pb-20 pt-12 lg:px-8 lg:pb-24 lg:pt-16">
        <PageHeader
          eyebrow="Portfolio"
          title={
            <>
              Werk met <span className="text-accent">aandacht</span> voor detail
            </>
          }
        >
          <p>Tik op een foto om ze groot te zien. Met &quot;Boek iets als dit&quot; gaat ze als voorbeeld mee.</p>
        </PageHeader>

        <PortfolioGallery entries={entries} frames={frames} />
      </section>
    </main>
  );
}
