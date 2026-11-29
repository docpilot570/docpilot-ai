import { createHash, timingSafeEqual } from "crypto";
import { buildLeadResults, getSearchThemes, getThemeQueries } from "../../lib/serper-lead-finder";

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, message: "Method not allowed" });
  }

  if (!safeEqual(req.headers["x-leads-secret"], process.env.TELEGRAM_LEADS_SECRET)) {
    return res.status(401).json({ ok: false, message: "Unauthorized" });
  }

  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ ok: false, message: "SERPER_API_KEY is not configured." });
  }

  const theme = String(req.body?.theme || "").toLowerCase();
  const queries = getThemeQueries(theme);
  if (!queries.length) {
    return res.status(400).json({
      ok: false,
      message: "Choose one theme: nda, ir35, or sow.",
      themes: getSearchThemes(),
    });
  }

  try {
    const batches = await Promise.all(queries.map(async (query) => {
      const upstream = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: { "X-API-KEY": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ q: query, gl: "gb", hl: "en", num: 10 }),
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) throw new Error("Serper upstream error " + upstream.status);
      return Array.isArray(data.organic) ? data.organic : [];
    }));

    const results = buildLeadResults(batches.flat(), theme);
    return res.status(200).json({
      ok: true,
      market: "United Kingdom",
      theme,
      queryCount: queries.length,
      resultCount: results.length,
      results,
    });
  } catch (error) {
    console.error("Serper request failed:", error?.message || "unknown");
    return res.status(502).json({ ok: false, message: "Serper search request failed." });
  }
}
