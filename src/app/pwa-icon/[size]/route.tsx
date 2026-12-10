import { ImageResponse } from 'next/og';

const SIZES = new Set([192, 512, 180]);

/** Home-screen icon, drawn from shapes only. The mark sits inside the safe zone so it also works as a maskable icon. */
export async function GET(_req: Request, ctx: { params: Promise<{ size: string }> }) {
  const n = Number((await ctx.params).size);
  if (!SIZES.has(n)) return new Response('Not found', { status: 404 });
  const mark = Math.round(n * 0.56);
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#101223' }}>
        <svg width={mark} height={mark} viewBox="0 0 24 24" fill="none">
          <rect x="3" y="3" width="18" height="18" rx="4" stroke="#E0B567" strokeWidth="1.6" />
          <path d="M8 16V8m4 8v-5m4 5v-8" stroke="#E0B567" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>
    ),
    { width: n, height: n },
  );
}
