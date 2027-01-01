/**
 * A plain background drawn in the browser, used when the free picture service cannot make a picture. It needs no
 * account, key or network, so a video can always be finished. The colours follow the app's dark purple.
 */
export const BACKDROPS: ReadonlyArray<readonly [string, string]> = [
  ['#2a1650', '#0f0a1f'], ['#1b2350', '#0b0e1f'], ['#3a1447', '#140a1c'], ['#14323f', '#081318'], ['#43213a', '#190c16'],
];

export async function makeBackdrop(index: number, width: number, height: number): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const [from, to] = BACKDROPS[index % BACKDROPS.length]!;
  const fill = ctx.createLinearGradient(0, 0, width, height);
  fill.addColorStop(0, from);
  fill.addColorStop(1, to);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(width * 0.75, height * 0.2, 0, width * 0.75, height * 0.2, width * 0.8);
  glow.addColorStop(0, 'rgba(255,255,255,0.14)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
}
