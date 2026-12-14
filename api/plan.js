const hits = new Map();
function limited(ip) {
  const now = Date.now(), hour = 3600000, max = Number(process.env.HOURLY_LIMIT) || 10;
  const recent = (hits.get(ip) || []).filter(t => now - t < hour);
  if (recent.length >= max) { hits.set(ip, recent); return true; }
  recent.push(now); hits.set(ip, recent); return false;
}
const clip = (s, n) => String(s || "").slice(0, n);
const SCHEMA = `Return ONLY valid JSON, no markdown, with this shape:
{"summary":"2 sentences: who to reach and the best approach",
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
"risks":["policy or targeting limits, e.g. restricted categories, small audience"] (2-4)}`;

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
  const prompt = `You are an expert paid-social and search media planner. Build a complete targeting plan.
Audience or interest: ${aud}
Platform: ${clip(b.plat, 60)}
Goal: ${clip(b.goal, 60)}
Location: ${clip(b.loc, 80) || "not specified"}
Use real targeting option names the platform commonly offers. Be specific, not generic. Write in English.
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
