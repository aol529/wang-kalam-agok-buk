// Hunt's helper (Supabase Edge Function "hunt-fetch").
// The website can't read ZenQuotes, QuotationsPage or Goodreads itself (they don't allow
// other websites to), so this fetches them for the signed-in owner and gives back quotes:
//   POST { source: "zen" | "qpage" | "goodreads", kind: "random" | "author" | "topic" | "search", q?: string, page?: number }
//   POST { source: "site", url: "<one of your sites>", q?: string }   (your own sites, from Hunt → Settings)
//   →    { quotes: [{ text, author, work, site, link }] }
// Only those three sites at fixed addresses, and the sites saved in your own hunt settings
// (hunt_settings, read with your login): it is not a general proxy.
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

// The same as clean, keeping line breaks where the page had blocks.
const cleanLines = (html: string) => decode(html.replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""))
  .replace(/\u00a0/g, " ").replace(/[ \t\r\f\v]+/g, " ").replace(/ *\n[ \n]*/g, "\n").trim();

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

// ---------- any website or feed (your sites) ----------
const DASH = /^([\s\S]*\S)\s*(?:[—–―]+|\s-{1,2}\s|~)\s*([^—–―~]{2,80})$/;
const NAME = /^[A-ZÀ-ɏ][\p{L}'’.\-]*(?:\s+(?:[A-ZÀ-ɏ][\p{L}'’.\-]*|de|da|van|von|bin|al|the|of|la|le)){0,4}(?:,.*)?$/u;
const bare = (s: string) => s.trim().replace(/^\d{1,3}[.)]\s+/, "").replace(/^[“”"‘’'\s]+|[“”"‘’'\s]+$/g, "").trim();
const nameLike = (s: string) => s.length >= 2 && s.length <= 80 && NAME.test(s.trim());
/** "Words — Author", "Words ~Author" or "Words. Author Name" → [words, author]. */
function splitCredit(s: string): [string, string] {
  const t = s.trim();
  const m = t.match(DASH);
  if (m) {
    const author = m[2].trim().replace(/[.,;]+$/, "");
    if (author.split(/\s+/).length <= 8 && /^[\p{Lu}\d]/u.test(author)) return [bare(m[1]), author];
  }
  const n = t.match(/^([\s\S]{15,}[.!?”"])\s+([^.!?”"]{2,60})$/);
  if (n && nameLike(n[2]) && n[2].split(/\s+/).length <= 5) return [bare(n[1]), n[2].trim()];
  return [bare(t), ""];
}
const cdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");

/** Quotes in a page or a feed. (The app's Hunt.kt reads pages the same way.) */
function extract(body: string, site: string, link: string): Quote[] {
  const out: Quote[] = [];
  const add = (text: string, author: string, at = link) => {
    const t = bare(text);
    if (t.length >= 15 && t.length <= 800 && /\s/.test(t) && !t.includes("{") && !/^https?:/.test(t))
      out.push({ text: t, author: author.trim().replace(/^[—–\-~\s]+/, "").replace(/[,\s]+$/, "").slice(0, 80), work: "", site, link: at });
  };
  if (/<(rss|feed|rdf:RDF)[\s>]/i.test(body.slice(0, 3000))) {
    for (const m of body.matchAll(/<(item|entry)[\s>]([\s\S]*?)<\/(?:item|entry)>/gi)) {
      const x = m[2];
      const raw = (t: string) => { const r = x.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, "i")); return r ? decode(cdata(r[1])) : ""; };
      const title = clean(raw("title")), descRaw = raw("content:encoded") || raw("content") || raw("description") || raw("summary");
      const desc = clean(descRaw);
      const at = clean(raw("link")) || ((x.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || "") || link;
      const creator = clean(raw("dc:creator") || raw("name"));
      if (desc.length > 450) { extract(descRaw, site, at).forEach((q) => out.push(q)); continue; }   // a blog post: the quotes inside it
      if (desc) {
        const [t, a] = splitCredit(desc);
        add(t, a || (title.length >= 2 && title.length <= 60 && !/[“"]/.test(title) ? title : creator), at);
      } else if (title) { const [t, a] = splitCredit(title); add(t, a || creator, at); }
    }
    return dedupe(out);
  }
  const html = body.replace(/<(script|style|noscript|svg|nav|header|footer|form)[\s>][\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const authorNear = (s: string) => clean(
    (s.match(/data-author="([^"]+)"/i) || [])[1]
    || (s.match(/<a\b[^>]*href="[^"]*\/(?:author|authors|people)\/[^"]*"[^>]*>([\s\S]*?)<\/a>/i) || [])[1]
    || (s.match(/class="[^"]*(?:author|cite|source|attribution)[^"]*"[^>]*>\s*(?:<[^>]+>\s*)*([^<]{2,80})</i) || [])[1] || "");
  // Elements that carry their author: data-author="…".
  for (const m of html.matchAll(/<(a|span|div|p|li)\b([^>]*data-author="[^"]+"[^>]*)>([\s\S]*?)<\/\1>/gi)) add(clean(m[3]), authorNear(m[2]));
  // <blockquote>, with a <cite>/<footer> inside or just after, or "— Name" / "Name" at the end.
  for (const m of html.matchAll(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>([\s\S]{0,300})/gi)) {
    const inner = m[1];
    let cite = (inner.match(/<(cite|footer)[^>]*>([\s\S]*?)<\/\1>/i) || [])[2] || "";
    if (!cite) { const after = (m[2].match(/^\s*(?:<[^>]+>\s*)*<(cite|figcaption|p|span|div)[^>]*>([\s\S]*?)<\/\1>/i) || [])[2]; if (after && nameLike(clean(after).replace(/^[—–\-~\s]+/, ""))) cite = after; }
    const [t, a] = splitCredit(clean(inner.replace(/<(cite|footer)[^>]*>[\s\S]*?<\/\1>/gi, "")));
    add(t, a || clean(cite));
  }
  // Parts marked as a quote (class="quote…"), and links to a quote's own page (/quote/…, /quotes/…).
  for (const m of html.matchAll(/<(p|div|span|li|q|h[1-6]|a)\b([^>]*class="[^"]*quote[^"]*"[^>]*)>([\s\S]*?)<\/\1>([\s\S]{0,800})/gi)) {
    const words = clean(m[3]);
    if (words.length > 800) continue;
    const [t, a] = splitCredit(words);
    add(t, a || authorNear(m[2] + m[3] + m[4]));
  }
  for (const m of html.matchAll(/<a\b([^>]*href="[^"]*\/quotes?\/[^"]*"[^>]*)>([\s\S]*?)<\/a>([\s\S]{0,800})/gi)) {
    const words = clean(m[2]);
    if (words.length < 30 || words.length > 600) continue;
    const [t, a] = splitCredit(words);
    add(t, a || authorNear(m[1] + m[3]));
  }
  // Lines of text: “words” — Name, or words ~Name / words — Name.
  const text = cleanLines(html);
  for (const m of text.matchAll(/[“"]([^”"\n]{15,500})[”"]\s*[—–―~-]+\s*([A-Z][^\n“”".]{1,60})/g)) add(m[1], m[2].trim());
  for (const l of text.split("\n")) {
    if (l.length < 25 || l.length > 600) continue;
    const m = l.match(DASH);
    if (m && nameLike(m[2].trim().replace(/[.,;]+$/, ""))) add(m[1], m[2].trim().replace(/[.,;]+$/, ""));
  }
  return dedupe(out);
}
/** One of each quote, keeping the copy that knows its author. */
function dedupe(list: Quote[]): Quote[] {
  const by = new Map<string, Quote>();
  for (const q of list) {
    const k = q.text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 120);
    const had = by.get(k);
    if (!had || (!had.author && q.author)) by.set(k, had ? { ...q } : q);
  }
  const all = [...by.values()];
  // Plenty with an author: the ones without are mostly headings and captions.
  return all.filter((q) => q.author).length >= 5 ? all.filter((q) => q.author) : all;
}

/** http(s) only, and not this server or a private network. */
function allowed(url: string): boolean {
  try {
    const u = new URL(url.replace("{q}", "x"));
    const h = u.hostname.toLowerCase();
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return !(h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || /^(127|10|0)\./.test(h) || h.startsWith("192.168.") || h.startsWith("169.254.")
      || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h.includes(":") || h.startsWith("[") || h.endsWith("supabase.co") || h.endsWith("supabase.com"));
  } catch { return false; }
}

async function yourSite(auth: string, url: string, q: string): Promise<Quote[] | null> {
  // The site must be one you saved in your hunt settings (read with your own login).
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/hunt_settings?select=settings`, {
    headers: { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY") || "" },
  });
  const rows = r.ok ? await r.json() as { settings?: { sites?: { name?: string; url?: string }[] } }[] : [];
  const site = ((rows[0] && rows[0].settings && rows[0].settings.sites) || []).find((s) => (s.url || "").trim() === url.trim());
  if (!site || !allowed(url)) return null;
  const target = url.replace("{q}", encodeURIComponent(q.trim()));
  const body = (await get(target, DESKTOP)) || (await get(target));
  if (!body) return [];
  const name = (site.name || "").trim() || new URL(target).hostname.replace(/^www\./, "");
  return extract(body.slice(0, 3_000_000), name, target);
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

  let body: { source?: string; kind?: string; q?: string; page?: number; url?: string };
  try { body = await req.json(); } catch { return reply({ error: "Bad request" }, 400); }
  const source = String(body.source || ""), kind = String(body.kind || "random");
  if (source === "site") {
    const found = await yourSite(auth, String(body.url || ""), String(body.q || "").slice(0, 80));
    return found === null ? reply({ error: "That site isn't in your hunt settings" }, 403) : reply({ quotes: found });
  }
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
