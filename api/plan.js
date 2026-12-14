const hits = new Map();
function limited(ip) {
  const now = Date.now(), hour = 3600000, max = Number(process.env.HOURLY_LIMIT) || 10;
  const recent = (hits.get(ip) || []).filter(t => now - t < hour);
  if (recent.length >= max) { hits.set(ip, recent); return true; }
  recent.push(now); hits.set(ip, recent); return false;
}
const clip = (s, n) => String(s || "").slice(0, n);

const LABEL_KEYS = [
  "Summary", "Your ad plan", "Why run ads", "Starting budget", "Daily budget", "Test period",
  "Total test budget", "Then scale", "Expected results", "Low", "High",
  "Estimates only, not guaranteed. Real results depend on your offer, creative and competition.",
  "Who to target",
  "Start with the main age group, then test the second one as a separate ad set.",
  "Interests to select",
  "Search for these in the detailed targeting of the platform. Add the first few, then test others one at a time.",
  "Behaviors and demographics", "Keywords",
  "For search ads, video titles, descriptions and captions. Click a keyword to copy it.",
  "Hashtags", "Exclude these", "Removing them stops wasted spend.",
  "Custom and lookalike audiences", "Where to show ads",
  "Creative mix", "Creative direction", "Big idea", "Tone", "Visual style", "Hooks",
  "Headlines", "Ad texts", "Call to action", "Video script", "Do", "Do not",
  "Content angles that fit this audience", "Budget split", "How to test it", "Watch out for",
  "Main age group", "Also test", "Gender", "Income level", "Languages", "Devices",
  "Best times to run", "Copy full plan", "Copied"
];

const SCHEMA = `Return ONLY valid JSON, no markdown, with this shape:
{"rtl":false,
"labels":{},
"summary":"2 sentences: who to reach and the best approach",
"ad_plan":{
 "objective":"campaign objective in the platform's own wording",
 "why_ads":"2-3 sentences: the concrete benefit this business gets from running ads",
 "budget":{"currency":"e.g. AED, USD, INR","daily_start":0,"test_days":0,"test_total":0,"scale_after":"when and how to raise the budget"},
 "expected_results":[{"metric":"e.g. Reach, Clicks, Leads, Sales","low":"number or range","high":"number or range"}] (3-5 items),
 "creative_mix":[{"format":"e.g. 15s vertical video, single image, carousel","count":0,"purpose":"what this creative does"}] (3-5 items),
 "creative_direction":{"big_idea":"...","tone":"...","visual_style":"...","hooks":["first 3 seconds or first line"] (4-6),"headlines":["..."] (4-6),"primary_texts":["ready to use ad text"] (3-4),"ctas":["button or call to action"] (3-4),"video_script":[{"time":"0-3s","scene":"..."}] (4-6),"do":["..."] (3-4),"dont":["..."] (3-4)}},
"audience":{"age_primary":"e.g. 25-34 (reason)","age_secondary":"...","gender":"...","income":"...","languages":"...","devices":"...","best_times":"..."},
"interests":[{"name":"exact interest name as it appears in ad platform targeting","why":"short reason"}] (8-12 items),
"behaviors":[{"name":"behavior or demographic option","why":"..."}] (4-6),
"keywords":[{"term":"search or video keyword","intent":"buyer / researcher / casual"}] (12-16),
"hashtags":["#..."] (8-10),
"exclusions":["..."] (4-6),
"custom_audiences":["e.g. website visitors 30 days","lookalike 1% of buyers"] (3-5),
"placements":["..."] (3-5),
"content_angles":[{"angle":"...","detail":"hook idea"}] (3-4),
"budget_split":[{"stage":"Testing","percent":30},{"stage":"Scaling winners","percent":50},{"stage":"Retargeting","percent":20}],
"test_plan":["step"] (4-5),
"risks":["policy or targeting limits, e.g. restricted categories, small audience"] (2-4)}
Rules for the extra fields: "rtl" is true only if the answer language is written right to left (Arabic, Hebrew, Persian, Urdu). "labels" is an object that uses each of these English phrases exactly as a key and gives its translation in the answer language as the value: ${JSON.stringify(LABEL_KEYS)}
Rules for ad_plan: budget numbers are plain numbers in the currency of the given location (if no location is given, use USD). Pick a realistic starting daily budget for a small test, not a huge one. Expected results must be cautious, realistic ranges for that budget over the test period, never promises.`;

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
  const aud = clip(b.aud, 500).trim();
  if (!aud) return res.status(400).json({ error: "missing audience" });
  const lang = clip(b.lang, 40).trim();
  const langRule = lang && lang.toLowerCase() !== "auto"
    ? "Write every text value in " + lang + "."
    : "Detect the language of the audience description above and write every text value in that same language. If it is written in English letters but is really another language (for example Malayalam, Hindi, Tamil or Arabic typed in English letters), answer in that language using its own native script.";
  const prompt = `You are an expert paid-social and search media planner and creative strategist. Build a complete targeting and ad plan.
Audience or interest: ${aud}
Platform: ${clip(b.plat, 60)}
Goal: ${clip(b.goal, 60)}
Location: ${clip(b.loc, 80) || "not specified"}
Use real targeting option names the platform commonly offers. Be specific, not generic.
LANGUAGE RULE: ${langRule} Keep the JSON keys in English. For interests, write the name in English exactly as the ad platform shows it, followed by a translation in brackets. Write keywords and hashtags in the answer language, mixed with English terms that people really search for in that market.
${SCHEMA}`;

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
            generationConfig: { responseMimeType: "application/json", maxOutputTokens: 14000 },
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
