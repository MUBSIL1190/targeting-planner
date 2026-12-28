const hits = new Map();
function limited(ip) {
  const now = Date.now(), hour = 3600000, max = Number(process.env.HOURLY_LIMIT) || 40;
  const recent = (hits.get(ip) || []).filter(t => now - t < hour);
  if (recent.length >= max) { hits.set(ip, recent); return true; }
  recent.push(now); hits.set(ip, recent); return false;
}
const clip = (s, n) => String(s || "").slice(0, n);

const LABELS = [
  "Campaign plan", "Strategy & budget", "Website amendments", "Launch checklist", "Creatives", "Ad copy",
  "Marketing overview", "Field", "Detail", "Primary goals", "Campaign strategy", "Phase", "Days", "Focus", "Budget",
  "Campaign structure", "Audience & targeting", "Activity", "Location and age", "Audience", "KPIs", "Measures", "Review",
  "Final strategy summary", "Area", "Recommended change", "Launch check", "Checkout and basket improvements", "Item",
  "Creative sizes & placements", "Assets", "Placement", "Ratio", "Dimensions", "Creative concept", "No.", "Direction",
  "First 3 seconds", "What to show", "Call to action", "Primary text", "Headlines",
  "Print / Save as PDF", "Download as HTML", "Copy as text", "Copied", "Retry",
  "Plan at a glance", "Daily budget", "Total budget", "Campaigns", "Main objective", "Why this budget", "Objective"
];

const GOAL_NAME = {
  "Sales or leads": "Sales or Leads",
  "Brand awareness": "Extra Reach",
  "App installs": "App Installs",
  "Followers and engagement": "Engagement",
  "Live stream viewers": "Live Viewers"
};

function langRule(lang) {
  if (lang && lang.toLowerCase() !== "auto") return "Write every text value in " + lang + ".";
  return "Detect the language of the business description and write every text value in that same language. If it is written in English letters but is really another language (for example Malayalam, Hindi, Tamil or Arabic typed in English letters), answer in that language using its own native script.";
}

function briefOf(b) {
  const days = Math.max(7, Math.min(90, Number(b.days) || 30));
  const bud = clip(b.bud, 12).trim();
  const cur = clip(b.cur, 6).trim() || "USD";
  const goal = clip(b.goal, 60) || "Sales or leads";
  const a = Math.round(days / 3), c = Math.round(2 * days / 3);
  const cc = days <= 14 ? [2, 2, 3, 1] : days <= 30 ? [4, 2, 4, 2] : days <= 60 ? [5, 3, 6, 2] : [6, 3, 8, 3];
  const total = cc.reduce((x, y) => x + y, 0);
  const ids = (from, n) => Array.from({ length: n }, (_, i) => "C" + String(from + i).padStart(2, "0"));
  const r1 = ids(1, cc[0]), r2 = ids(1 + cc[0], cc[1]), r3 = ids(1 + cc[0] + cc[1], cc[2]), r4 = ids(1 + cc[0] + cc[1] + cc[2], cc[3]);
  return {
    days, a, c, goal, cur, cc, total, r1, r2, r3, r4,
    goalName: GOAL_NAME[goal] || "Goal",
    text: [
      "Brand or business: " + (clip(b.brand, 80) || "not given"),
      "Interest, product and audience details: " + clip(b.aud, 900),
      "Location or markets: " + (clip(b.loc, 120) || "not given, so infer a sensible market from the details or write to be confirmed"),
      "Platform: " + (clip(b.plat, 60) || "Meta (Facebook and Instagram)"),
      "Goal: " + goal,
      "Daily budget: " + (bud ? bud + " " + cur + " per day" : "not given, so YOU must recommend a realistic daily budget in " + cur + " for this business, market and goal, and explain why"),
      "Duration: " + days + " days",
      "Website: " + (clip(b.web, 200) || "not given")
    ].join("\n")
  };
}

const COMMON = "You are a senior paid-media strategist at a performance marketing agency writing a client-ready campaign document. Be concrete and specific to this brand and product, not generic. Do not invent facts about the brand that are not in the brief: where something is unknown write \"to be confirmed\". Use plain, professional language. Money values use the given currency. Return ONLY valid JSON, no markdown.";

const FOUR = "The plan always has exactly four campaigns in this order: \"1 · Awareness\", \"2 · Traffic\", \"3 · {GOAL}\" and \"4 · Retargeting\". Retargeting starts after the testing phase and is funded from the goal campaign budget.";

function promptFor(part, b) {
  const br = briefOf(b);
  const four = FOUR.replace("{GOAL}", br.goalName);
  const head = COMMON + "\n\nBRIEF\n" + br.text + "\n\nLANGUAGE RULE: " + langRule(clip(b.lang, 40).trim()) + " Keep JSON keys in English.\n\n";
  if (part === "strategy") {
    return head + four + "\nSplit the " + br.days + " days into three phases: Testing (days 1-" + br.a + "), Optimization (days " + (br.a + 1) + "-" + br.c + ") and Scaling (days " + (br.c + 1) + "-" + br.days + ", results-driven, never automatic). Give budgets as numbers with the currency. The plan has exactly " + br.total + " creatives (" + br.cc.join(", ") + " across the four campaigns). If the daily budget was not given, recommend one yourself.\nReturn JSON of this shape:\n" +
`{"currency":"${br.cur}",
"intro":"2-3 sentences on what this campaign does for the brand",
"recommendation":{"daily":"recommended daily budget with currency","total":"total for the whole duration with currency","campaigns":"4","creatives":"${br.total}","objective":"the main campaign objective in the platform's wording","why":"2-3 sentences explaining why this budget, these objectives and this many creatives fit the business"},
"budget_line":"one sentence: launch daily budget split across the four campaigns and the total for the whole duration",
"overview":[{"field":"Client","detail":""},{"field":"Markets","detail":""},{"field":"Platforms","detail":""},{"field":"Language","detail":""},{"field":"Duration","detail":""},{"field":"Campaign structure","detail":""},{"field":"Creatives","detail":"${br.total} creatives and their formats"},{"field":"Reporting","detail":""},{"field":"Proposed launch spend","detail":""},{"field":"Budget ceiling","detail":"total ceiling for the duration; spend depends on confirmed results"}],
"goals":["measurable goal"] (4-6 items),
"phases":[{"phase":"1. Testing","days":"1-${br.a}","focus":"","budget":""},{"phase":"2. Optimization","days":"${br.a + 1}-${br.c}","focus":"","budget":""},{"phase":"3. Scaling","days":"${br.c + 1}-${br.days}","focus":"","budget":""}],
"budget_note":"how to review weekly; increase spend by up to 20% per approved step only on proven ads; when to reduce or pause; maximum cost per result and target return are to be confirmed before scaling",
"campaigns":[{"name":"1 · Awareness","objective":"platform objective, e.g. Awareness","budget":"daily budget","summary":"ad sets and placements","adsets":[{"name":"","detail":""}]}] (exactly four, in the order above),
"audiences":[{"activity":"campaign name","location_age":"","audience":"who to include and exclude"}] (one row per campaign, four rows),
"kpis":[{"activity":"campaign name","measures":"","review":"how often and what to do"}] (four rows),
"summary":"final strategy summary, 3-4 sentences"}`;
  }
  if (part === "website") {
    return head + "Describe what must change on the website or landing page before paid traffic starts, and a launch checklist. Adapt to the business type: for a shop talk about products, cart and checkout; for a service talk about pages, booking and lead forms.\nReturn JSON of this shape:\n" +
`{"intro":"1-2 sentences",
"areas":[{"area":"1. Homepage or landing page","change":"recommended change","check":"how to test it before launch"}] (exactly 6 rows: 1 homepage or landing page, 2 product or service pages, 3 checkout or lead form and payment, 4 pricing, delivery, offer and terms, 5 customer trust, 6 mobile speed and in-app browser testing),
"extras":[{"title":"improvement name","detail":"what to do"}] (3 items suited to this business, for example instalment payments, bundles, abandoned-cart or lead follow-up),
"checklist":[{"item":"Access and billing","detail":""},{"item":"Creative approval","detail":""},{"item":"Website","detail":""},{"item":"Tracking","detail":"pixel or conversion events"},{"item":"Product catalog or lead system","detail":""},{"item":"Local store or location","detail":"only if there is a physical location, otherwise another useful item"},{"item":"Budget","detail":"confirm release date, maximum cost per result, target return and total ceiling"}]}`;
  }
  if (part === "creatives") {
    return head + four + "\nDirect the ad creatives like a creative director briefing a video team. Use formats that fit the platform.\nReturn JSON of this shape:\n" +
`{"sizes":[{"assets":"C01-C${String(br.total).padStart(2, "0")}","placement":"","ratio":"","dimensions":""}] (3 rows for this platform),
"concept":{"title":"creative concept name","text":"4-6 sentences on the story, look and what to film"},
"groups":[{"stage":"01 · Awareness","note":"one sentence","items":[{"id":"C01","title":"short name","format":"9:16 and 4:5 · 15s","first3":"what happens in the first 3 seconds","show":"what to show, shot by shot, 2-3 sentences","cta":"button text"}]}]}
Exactly four groups in this order: "01 · Awareness" with exactly ${br.cc[0]} items (${br.r1.join(", ")}), "02 · Traffic" with exactly ${br.cc[1]} items (${br.r2.join(", ")}), "03 · ${br.goalName}" with exactly ${br.cc[2]} items (${br.r3.join(", ")}), "04 · Retargeting" with exactly ${br.cc[3]} items (${br.r4.join(", ")}). Use button texts the platform really offers, such as Learn More, Shop Now, Book Now, Sign Up, Get Directions.`;
  }
  if (part === "copy") {
    return head + four + "\nWrite ready-to-use ad copy for each campaign.\nReturn JSON of this shape:\n" +
`{"groups":[{"campaign":"1 · Awareness","primary":["primary text, 20-45 words, ready to paste"] (exactly 3),"headlines":["headline of at most 6 words"] (exactly 3)}]}
Exactly four groups in the order above.`;
  }
  if (part === "labels") {
    return "You translate interface labels. " + "BUSINESS DESCRIPTION (use it only to detect the language): " + clip(b.aud, 300) + "\nLANGUAGE RULE: " + langRule(clip(b.lang, 40).trim()) + "\nTranslate each of these English phrases. Return ONLY valid JSON: {\"rtl\":false,\"labels\":{}} where \"rtl\" is true only if the language is written right to left (Arabic, Hebrew, Persian, Urdu) and \"labels\" uses each English phrase exactly as a key with its translation as the value.\nPhrases: " + JSON.stringify(LABELS);
  }
  return null;
}

const MODELS = [
  process.env.MODEL || "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
];

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ error: "rate_limited" });
  const b = req.body || {};
  if (!clip(b.aud, 900).trim()) return res.status(400).json({ error: "missing details" });
  const part = clip(b.part, 20) || "strategy";
  const prompt = promptFor(part, b);
  if (!prompt) return res.status(400).json({ error: "unknown part" });

  let lastStatus = 0;
  let lastDetail = "";
  for (const model of MODELS) {
    try {
      const r = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": process.env.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", maxOutputTokens: 8000 },
          }),
        }
      );
      if (r.ok) {
        const data = await r.json();
        const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
        const text = parts.map(p => p.text || "").join("");
        const clean = text.replace(/```json|```/g, "").trim();
        try {
          return res.status(200).json(JSON.parse(clean));
        } catch (e) {
          lastStatus = 200;
          lastDetail = "bad_json from " + model;
          continue;
        }
      }
      lastStatus = r.status;
      lastDetail = model + ": " + (await r.text().catch(() => "")).slice(0, 200);
      if ([404, 429, 500, 503].includes(r.status)) continue;
      break;
    } catch (e) {
      lastDetail = model + ": network error";
    }
  }
  return res.status(502).json({ error: "upstream_" + lastStatus, detail: lastDetail });
};
