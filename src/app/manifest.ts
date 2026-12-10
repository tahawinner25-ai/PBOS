import type { MetadataRoute } from 'next';

/** Lets PBOS be added to a phone's home screen and open like an app (no browser bars). Opens on the dashboard. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'PBOS: Personal Brand Operating System',
    short_name: 'PBOS',
    description: 'Your agent, studio and records for one creator.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#101223',
    theme_color: '#101223',
    icons: [
      { src: '/pwa-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
