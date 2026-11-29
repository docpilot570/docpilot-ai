const SEARCH_THEMES = {
  nda: {
    label: "NDA",
    queries: [
      '("NDA required" OR "sign an NDA" OR "non-disclosure agreement required" OR "confidentiality agreement required") (UK OR Britain OR England)',
      '("before we can share" OR "under NDA" OR "subject to an NDA" OR "mutual NDA") (company OR partner OR supplier OR investor) UK',
      '("seeking partners" OR "strategic partnership" OR "supplier onboarding" OR "business collaboration") (confidentiality OR NDA) UK'
    ],
    products: ["NDA Agreement"],
  },
  ir35: {
    label: "IR35",
    queries: ['("outside IR35" OR "inside IR35" OR "IR35 compliance") (contractor OR recruitment OR agency) UK'],
    products: ["IR35 Agreement"],
  },
  sow: {
    label: "SOW",
    queries: ['("statement of work" OR "SOW") (agency OR contractor OR outsourcing) UK'],
    products: ["Statement of Work (SOW)"],
  },
};

const POSITIVE_SIGNALS = [
  { pattern: /\b(?:NDA required|sign an NDA|under NDA|subject to an NDA|confidentiality agreement required)\b/i, points: 6, reason: "Явное требование NDA или конфиденциальности" },
  { pattern: /\b(?:seeking partners|strategic partnership|business collaboration|joint venture)\b/i, points: 3, reason: "Поиск партнёров или деловое сотрудничество" },
  { pattern: /\b(?:supplier onboarding|approved supplier|procurement|request for proposal|\bRFP\b|tender)\b/i, points: 3, reason: "Закупка, тендер или подключение поставщика" },
  { pattern: /\b(?:hiring|recruiting|recruitment|contractor|freelance|consultant)\b/i, points: 2, reason: "Найм или привлечение внешних специалистов" },
  { pattern: /\b(?:agency|consultancy|staffing|startup|limited company)\b/i, points: 1, reason: "Потенциальный тип бизнес-клиента" },
  { pattern: /\b(?:new project|project launch|expanding|growth|new client)\b/i, points: 1, reason: "Признак нового проекта или роста" },
];

const EXCLUDED_PAGE = /\b(template|free template|sample nda|nda template|download template|what is an nda|definition of|explained|how to write|guide to|example agreement|job description|course|training)\b/i;

export function getSearchThemes() {
  return Object.entries(SEARCH_THEMES).map(([id, theme]) => ({
    id, label: theme.label, products: theme.products,
  }));
}

export function buildLeadResults(organic, themeId) {
  const theme = SEARCH_THEMES[themeId];
  if (!theme) return [];

  const seen = new Set();
  return (Array.isArray(organic) ? organic : []).map((item) => {
    const title = String(item.title || "").slice(0, 300);
    const snippet = String(item.snippet || "").slice(0, 1200);
    const url = typeof item.link === "string" ? item.link : "";
    const text = title + " " + snippet;
    let parsedUrl;
    try { parsedUrl = new URL(url); } catch { parsedUrl = null; }
    const domain = parsedUrl ? parsedUrl.hostname.replace(/^www\./, "") : "";
    const excluded = EXCLUDED_PAGE.test(text);
    const matchedSignals = POSITIVE_SIGNALS.filter((signal) => signal.pattern.test(text));
    const explicitNeed = /\b(?:NDA required|sign an NDA|under NDA|subject to an NDA|confidentiality agreement required)\b/i.test(text);
    const score = excluded ? 0 : Math.min(10, matchedSignals.reduce((total, signal) => total + signal.points, 0));

    return {
      title, url, domain, snippet,
      sourceDate: String(item.date || ""),
      position: Number(item.position) || null,
      theme: theme.label,
      suggestedProducts: theme.products,
      score,
      signals: matchedSignals.map((signal) => signal.reason),
      excluded,
      explicitNeed,
      priority: score >= 7 ? "high" : score >= 4 ? "medium" : "low",
      qualification: excluded ? "Исключено: информационная страница или шаблон" :
        explicitNeed ? "Есть прямой сигнал потребности" :
        score >= 4 ? "Есть косвенные коммерческие сигналы — нужна проверка" :
        "Слабый сигнал — не считать подтверждённым лидом",
    };
  }).filter((item) => {
    if (!item.title || !item.url || item.excluded || seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  }).sort((a, b) => b.score - a.score);
}

export function getThemeQueries(themeId) {
  return SEARCH_THEMES[themeId]?.queries || [];
}
