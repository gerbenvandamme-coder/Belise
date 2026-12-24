import { supabase } from '@/lib/supabase';

export const BOOKING_BUCKET = 'booking-references';
export const SIGNED_URL_TTL_SECONDS = 3600;

const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_IMAGE_EDGE_PX = 1200;
/** Portfoliofoto's staan hoogstens zo'n 320 px breed op het scherm; 1000 px blijft scherp op elke gsm. */
export const PORTFOLIO_EDGE_PX = 1000;
/** PNG (enkel in browsers zonder WebP-export, zoals Safari) is veel zwaarder: daarom kleiner. */
const PNG_EDGE_PX = 800;
const LOSSY_QUALITY = 0.85;
const ACCEPTED_MIME_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID_PATTERN = new RegExp(`^${UUID}$`, 'i');
const REFERENCE_PATH_PATTERN = new RegExp(`^${UUID}/${UUID}/(?:${UUID}|now|inspiration)\\.(webp|jpg)$`, 'i');

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Afbeelding kon niet worden gelezen.'));
    image.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, LOSSY_QUALITY));
}

/**
 * Verkleint de afbeelding (standaard max. 1200px op de lange zijde) en codeert die als WebP.
 * Browsers die geen WebP kunnen schrijven, vallen terug op JPEG.
 * Alles gebeurt lokaal in de browser; het bestand verlaat het apparaat pas bij de upload.
 */
export async function compressImage(file: File, options: { keepAlpha?: boolean; maxEdge?: number } = {}): Promise<Blob> {
  if (!ACCEPTED_MIME_TYPES.includes(file.type)) {
    throw new Error('Alleen JPEG, PNG of WebP zijn toegestaan.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Het bestand is groter dan 15 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const longestEdge = Math.max(image.naturalWidth, image.naturalHeight);
    if (longestEdge === 0) {
      throw new Error('Afbeelding kon niet worden gelezen.');
    }

    const draw = (maxEdge: number) => {
      const scale = Math.min(1, maxEdge / longestEdge);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);

      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('Afbeelding kon niet worden verwerkt.');
      }
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas;
    };
    const maxEdge = options.maxEdge ?? MAX_IMAGE_EDGE_PX;
    const canvas = draw(maxEdge);

    const webp = await canvasToBlob(canvas, 'image/webp');
    if (webp && webp.type === 'image/webp') {
      return webp;
    }

    // JPEG kent geen transparantie: bij een uitgeknipte foto wijken we uit naar PNG.
    if (options.keepAlpha) {
      const png = await canvasToBlob(draw(Math.min(maxEdge, PNG_EDGE_PX)), 'image/png');
      if (png && png.type === 'image/png') return png;
    }

    const jpeg = await canvasToBlob(canvas, 'image/jpeg');
    if (!jpeg) {
      throw new Error('Afbeelding kon niet worden verwerkt.');
    }
    return jpeg;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Controleert of een PNG of WebP echte transparantie bevat (een uitgeknipte foto).
 * Leest een verkleinde kopie lokaal in de browser; de foto verlaat het apparaat niet.
 */
export async function hasTransparency(file: File): Promise<boolean> {
  if (file.type !== 'image/png' && file.type !== 'image/webp') return false;
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    if (longest === 0) return false;
    const scale = Math.min(1, 160 / longest);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return false;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let transparent = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 250) transparent += 1;
    }
    // Minstens 2% van de pixels doorzichtig: een los uitgeknipt object, geen toevallige rand.
    return transparent / (data.length / 4) >= 0.02;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Comprimeert en uploadt een referentiefoto naar {user_id}/{booking_id}/{uuid}.webp|jpg.
 * De bestandsnaam komt niet van de gebruiker, zodat er geen pad-injectie mogelijk is.
 */
export async function uploadBookingReference(params: {
  userId: string;
  bookingId: string;
  /** Vast bestandsnaam (now.webp of inspiration.webp), zoals create_booking die verwacht. */
  kind?: 'now' | 'inspiration';
  file: File;
}): Promise<string> {
  const { userId, bookingId, file, kind } = params;
  if (!UUID_PATTERN.test(userId) || !UUID_PATTERN.test(bookingId)) {
    throw new Error('Ongeldige gebruiker of boeking.');
  }

  const blob = await compressImage(file);
  const extension = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const path = kind
    ? `${userId}/${bookingId}/${kind}.webp`
    : `${userId}/${bookingId}/${crypto.randomUUID()}.${extension}`;

  const { error } = await supabase.storage
    .from(BOOKING_BUCKET)
    .upload(path, blob, { contentType: blob.type, upsert: false });

  if (error) {
    throw new Error('Upload mislukt. Probeer het opnieuw.');
  }
  return path;
}

/** Ruimt net geüploade foto's op als de boeking zelf niet lukte. Een fout hier hindert de klant niet. */
export async function removeBookingReferences(paths: readonly (string | null)[]): Promise<void> {
  const existing = paths.filter((path): path is string => Boolean(path));
  if (existing.length === 0) return;
  await supabase.storage.from(BOOKING_BUCKET).remove(existing).catch(() => undefined);
}

/** Geeft een tijdelijke link (1 uur) voor een foto in de privé-bucket. */
export async function getSignedReferenceUrl(path: string): Promise<string> {
  if (!REFERENCE_PATH_PATTERN.test(path)) {
    throw new Error('Ongeldig bestandspad.');
  }

  const { data, error } = await supabase.storage
    .from(BOOKING_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

  if (error || !data) {
    throw new Error('Foto kon niet worden geladen.');
  }
  return data.signedUrl;
}