const SEARCH_THEMES = {
  nda: {
    label: "NDA",
    queries: [
      '("NDA required" OR "please sign our NDA" OR "under NDA" OR "subject to NDA") (supplier OR partner OR contractor OR project) (UK OR Britain OR England)',
      '("request for proposal" OR tender OR "supplier opportunity" OR "seeking subcontractors" OR "appointing contractors") (NDA OR confidentiality) UK',
      '("partnership opportunity" OR "business collaboration" OR "new supplier" OR "project brief") (NDA OR "confidentiality agreement") UK'
    ],
    products: ["NDA Agreement"],
  },
  ir35: {
    label: "IR35",
    queries: [
      '("outside IR35" OR "inside IR35") (contract role OR contractor vacancy OR recruitment OR agency) UK',
      '("IR35 assessment" OR "off-payroll working") (hiring OR engaging OR recruiting) contractor UK',
      '("outside IR35 contract" OR "IR35 status determination") (client OR agency OR contractor) UK'
    ],
    products: ["IR35 Agreement"],
  },
  sow: {
    label: "SOW",
    queries: [
      '("statement of work" OR "SOW") (request OR procurement OR tender OR supplier) UK',
      '("project brief" OR "scope of work") (agency OR consultant OR contractor) ("seeking" OR "request for") UK',
      '("looking for an agency" OR "seeking consultants" OR "appointing a supplier") (project OR services) UK'
    ],
    products: ["Statement of Work (SOW)"],
  },
};

const NDA_DIRECT = /\b(?:NDA required|please sign (?:our|the) NDA|sign (?:our|the) NDA|under NDA|subject to (?:an? )?NDA|confidentiality agreement required|mutual NDA required)\b/i;
const COMMERCIAL_SIGNALS = [
  { pattern: /\b(?:request for proposal|\bRFP\b|tender|procurement|supplier opportunity|seeking (?:a )?(?:supplier|partner|subcontractor|agency|consultant)|appointing (?:a )?(?:supplier|contractor|agency)|invitation to tender)\b/i, points: 4, reason: "Активный запрос поставщика, партнёра или подрядчика" },
  { pattern: /\b(?:project brief|new project|project launch|contract award|new contract|partnership opportunity|business collaboration|supplier onboarding)\b/i, points: 3, reason: "Конкретный проект или деловое сотрудничество" },
  { pattern: /\b(?:hiring|recruiting|contractor vacancy|freelance role|consultant role|agency appointment)\b/i, points: 2, reason: "Привлечение внешних специалистов или агентства" },
  { pattern: /\b(?:company|business|supplier|partner|contractor|agency|consultancy)\b/i, points: 1, reason: "Есть бизнес-контекст" },
];

const EXCLUDED_PAGE = /\b(?:template|free template|sample nda|nda template|download template|what is an nda|definition of|explained|how to write|guide to|example agreement|job description|course|training|law firm|solicitor advice|legal advice|faq|wikipedia)\b/i;
const QUESTION_OR_FORUM = /\b(?:should i|would it be|is it legal|is it illegal|can i|what does .* mean|reddit|quora|stack exchange|forum|discussion)\b/i;
const SEARCH_REDIRECT_HOSTS = new Set(["google.com", "www.google.com"]);

function resolveResultUrl(raw) {
  if (typeof raw !== "string" || !raw) return "";
  try {
    let parsed = new URL(raw);
    if (SEARCH_REDIRECT_HOSTS.has(parsed.hostname.toLowerCase())) {
      const target = parsed.searchParams.get("url") || parsed.searchParams.get("q") || parsed.searchParams.get("adurl");
      if (target) parsed = new URL(target);
    }
    if (!/^https?:$/.test(parsed.protocol)) return "";
    if (SEARCH_REDIRECT_HOSTS.has(parsed.hostname.toLowerCase())) return "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return "";
  }
}

export function getSearchThemes() {
  return Object.entries(SEARCH_THEMES).map(([id, theme]) => ({
    id, label: theme.label, products: theme.products,
  }));
}

export function getThemeQueries(themeId) {
  return SEARCH_THEMES[themeId]?.queries || [];
}

export function buildLeadResults(organic, themeId) {
  const theme = SEARCH_THEMES[themeId];
  if (!theme) return [];

  const seen = new Set();
  const results = [];
  for (const item of (Array.isArray(organic) ? organic : [])) {
    const title = String(item.title || "").slice(0, 300);
    const snippet = String(item.snippet || "").slice(0, 1200);
    const url = resolveResultUrl(item.link);
    if (!title || !url) continue;

    const parsedUrl = new URL(url);
    const domain = parsedUrl.hostname.replace(/^www\./, "");
    const text = title + " " + snippet;
    const key = url.replace(/\/$/, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const excluded = EXCLUDED_PAGE.test(text) || QUESTION_OR_FORUM.test(title);
    const directNda = themeId === "nda" && NDA_DIRECT.test(text);
    const commercialMatches = COMMERCIAL_SIGNALS.filter((signal) => signal.pattern.test(text));
    const commercialScore = commercialMatches.reduce((sum, signal) => sum + signal.points, 0);

    // For NDA, a result must combine confidentiality relevance with a real business activity.
    // A question about signing an NDA or a generic legal explainer is not a commercial lead.
    const relevant = !excluded && (
      themeId === "nda"
        ? (directNda && commercialScore >= 3) || (commercialScore >= 5 && /\b(?:NDA|non-disclosure|confidentiality)\b/i.test(text))
        : commercialScore >= 3
    );
    if (!relevant) continue;

    const score = Math.min(10, (directNda ? 5 : 0) + commercialScore);
    const priority = score >= 8 ? "high" : score >= 5 ? "medium" : "low";
    results.push({
      title, url, domain, snippet,
      sourceDate: String(item.date || ""),
      position: Number(item.position) || null,
      theme: theme.label,
      suggestedProducts: theme.products,
      score,
      signals: [
        ...(directNda ? ["Прямое упоминание NDA/конфиденциальности в деловом контексте"] : []),
        ...commercialMatches.map((signal) => signal.reason),
      ],
      excluded: false,
      explicitNeed: directNda,
      priority,
      qualification: directNda
        ? "Есть прямое упоминание NDA вместе с коммерческой активностью — требуется проверка компании"
        : "Есть коммерческий сигнал и связь с направлением — потребность в документе не подтверждена",
    });
  }

  return results.sort((a, b) => b.score - a.score);
}
