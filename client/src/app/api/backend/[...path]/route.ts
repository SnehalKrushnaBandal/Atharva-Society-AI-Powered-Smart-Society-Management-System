/**
 * Next.js API Proxy — /api/backend/[...path]
 *
 * Forwards every request to the real Express backend so that:
 *  - The browser always calls the same origin as the frontend (no mixed-content,
 *    no CORS, no hardcoded tunnel URL in the client bundle).
 *  - Only the Next.js server needs to know BACKEND_INTERNAL_URL (set in
 *    server/.env.local or as an env var); the client never sees it.
 *  - When running locally: BACKEND_INTERNAL_URL=http://localhost:4000
 *  - When the backend is behind a Cloudflare tunnel: set the tunnel URL here.
 *    The tunnel URL only needs to be correct on the machine running Next.js,
 *    not in the mobile browser.
 *
 * Usage: Set NEXT_PUBLIC_API_URL=/api/backend in client/.env.local
 *        Set BACKEND_INTERNAL_URL=http://localhost:4000 in client/.env.local
 */

import { NextRequest, NextResponse } from 'next/server';

// The real Express backend URL — server-side only, never sent to the browser.
const BACKEND = (
  process.env.BACKEND_INTERNAL_URL || 'http://localhost:4000'
).replace(/\/$/, '');

// Headers that must not be forwarded to the upstream backend
const HOP_BY_HOP = new Set([
  'host',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function buildUpstreamHeaders(req: NextRequest): Headers {
  const headers = new Headers();
  req.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  });
  // Tell the backend the real frontend origin so its CORS logic can validate it
  // (though with the trycloudflare wildcard it will pass regardless)
  return headers;
}

async function handler(
  req: NextRequest,
  { params }: { params: { path: string[] } }
) {
  // Reconstruct the path: /api/backend/auth/login → /api/auth/login
  const upstreamPath = '/api/' + params.path.join('/');
  const search = req.nextUrl.search ?? '';
  const upstreamUrl = `${BACKEND}${upstreamPath}${search}`;

  let body: BodyInit | undefined;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    body = await req.arrayBuffer();
  }

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(upstreamUrl, {
      method: req.method,
      headers: buildUpstreamHeaders(req),
      body,
      // Do not follow redirects — pass them through to the browser
      redirect: 'manual',
    });
  } catch (err) {
    console.error('[proxy] Failed to reach backend:', upstreamUrl, err);
    return NextResponse.json(
      { success: false, message: 'Backend unreachable. Please try again.' },
      { status: 502 }
    );
  }

  // Forward response headers (excluding hop-by-hop and CORS — Next.js handles CORS)
  const responseHeaders = new Headers();
  upstreamResponse.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (
      !HOP_BY_HOP.has(lower) &&
      lower !== 'access-control-allow-origin' &&
      lower !== 'access-control-allow-credentials' &&
      lower !== 'access-control-allow-methods' &&
      lower !== 'access-control-allow-headers'
    ) {
      responseHeaders.set(key, value);
    }
  });

  const responseBody = await upstreamResponse.arrayBuffer();

  return new NextResponse(responseBody, {
    status: upstreamResponse.status,
    headers: responseHeaders,
  });
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
