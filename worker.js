// Movie Recap MM — Cloudflare Worker proxy
// Keeps the API keys on the server: the web page calls this worker, the worker adds the key
// and forwards the request. Also adds CORS headers so the browser is allowed to read the answer.
//
// Secrets (Workers → Settings → Variables and Secrets → add as "Secret"):
//   GEMINI_KEY, WYZIE_KEY, SUBDL_KEY, OS_KEY, DEEPSEEK_KEY, ELEVENLABS_KEY
// Variable (optional): ALLOWED_ORIGIN  (default https://htet-dotcom.github.io)

const UPSTREAM = {
  gemini: 'https://generativelanguage.googleapis.com',
  imdb:   'https://v3.sg.media-imdb.com',
  wyzie:  'https://sub.wyzie.io',
  subdl:  'https://api.subdl.com',
  os:     'https://api.opensubtitles.com',
  deepseek: 'https://api.deepseek.com',
  eleven:   'https://api.elevenlabs.io',
};
// /file?url=... may only download from these hosts
const FILE_HOSTS = [/^sub\.wyzie\.io$/, /^dl\.subdl\.com$/, /(^|\.)opensubtitles\.(com|org)$/];

export default {
  async fetch(req, env, ctx) {
    const allowed = env.ALLOWED_ORIGIN || 'https://htet-dotcom.github.io';
    const origin = req.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': allowed,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    if (origin !== allowed) return new Response('Forbidden origin', { status: 403, headers: cors });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const url = new URL(req.url);

    // /imdbinfo/tt1234567 → {title, year, plot, genres, directors, stars, rating} from IMDb
    if (url.pathname.startsWith('/imdbinfo/')) {
      const id = (url.pathname.split('/')[2] || '').match(/^tt\d{5,10}$/)?.[0];
      if (!id) return new Response('{"error":"bad id"}', { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
      const info = await imdbInfo(id).catch(e => ({ error: String(e.message || e) }));
      return new Response(JSON.stringify(info), { status: info.error ? 502 : 200,
        headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' } });
    }
    const [, service, ...rest] = url.pathname.split('/');
    let target, headers = new Headers();
    headers.set('Accept', req.headers.get('Accept') || '*/*');
    if (req.headers.get('Content-Type')) headers.set('Content-Type', req.headers.get('Content-Type'));

    if (service === 'file') {
      let u;
      try { u = new URL(url.searchParams.get('url')); } catch { return new Response('Bad url', { status: 400, headers: cors }); }
      if (u.protocol !== 'https:' || !FILE_HOSTS.some(re => re.test(u.hostname)))
        return new Response('Host not allowed', { status: 403, headers: cors });
      target = u;
      // SubDL download links need the key: add it here instead of sending it to the browser
      if (u.hostname === 'dl.subdl.com' && env.SUBDL_KEY) target.searchParams.set('api_key', env.SUBDL_KEY);
    } else if (UPSTREAM[service]) {
      target = new URL(UPSTREAM[service] + '/' + rest.join('/') + url.search);
      if (service === 'gemini') target.searchParams.set('key', env.GEMINI_KEY || '');
      if (service === 'wyzie' && env.WYZIE_KEY) target.searchParams.set('key', env.WYZIE_KEY);
      if (service === 'subdl') target.searchParams.set('api_key', env.SUBDL_KEY || '');
      if (service === 'deepseek') headers.set('Authorization', 'Bearer ' + (env.DEEPSEEK_KEY || ''));
      if (service === 'eleven') headers.set('xi-api-key', env.ELEVENLABS_KEY || '');
      if (service === 'os') {
        headers.set('Api-Key', env.OS_KEY || '');
        headers.set('User-Agent', 'MovieRecapMM v1.0');
      }
    } else {
      return new Response('Not found', { status: 404, headers: cors });
    }

    // Gemini / DeepSeek streaming: answer at once and keep the line alive while Gemini reads a long subtitle,
    // otherwise Cloudflare cuts the request after 100 s with no reply (error 524).
    // Upstream errors are sent as an SSE event: data: {"error":{"code":..,"message":..}}
    if ((service === 'gemini' && url.pathname.endsWith(':streamGenerateContent')) ||
        (service === 'deepseek' && url.pathname.endsWith('/chat/completions'))) {
      const body = await req.arrayBuffer();
      const { readable, writable } = new TransformStream();
      const w = writable.getWriter(), enc = new TextEncoder();
      const send = t => w.write(enc.encode(t)).catch(() => {});
      send(': start\n\n');
      const ping = setInterval(() => send(': ping\n\n'), 15000);
      const work = (async () => {
        try {
          const up = await fetch(target, { method: 'POST', headers, body });
          clearInterval(ping);
          if (!up.ok) {
            const text = await up.text(); let err = null;
            try { err = JSON.parse(text).error; } catch {}
            await send('data: ' + JSON.stringify({ error: { code: up.status, message: err?.message || text.slice(0, 300) } }) + '\n\n');
          } else {
            // hand the stream over natively (no per-chunk JavaScript, so it stays within the CPU limit)
            await w.ready; w.releaseLock();
            await up.body.pipeTo(writable);
            return;
          }
        } catch (e) {
          await send('data: ' + JSON.stringify({ error: { code: 502, message: 'upstream error: ' + e.message } }) + '\n\n');
        } finally {
          clearInterval(ping);
        }
        await w.close().catch(() => {});
      })();
      if (ctx && ctx.waitUntil) ctx.waitUntil(work);
      return new Response(readable, { status: 200, headers: { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } });
    }

    let upstream;
    try {
      upstream = await fetch(target, {
        method: req.method,
        headers,
        body: req.method === 'POST' ? await req.arrayBuffer() : undefined,
        redirect: 'follow',
      });
    } catch (e) {
      return new Response(JSON.stringify({ message: 'upstream error: ' + e.message }),
        { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    const out = new Headers(upstream.headers);
    Object.entries(cors).forEach(([k, v]) => out.set(k, v));
    out.delete('set-cookie');
    // SubDL puts "?api_key=..." into its download links: strip it so the key never reaches the browser
    if (service === 'subdl' && env.SUBDL_KEY) {
      const text = (await upstream.text()).split(env.SUBDL_KEY).join('');
      out.delete('content-length'); out.delete('content-encoding');
      return new Response(text.replace(/[?&]api_key=(?=["&])/g, ''), { status: upstream.status, headers: out });
    }
    return new Response(upstream.body, { status: upstream.status, headers: out });
  },
};


// IMDb title info: GraphQL first, the title page's JSON-LD as a fallback
async function imdbInfo(id) {
  const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
  try {
    const q = `query { title(id: "${id}") { titleText { text } releaseYear { year } plot { plotText { plainText } }
      genres { genres { text } } ratingsSummary { aggregateRating voteCount }
      directors: credits(first: 3, filter: { categories: ["director"] }) { edges { node { name { nameText { text } } } } }
      cast: credits(first: 6, filter: { categories: ["actor", "actress"] }) { edges { node { name { nameText { text } } } } } } }`;
    const r = await fetch('https://caching.graphql.imdb.com/', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA, 'x-imdb-client-name': 'imdb-web-next-localized', 'Accept-Language': 'en-US' },
      body: JSON.stringify({ query: q }) });
    const j = await r.json();
    const t = j?.data?.title;
    if (t && t.titleText) {
      const names = c => (c?.edges || []).map(e => e?.node?.name?.nameText?.text).filter(Boolean);
      return { id, source: 'graphql', title: t.titleText.text, year: t.releaseYear?.year || '',
        plot: t.plot?.plotText?.plainText || '', genres: (t.genres?.genres || []).map(g => g.text),
        rating: t.ratingsSummary?.aggregateRating || '', votes: t.ratingsSummary?.voteCount || '',
        directors: names(t.directors), stars: names(t.cast) };
    }
  } catch (e) {}
  const r = await fetch(`https://www.imdb.com/title/${id}/`, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', 'Accept': 'text/html' } });
  const html = await r.text();
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('IMDb info not found (HTTP ' + r.status + ')');
  const d = JSON.parse(m[1]);
  const list = x => (Array.isArray(x) ? x : x ? [x] : []).map(p => p.name).filter(Boolean);
  const dec = t => (t || '').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&');
  return { id, source: 'page', title: dec(d.name), year: (d.datePublished || '').slice(0, 4), plot: dec(d.description),
    genres: Array.isArray(d.genre) ? d.genre : d.genre ? [d.genre] : [], rating: d.aggregateRating?.ratingValue || '',
    votes: d.aggregateRating?.ratingCount || '', directors: list(d.director), stars: list(d.actor) };
}
