// Hunt's helper (Supabase Edge Function "hunt-fetch").
// The website can't read ZenQuotes, QuotationsPage or Goodreads itself (they don't allow
// other websites to), so this fetches them for the signed-in owner and gives back quotes:
//   POST { source: "zen" | "qpage" | "goodreads", kind: "random" | "author" | "topic" | "search", q?: string, page?: number }
//   →    { quotes: [{ text, author, work, site, link }] }
// Only those three sites and only these addresses: it is not a general proxy.
// Deploy: Supabase dashboard → Edge Functions → Deploy a new function → name "hunt-fetch" → paste this file.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const UA = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36";
// Goodreads gives different pages to phones and computers, and which one works changes: try both.
const DESKTOP = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

type Quote = { text: string; author: string; work: string; site: string; link: string };

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ---------- text ----------
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", mdash: "—", ndash: "–", hellip: "…" };
function decode(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return isNaN(n) ? m : String.fromCodePoint(n); }
    return ENT[e.toLowerCase()] ?? m;
  });
}
const clean = (html: string) => decode(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, ""))
  .replace(/ /g, " ").replace(/\s+/g, " ").trim().replace(/^[“”"\s]+|[“”"\s]+$/g, "").trim();

async function get(url: string, ua = UA): Promise<string | null> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": ua, "Accept-Language": "en" }, redirect: "follow", signal: AbortSignal.timeout(12000) });
    return r.ok ? await r.text() : null;
  } catch { return null; }
}
const enc = (s: string) => encodeURIComponent(s.trim());

// ---------- the three sites ----------
async function zen(): Promise<Quote[]> {
  const body = await get("https://zenquotes.io/api/quotes");
  if (!body) return [];
  try {
    return (JSON.parse(body) as { q: string; a: string }[])
      .filter((o) => o.q && o.a && !/zenquotes/i.test(o.a))
      .map((o) => ({ text: o.q.trim(), author: o.a.trim(), work: "", site: "ZenQuotes", link: "https://zenquotes.io" }));
  } catch { return []; }
}

const QP = /<dt class="quote"><a[^>]*href="(\/quote\/\d+\.html)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/dt>\s*<dd class="author">([\s\S]*?)<\/dd>/g;
function qpParse(html: string): Quote[] {
  const out: Quote[] = [];
  for (const m of html.matchAll(QP)) {
    const dd = m[3].replace(/<div class="icons">[\s\S]*?<\/div>/, "");
    const author = clean((dd.match(/<b>([\s\S]*?)<\/b>/) || [])[1] || "").split(" (")[0].trim();
    const work = clean((dd.match(/<i>([\s\S]*?)<\/i>/) || [])[1] || "");
    const text = clean(m[2]);
    if (text && author) out.push({ text, author, work, site: "QuotationsPage", link: "https://www.quotationspage.com" + m[1] });
  }
  return out;
}
async function qpage(kind: string, q: string): Promise<Quote[]> {
  if (kind === "author") return qpParse(await get(`https://www.quotationspage.com/search.php?Search=&Author=${enc(q)}`) || "");
  if (kind === "topic") {
    const byTopic = qpParse(await get(`https://www.quotationspage.com/subjects/${enc(q.toLowerCase())}/`) || "");
    return byTopic.length ? byTopic : qpParse(await get(`https://www.quotationspage.com/search.php?Search=${enc(q)}&Author=`) || "");
  }
  if (kind === "search") return qpParse(await get(`https://www.quotationspage.com/search.php?Search=${enc(q)}&Author=`) || "");
  return qpParse(await get("https://www.quotationspage.com/random.php") || "");
}

const GR = /<div class="quoteText">([\s\S]*?)<span class="authorOrTitle">([\s\S]*?)<\/span>([\s\S]*?)<\/div>/g;
function grParse(html: string, link: string): Quote[] {
  const out: Quote[] = [];
  for (const m of html.matchAll(GR)) {
    const text = clean(m[1].split(/<br/i)[0].replace(/&#8213;/g, ""));
    const author = clean(m[2]).replace(/,$/, "").trim();
    const work = clean((m[3].match(/<a[^>]*class="authorOrTitle"[^>]*>([\s\S]*?)<\/a>/) || [])[1] || "");
    if (text && author) out.push({ text, author, work, site: "Goodreads", link });
  }
  return out;
}
async function goodreads(kind: string, q: string, page: number): Promise<Quote[]> {
  const url = kind === "topic"
    ? `https://www.goodreads.com/quotes/tag/${enc(q.toLowerCase().replace(/\s+/g, "-"))}?page=${page}`
    : kind === "random" ? `https://www.goodreads.com/quotes/tag/inspirational?page=${page}`
    : `https://www.goodreads.com/quotes/search?q=${enc(q)}&page=${page}`;
  let quotes = grParse(await get(url) || "", url);
  if (!quotes.length) quotes = grParse(await get(url, DESKTOP) || "", url);
  if (kind === "author") { const last = q.trim().split(/\s+/).pop()!.toLowerCase(); return quotes.filter((x) => x.author.toLowerCase().includes(last)); }
  return quotes;
}

// ---------- the request ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);

  // Only a signed-in person (the anon key alone isn't enough).
  const auth = req.headers.get("Authorization") || "";
  const who = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY") || "" },
  });
  if (!who.ok) return reply({ error: "Sign in first" }, 401);

  let body: { source?: string; kind?: string; q?: string; page?: number };
  try { body = await req.json(); } catch { return reply({ error: "Bad request" }, 400); }
  const source = String(body.source || ""), kind = String(body.kind || "random");
  const q = String(body.q || "").slice(0, 80), page = Math.min(10, Math.max(1, Number(body.page) || 1));
  if (!["random", "author", "topic", "search"].includes(kind)) return reply({ error: "Unknown kind" }, 400);
  if (kind !== "random" && !q.trim()) return reply({ error: "Nothing to search for" }, 400);

  const quotes = source === "zen" ? await zen()
    : source === "qpage" ? await qpage(kind, q)
    : source === "goodreads" ? await goodreads(kind, q, page)
    : null;
  if (quotes === null) return reply({ error: "Unknown source" }, 400);
  return reply({ quotes });
});
