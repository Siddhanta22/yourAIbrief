import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import type { ReactNode } from 'react';
import { headlineSize } from '@/core/shareCard';

// The share cards: the picture a chat or social app shows under a link to the
// site. Drawn in the day edition's newsprint colours (an image cannot follow
// night mode), with the site's own faces. The colours repeat the :root tokens
// in globals.css, which an image cannot read.

export const CARD_SIZE = { width: 1200, height: 630 };

const paper = '#f5f0e3';
const ink = '#16130e';
const ink2 = '#3b362c';
const muted = '#5f584a';
const accent = '#a3261b';

// Satori lays fragments out in a row, so each card's content is one column.
const column = { display: 'flex', flexDirection: 'column', flexGrow: 1 } as const;

const font = (file: string) => readFile(join(process.cwd(), 'src/assets/fonts', file));

async function cardFonts() {
  const [fraunces, newsreader, inter] = await Promise.all([font('Fraunces-Bold.ttf'), font('Newsreader-Regular.ttf'), font('Inter-Medium.ttf')]);
  return [
    { name: 'Fraunces', data: fraunces, weight: 700 as const, style: 'normal' as const },
    { name: 'Newsreader', data: newsreader, weight: 400 as const, style: 'normal' as const },
    { name: 'Inter', data: inter, weight: 500 as const, style: 'normal' as const },
  ];
}

// The page: paper, the nameplate over a double rule, then the card's own content.
async function card(children: ReactNode, nameplateSize = 52) {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: paper, color: ink, padding: '60px 80px 56px', fontFamily: 'Inter' }}>
        <div style={{ display: 'flex', fontFamily: 'Fraunces', fontWeight: 700, fontSize: nameplateSize, letterSpacing: -1, lineHeight: 1 }}>YourAIbrief</div>
        <div style={{ display: 'flex', height: 4, background: ink, marginTop: 22 }} />
        <div style={{ display: 'flex', height: 1, background: ink, marginTop: 4 }} />
        {children}
      </div>
    ),
    { ...CARD_SIZE, fonts: await cardFonts() }
  );
}

const footer = (left: ReactNode) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 'auto' }}>
    <div style={{ display: 'flex', fontFamily: 'Newsreader', fontSize: 34, color: muted }}>{left}</div>
    <div style={{ display: 'flex', fontSize: 28, color: accent }}>youraibrief.com</div>
  </div>
);

// A day's edition as a front page: the date, The Big One, how many more stories.
export function dayCardImage({ date, headline, more }: { date: string; headline: string; more: string }) {
  const size = headlineSize(headline);
  const lines = size >= 84 ? 3 : 4;
  return card(
    <div style={column}>
      <div style={{ display: 'flex', fontSize: 28, color: ink2, marginTop: 18 }}>{date}</div>
      <div
        style={{
          display: 'block',
          fontFamily: 'Fraunces',
          fontWeight: 700,
          fontSize: size,
          lineHeight: 1.08,
          letterSpacing: -1,
          marginTop: 36,
          maxHeight: size * 1.08 * lines,
          overflow: 'hidden',
          lineClamp: lines,
        }}
      >
        {headline}
      </div>
      {footer(more)}
    </div>
  );
}

// The card for the site and every page without its own.
export function siteCardImage() {
  return card(
    <div style={column}>
      <div style={{ display: 'flex', flexDirection: 'column', fontFamily: 'Fraunces', fontWeight: 700, fontSize: 76, lineHeight: 1.08, letterSpacing: -1, marginTop: 64 }}>
        <div style={{ display: 'flex' }}>The AI news worth knowing,</div>
        <div style={{ display: 'flex' }}>before your coffee cools.</div>
      </div>
      {footer('')}
    </div>,
    96
  );
}

// A reader's year, as their Year in review shares it.
export function yearCardImage({ year, briefs, opened, topic }: { year: number; briefs: string; opened: string; topic: string | null }) {
  const figure = (value: string, label: string) => (
    <div style={{ display: 'flex', flexDirection: 'column', marginRight: 96 }}>
      <div style={{ display: 'flex', fontFamily: 'Fraunces', fontWeight: 700, fontSize: 112, lineHeight: 1, letterSpacing: -2 }}>{value}</div>
      <div style={{ display: 'flex', fontSize: 28, color: ink2, marginTop: 14 }}>{label}</div>
    </div>
  );
  return card(
    <div style={column}>
      <div style={{ display: 'flex', fontFamily: 'Fraunces', fontWeight: 700, fontSize: 64, letterSpacing: -1, marginTop: 36 }}>{`My ${year} in AI`}</div>
      <div style={{ display: 'flex', marginTop: 40 }}>
        {figure(briefs, 'AI briefs received')}
        {figure(opened, 'stories opened, roughly')}
      </div>
      {footer(topic ? `Mostly ${topic}` : '')}
    </div>
  );
}
