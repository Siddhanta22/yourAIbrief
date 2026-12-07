import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';
import { readRecapShare } from '@/lib/signedLinks';
import { TOPICS } from '@/lib/topics';

const TOPIC_LABELS: Record<string, string> = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));

// The preview image shown when a recap link is shared.
export async function GET(request: NextRequest, { params }: { params: Promise<{ year: string }> }) {
  const year = Number((await params).year);
  const recap = Number.isInteger(year) ? readRecapShare(year, request.nextUrl.searchParams) : null;
  if (!recap) return new Response('Not found', { status: 404 });

  const box = (value: string, label: string) => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', background: '#eff6ff', borderRadius: 32, padding: '36px 56px', margin: '0 16px' }}>
      <div style={{ fontSize: 96, fontWeight: 800, color: '#1d4ed8' }}>{value}</div>
      <div style={{ fontSize: 32, color: '#64748b' }}>{label}</div>
    </div>
  );

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'white', fontFamily: 'sans-serif' }}>
        <div style={{ fontSize: 40, fontWeight: 800, color: '#2563eb', letterSpacing: 4 }}>{`🎁 MY ${year} IN AI`}</div>
        <div style={{ display: 'flex', margin: '44px 0' }}>
          {box(recap.briefs.toLocaleString('en-US'), 'AI briefs received')}
          {box(`~${recap.linksOpened.toLocaleString('en-US')}`, 'stories opened')}
        </div>
        {recap.topTopic ? <div style={{ fontSize: 36, color: '#334155' }}>{`Mostly ${TOPIC_LABELS[recap.topTopic] ?? recap.topTopic}`}</div> : null}
        <div style={{ fontSize: 30, color: '#0284c7', fontWeight: 800, marginTop: 36 }}>youraibrief.com</div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
