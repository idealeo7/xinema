// Same-origin proxy for AniList so the anime catalog still loads when a phone's
// network, DNS or browser shields block graphql.anilist.co directly.
export default async function handler(req, res) {
  if (req.method !== "POST") { res.status(405).json({ message: "POST only" }); return; }
  try {
    const body = typeof req.body === "string" ? req.body : JSON.stringify(req.body || {});
    const r = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body
    });
    const text = await r.text();
    res.status(r.status).setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
    res.send(text);
  } catch (e) {
    res.status(502).json({ message: "Upstream unreachable" });
  }
}
