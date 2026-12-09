import { CARD_SIZE, siteCardImage } from '@/components/share/cards';

// The picture shown under a link to the site, for every page without its own.
export const alt = 'YourAIbrief: the AI news worth knowing, before your coffee cools.';
export const size = CARD_SIZE;
export const contentType = 'image/png';

export default function OpengraphImage() {
  return siteCardImage();
}
