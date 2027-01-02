/* The portal's server: sign-in, private data and messages. Front door. Everything real happens in one Durable Object, which holds the database
   and every open connection, so messages have a single order and no polling is needed. */
import { ADMIN_PAGE } from './admin.js';
export { Campus } from './campus.js';

const MAX_BODY = 4096;
const MAX_LOAD = 8 * 1024 * 1024; /* the owner's private tables */
const MAX_DESK = 2 * 1024 * 1024;
const MAX_PROFILE = 1200 * 1024; /* a photo and a cover, as text */
const MAX_SHARED = 600 * 1024; /* one photo, as text */
const MAX_FILE = 5 * 1024 * 1024;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const originOk = !!origin && (allowed.includes(origin) || origin === url.origin);

    if (url.pathname === '/admin' && request.method === 'GET') {
      return new Response(ADMIN_PAGE, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy':
            "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
      });
    }
    if (url.pathname === '/' && request.method === 'GET') {
      return new Response('BMU messenger is running.', { headers: { 'Content-Type': 'text/plain' } });
    }

    const isSocket = url.pathname === '/ws';
    const isApi = /^\/api\/(join|login|logout|data|check|password|desk|birthday|push|nonce|devices|profile|friend|shared|timetable|admin\/(code|codes|role|roles|reset|load|leftovers))$/.test(url.pathname);
    const isFile = /^\/api\/file(\/[0-9a-f]{32})?$/.test(url.pathname);
    if (!isSocket && !isApi && !isFile) return new Response('Not found', { status: 404 });
    if (!originOk) return new Response('This site may not use the messenger.', { status: 403 });

    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const campus = env.CAMPUS.get(env.CAMPUS.idFromName('bmu'));
    if (isSocket) {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a websocket', { status: 426 });
      return campus.fetch(request);
    }

    if (isFile) {
      const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
      if (request.method === 'GET') {
        const { status, data, bytes } = await campus.getFile(token, url.pathname.slice(10));
        if (!bytes) return Response.json(data, { status, headers: cors });
        /* never a type a browser would run: the portal decides what to show as a picture */
        return new Response(bytes, { headers: { ...cors, 'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' } });
      }
      if (request.method !== 'POST' || url.pathname !== '/api/file') return new Response('Method not allowed', { status: 405, headers: cors });
      /* the length is required, so an oversized body is refused before it is read */
      const size = Number(request.headers.get('Content-Length'));
      if (!size || size > MAX_FILE) return Response.json({ error: 'A file can be up to 5 MB.' }, { status: 413, headers: cors });
      const q = (k) => url.searchParams.get(k) || '';
      const { status, data } = await campus.putFile(token,
        { conv: q('conv'), name: q('name'), type: q('type'), w: q('w'), h: q('h') }, await request.arrayBuffer());
      return Response.json(data, { status, headers: cors });
    }

    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors });
    const path = url.pathname.slice(5);
    const max = path === 'admin/load' ? MAX_LOAD : path === 'desk' ? MAX_DESK : path === 'profile' ? MAX_PROFILE : path === 'shared' ? MAX_SHARED : MAX_BODY;
    /* the length is required, so an oversized body is refused before it is read */
    const length = Number(request.headers.get('Content-Length'));
    if (!length || length > max) return Response.json({ error: 'Too large.' }, { status: 413, headers: cors });
    let body;
    try { body = await request.json(); } catch { body = null; }
    if (!body || typeof body !== 'object') return Response.json({ error: 'Bad request.' }, { status: 400, headers: cors });

    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const { status, data } = await campus.api(path, body, ip, (request.headers.get('User-Agent') || '').slice(0, 500));
    return Response.json(data, { status, headers: { ...cors, 'Cache-Control': 'no-store' } });
  },
};
