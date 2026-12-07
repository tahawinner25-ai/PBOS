import { securityHeaders } from './src/lib/security-headers.mjs';

// Allow next/image to serve creator avatars from Supabase Storage (public bucket).
function supabaseImagePatterns() {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) return [];
  try {
    const u = new URL(raw);
    return [
      {
        protocol: u.protocol.replace(':', ''),
        hostname: u.hostname,
        ...(u.port ? { port: u.port } : {}),
        pathname: '/storage/v1/object/public/**',
      },
    ];
  } catch {
    return [];
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The agent renders videos with ffmpeg: keep the binary out of the bundle but make sure it and the caption font ship with the functions.
  serverExternalPackages: ['ffmpeg-static'],
  outputFileTracingIncludes: {
    '/agent': ['./node_modules/ffmpeg-static/ffmpeg', './src/assets/fonts/*.ttf'],
    '/api/agent/run': ['./node_modules/ffmpeg-static/ffmpeg', './src/assets/fonts/*.ttf'],
  },
  images: {
    remotePatterns: supabaseImagePatterns(),
  },
  // The Studio editor (OpenCut) compiles video with a WebAssembly module (opencut-wasm).
  webpack(config, { isServer }) {
    config.experiments = { ...config.experiments, asyncWebAssembly: true, layers: true };
    // Only opencut-wasm is compiled by webpack; onnxruntime-web's .wasm is fetched at runtime as a plain file.
    config.module.rules.push({ test: /\.wasm$/, include: /node_modules[\\/]opencut-wasm/, type: 'webassembly/async' });
    config.module.rules.push({ test: /\.wasm$/, include: /node_modules[\\/]onnxruntime-web/, type: 'asset/resource' });
    // web-txt2img looks for @xenova/transformers first and falls back to @huggingface/transformers. PBOS only ships the second,
    // so point the first name at it (the old package pulls in unmaintained, vulnerable dependencies).
    config.resolve.alias = { ...config.resolve.alias, '@xenova/transformers': '@huggingface/transformers' };
    config.output.webassemblyModuleFilename = isServer ? '../static/wasm/[modulehash].wasm' : 'static/wasm/[modulehash].wasm';
    return config;
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders({
          production: process.env.NODE_ENV === 'production',
          // Escape hatch: CSP_REPORT_ONLY=true logs violations in the browser console without blocking anything.
          reportOnly: process.env.CSP_REPORT_ONLY === 'true',
          clerkPublishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          plausibleDomain: process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN,
          posthogHost: process.env.NEXT_PUBLIC_POSTHOG_KEY ? process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com' : undefined,
        }),
      },
    ];
  },
};

export default nextConfig;
