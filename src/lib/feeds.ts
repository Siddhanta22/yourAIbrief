import Parser from 'rss-parser';

export interface FeedItem {
  title: string;
  url: string;
  summary: string;
  publishedAt: Date;
  image: string | undefined;
}

type MediaField = { $?: { url?: string; medium?: string; type?: string } };
type RawItem = {
  title?: string;
  link?: string;
  isoDate?: string;
  description?: string;
  summary?: string;
  content?: string;
  'content:encoded'?: string;
  enclosure?: { url?: string; type?: string };
  mediaContent?: MediaField;
  mediaThumbnail?: MediaField;
  categories?: Category[];
  tags?: Category[];
};

// Posts an outlet itself tags as paid for: never news, whatever they say.
const PAID = /\b(?:sponsored|partner content|paid post|advertorial|brand ?studio)\b/i;
// RSS gives a category as text; Atom as a term attribute.
type Category = string | { _?: string; $?: { term?: string } };
const categoryText = (c: Category) => (typeof c === 'string' ? c : c._ ?? c.$?.term ?? '');
const isPaid = (raw: RawItem) => [...(raw.categories ?? []), ...(raw.tags ?? [])].some((c) => PAID.test(categoryText(c)));

const parser: Parser<object, RawItem> = new Parser({
  customFields: {
    item: [
      ['description', 'description'],
      ['summary', 'summary'],
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
      ['category', 'tags', { keepArray: true }], // Atom categories, which rss-parser otherwise drops
    ],
  },
});

export const SUMMARY_MAX = 300;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

// Block-level tags separate words; inline ones (<b>, <a>, <em>…) sit inside a sentence.
const BLOCK_TAG = /<\/?(?:p|br|div|li|ul|ol|h[1-6]|figure|figcaption|img|blockquote|tr|td|table|hr)\b[^>]*>/gi;

export function toPlainText(html: string): string {
  return decodeEntities(html.replace(BLOCK_TAG, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : max)}…`;
}

function firstImgSrc(html: string | undefined): string | undefined {
  return html?.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i)?.[1];
}

function isImage(media: MediaField | undefined): boolean {
  const attrs = media?.$;
  if (!attrs?.url) return false;
  return !attrs.medium || attrs.medium === 'image' || (attrs.type ?? '').startsWith('image/');
}

function imageOf(item: RawItem): string | undefined {
  if (isImage(item.mediaContent)) return item.mediaContent!.$!.url;
  if (item.mediaThumbnail?.$?.url) return item.mediaThumbnail.$.url;
  if (item.enclosure?.url && (item.enclosure.type ?? '').startsWith('image/')) return item.enclosure.url;
  return firstImgSrc(item['content:encoded']) ?? firstImgSrc(item.content) ?? firstImgSrc(item.description) ?? firstImgSrc(item.summary);
}

function absolute(url: string | undefined, base: string): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(decodeEntities(url), base).toString();
  } catch {
    return undefined;
  }
}

// RSS 2.0 or Atom XML → items with a title, link and date. Summaries are plain
// text; images come from media tags, an image enclosure, or the first <img>.
export async function parseFeed(xml: string): Promise<FeedItem[]> {
  const feed = await parser.parseString(xml);
  const items: FeedItem[] = [];
  for (const raw of feed.items) {
    const url = raw.link?.trim();
    const publishedAt = raw.isoDate ? new Date(raw.isoDate) : undefined;
    if (!raw.title || !url || !publishedAt || Number.isNaN(publishedAt.getTime()) || isPaid(raw)) continue;
    items.push({
      title: toPlainText(raw.title),
      url,
      summary: truncate(toPlainText(raw.description ?? raw.summary ?? raw.content ?? ''), SUMMARY_MAX),
      publishedAt,
      image: absolute(imageOf(raw), url),
    });
  }
  return items;
}
