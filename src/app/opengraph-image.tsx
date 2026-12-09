import { ImageResponse } from 'next/og';

// The preview shown when a link to the site is shared.
export const alt = 'YourAIbrief: the AI news worth knowing, in a brief you can read over coffee';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage() {
  // The site logo (components/ui/Logo.tsx, a 32-unit square) drawn at 4x.
  const u = 4;
  const shape = (x: number, y: number, w: number, h: number, opacity = 1) => (
    <div style={{ position: 'absolute', left: x * u, top: y * u, width: w * u, height: h * u, borderRadius: (h * u) / 2, background: 'white', opacity }} />
  );
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '0 96px',
          background: 'linear-gradient(135deg, #0284c7 0%, #7c3aed 60%, #c026d3 100%)',
          fontFamily: 'sans-serif',
          color: 'white',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 56 }}>
          <div style={{ display: 'flex', position: 'relative', width: 32 * u, height: 32 * u, borderRadius: 9 * u, background: 'rgba(255,255,255,0.18)' }}>
            {shape(8, 11, 16, 2.6)}
            {shape(8, 15.7, 12, 2.6, 0.9)}
            {shape(8, 20.4, 8, 2.6, 0.75)}
            {shape(21.75, 5.75, 5.5, 5.5)}
          </div>
          <div style={{ fontSize: 72, fontWeight: 800, marginLeft: 36, letterSpacing: -1 }}>YourAIbrief</div>
        </div>
        <div style={{ fontSize: 60, fontWeight: 800, lineHeight: 1.15, maxWidth: 980, letterSpacing: -1 }}>The AI news worth knowing.</div>
        <div style={{ fontSize: 40, marginTop: 20, opacity: 0.92, maxWidth: 980 }}>In a brief you can read over coffee.</div>
        <div style={{ fontSize: 32, marginTop: 56, fontWeight: 700, opacity: 0.9 }}>youraibrief.com</div>
      </div>
    ),
    size
  );
}
