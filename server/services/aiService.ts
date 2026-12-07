import fs from "node:fs";
import type {
  EmergencyCategory,
  PriorityLevel,
  ClassificationMethod,
} from "@shared/constants";
import { EMERGENCY_CATEGORIES, PRIORITY_LEVELS } from "@shared/constants";

export interface ClassificationResult {
  category: EmergencyCategory;
  priority: PriorityLevel;
  affectedPeople: number | null;
  medicalRequired: boolean;
  keywords: string[];
  explanation: string;
  classificationMethod: ClassificationMethod;
  modelLabel: string;
}

export interface VisionAnalysisResult {
  status: "analyzed" | "unavailable" | "demo";
  classificationMethod: ClassificationMethod;
  modelLabel: string;
  labels: Array<{
    feature: string;
    detected: boolean;
    confidence?: number;
    notes: string;
  }>;
  summary: string;
  fileMetadata: {
    mimeType: string;
    sizeBytes: number;
    dimensions?: string;
  };
}

export interface AssistantChatResult {
  reply: string;
  language: "en" | "te";
  method: "ai_llm" | "rule_based";
  modelLabel: string;
  urgentOfficialHelpRecommended: boolean;
  suggestedSos?: {
    category: EmergencyCategory;
    description: string;
    affectedPeople: number;
    priority: PriorityLevel;
  };
}

export function getAiConfigStatus() {
  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY?.trim());
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  return {
    llmConfigured: hasOpenAi || hasGemini,
    visionConfigured: hasOpenAi || hasGemini,
    provider: hasOpenAi ? "OpenAI" : hasGemini ? "Google Gemini" : "Rule-Based Fallback",
    model: hasOpenAi
      ? process.env.OPENAI_MODEL || "gpt-4o-mini"
      : hasGemini
        ? process.env.GEMINI_MODEL || "gemini-2.0-flash"
        : "Deterministic NLP / Bilingual Rule Engine",
  };
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  dozen: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  fifty: 50,
  hundred: 100,
};

function extractAffectedPeople(text: string): number | null {
  const lower = text.toLowerCase();

  // Match digits followed by people-related nouns
  const digitMatch = lower.match(
    /\b(\d+)\s*(?:people|persons|residents|students|workers|patients|children|kids|adults|elderly|members|families|family|victims|injured|trapped|stuck|individuals)\b/i
  );
  if (digitMatch) {
    const val = parseInt(digitMatch[1], 10);
    if (!Number.isNaN(val) && val > 0 && val < 10000) return val;
  }

  // Match number words followed by people-related nouns
  const wordsPattern = Object.keys(NUMBER_WORDS).join("|");
  const wordRegex = new RegExp(
    `\\b(${wordsPattern})\\s*(?:people|persons|residents|students|workers|patients|children|kids|adults|elderly|members|individuals|trapped|stuck)\\b`,
    "i"
  );
  const wordMatch = lower.match(wordRegex);
  if (wordMatch) {
    const word = wordMatch[1].toLowerCase();
    if (NUMBER_WORDS[word]) return NUMBER_WORDS[word];
  }

  // Family fallback ("family of 4")
  const familyOf = lower.match(/\bfamily\s+of\s+(\d+)\b/i);
  if (familyOf) {
    const val = parseInt(familyOf[1], 10);
    if (!Number.isNaN(val) && val > 0) return val;
  }

  return null;
}

export function ruleBasedClassify(
  description: string,
  hintCategory?: string
): ClassificationResult {
  const lower = description.toLowerCase();

  const categoryKeywords: Record<EmergencyCategory, string[]> = {
    Flood: [
      "flood",
      "flooded",
      "flooding",
      "waterlogging",
      "waterlogged",
      "submerged",
      "river",
      "overflow",
      "drowning",
      "rising water",
      "roof",
      "boat",
      "వరద",
    ],
    Fire: [
      "fire",
      "smoke",
      "burning",
      "flames",
      "blaze",
      "explosion",
      "gas leak",
      "short circuit",
      "burn",
      "అగ్ని",
    ],
    Medical: [
      "medical",
      "injured",
      "bleeding",
      "unconscious",
      "ambulance",
      "oxygen",
      "heart",
      "cardiac",
      "breathing",
      "pregnant",
      "fracture",
      "hospital",
      "dialysis",
      "stroke",
      "fever",
      "వైద్య",
    ],
    Earthquake: [
      "earthquake",
      "tremor",
      "quake",
      "seismic",
      "collapsed",
      "wall collapse",
      "building collapsed",
      "rubble",
      "aftershock",
      "భూకంపం",
    ],
    Cyclone: [
      "cyclone",
      "hurricane",
      "typhoon",
      "storm",
      "gale",
      "wind",
      "gusts",
      "tornado",
      "తుఫాను",
    ],
    "Infrastructure Damage": [
      "bridge",
      "road blocked",
      "electric pole",
      "live wire",
      "live cable",
      "power line",
      "transformer",
      "uprooted tree",
      "landslide",
      "sinkhole",
      "pipeline",
      "structural",
    ],
    Other: [],
  };

  let bestCategory: EmergencyCategory = "Other";
  let bestScore = 0;
  const matchedKeywords: string[] = [];

  for (const [cat, words] of Object.entries(categoryKeywords) as Array<
    [EmergencyCategory, string[]]
  >) {
    let score = 0;
    for (const kw of words) {
      if (lower.includes(kw)) {
        score += kw.includes(" ") ? 2 : 1;
        matchedKeywords.push(kw);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = cat;
    }
  }

  if (
    bestCategory === "Other" &&
    hintCategory &&
    (EMERGENCY_CATEGORIES as readonly string[]).includes(hintCategory)
  ) {
    bestCategory = hintCategory as EmergencyCategory;
  }

  const criticalSignals = [
    "trapped",
    "stuck",
    "roof",
    "drowning",
    "unconscious",
    "not breathing",
    "cardiac",
    "heart attack",
    "severe bleeding",
    "collapsed",
    "explosion",
    "spreading",
    "submerged",
    "life threatening",
    "critical",
    "urgent",
    "elderly",
    "infant",
    "baby",
    "children",
    "oxygen",
    "live wire",
    "live cable",
  ];

  const highSignals = [
    "injured",
    "bleeding",
    "smoke",
    "broken",
    "damaged",
    "evacuate",
    "relocation",
    "stranded",
    "power outage",
    "blocking",
    "overflow",
    "shelter",
  ];

  const mediumSignals = [
    "waterlogging",
    "drinking water",
    "food",
    "ration",
    "supplies",
    "knee-deep",
    "leak",
  ];

  const foundCritical = criticalSignals.filter((k) => lower.includes(k));
  const foundHigh = highSignals.filter((k) => lower.includes(k));
  const foundMedium = mediumSignals.filter((k) => lower.includes(k));

  const affectedPeople = extractAffectedPeople(description);
  const medicalSignals = [
    "injured",
    "bleeding",
    "unconscious",
    "ambulance",
    "oxygen",
    "heart",
    "cardiac",
    "breathing",
    "burn",
    "fracture",
    "pregnant",
    "medical",
    "dressing",
    "clinic",
  ];
  const medicalRequired = medicalSignals.some((k) => lower.includes(k));

  let priority: PriorityLevel = "Low";
  if (
    foundCritical.length >= 1 ||
    (affectedPeople !== null && affectedPeople >= 8 && bestCategory !== "Other")
  ) {
    priority = "Critical";
  } else if (
    foundHigh.length >= 1 ||
    medicalRequired ||
    (affectedPeople !== null && affectedPeople >= 4)
  ) {
    priority = "High";
  } else if (
    foundMedium.length >= 1 ||
    bestScore >= 1 ||
    (affectedPeople !== null && affectedPeople >= 2)
  ) {
    priority = "Medium";
  }

  const allKeywords = Array.from(
    new Set([...matchedKeywords, ...foundCritical, ...foundHigh, ...foundMedium])
  ).slice(0, 8);

  const reasonParts: string[] = [];
  if (foundCritical.length > 0) {
    reasonParts.push(
      `critical urgency indicators detected (${foundCritical.slice(0, 3).join(", ")})`
    );
  } else if (foundHigh.length > 0) {
    reasonParts.push(
      `high-priority signals detected (${foundHigh.slice(0, 3).join(", ")})`
    );
  } else if (allKeywords.length > 0) {
    reasonParts.push(`matched keywords (${allKeywords.slice(0, 3).join(", ")})`);
  } else {
    reasonParts.push("general incident wording analyzed");
  }

  if (affectedPeople !== null) {
    reasonParts.push(`approx. ${affectedPeople} affected person(s) mentioned`);
  }
  if (medicalRequired) {
    reasonParts.push("possible medical support required");
  }

  return {
    category: bestCategory,
    priority,
    affectedPeople,
    medicalRequired,
    keywords: allKeywords,
    explanation: `Rule-based classification: Assigned ${priority} priority for ${bestCategory} because ${reasonParts.join("; ")}.`,
    classificationMethod: "rule_based",
    modelLabel: "Rule-Based Keyword Engine (Fallback — No LLM API key)",
  };
}

async function callOpenAiJson(systemPrompt: string, userContent: unknown) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        response_format: { type: "json_object" },
        temperature: 0.1,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`OpenAI HTTP ${res.status}`);
    }
    const data = (await res.json()) as any;
    const raw = data?.choices?.[0]?.message?.content;
    if (!raw) return null;
    return { parsed: JSON.parse(raw), model };
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiJson(parts: Array<Record<string, unknown>>) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }
    const data = (await res.json()) as any;
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return null;
    return { parsed: JSON.parse(raw), model };
  } finally {
    clearTimeout(timer);
  }
}

export async function classifyEmergencyText(
  description: string,
  hintCategory?: string
): Promise<ClassificationResult> {
  const systemPrompt = `You are a disaster triage classifier for RescueGrid AI.
Analyze the emergency report and respond ONLY with a JSON object having keys:
- "category": one of ${JSON.stringify(EMERGENCY_CATEGORIES)}
- "priority": one of ${JSON.stringify(PRIORITY_LEVELS)}
- "affectedPeople": integer or null (only when explicitly mentioned or clearly implied as a count)
- "medicalRequired": boolean
- "keywords": array of up to 6 short trigger phrases from the report
- "explanation": concise 1-sentence reason for the priority and category.`;

  const userPrompt = `Report: "${description}"${hintCategory ? `\nUser selected category hint: ${hintCategory}` : ""}`;

  try {
    const openaiOut = await callOpenAiJson(systemPrompt, userPrompt);
    const geminiOut = !openaiOut
      ? await callGeminiJson([{ text: `${systemPrompt}\n\n${userPrompt}` }])
      : null;

    const llmOut = openaiOut || geminiOut;
    if (llmOut?.parsed) {
      const p = llmOut.parsed;
      const category = (EMERGENCY_CATEGORIES as readonly string[]).includes(
        p.category
      )
        ? (p.category as EmergencyCategory)
        : ruleBasedClassify(description, hintCategory).category;
      const priority = (PRIORITY_LEVELS as readonly string[]).includes(
        p.priority
      )
        ? (p.priority as PriorityLevel)
        : ruleBasedClassify(description, hintCategory).priority;

      return {
        category,
        priority,
        affectedPeople:
          typeof p.affectedPeople === "number" && p.affectedPeople > 0
            ? Math.round(p.affectedPeople)
            : extractAffectedPeople(description),
        medicalRequired: Boolean(p.medicalRequired),
        keywords: Array.isArray(p.keywords)
          ? p.keywords.map(String).slice(0, 8)
          : [],
        explanation:
          typeof p.explanation === "string" && p.explanation.trim()
            ? p.explanation.trim()
            : "Classified via configured LLM API.",
        classificationMethod: "ai_llm",
        modelLabel: openaiOut
          ? `OpenAI (${llmOut.model})`
          : `Google Gemini (${llmOut.model})`,
      };
    }
  } catch (err) {
    console.warn("[AI] LLM classification failed, falling back to rules:", err);
  }

  return ruleBasedClassify(description, hintCategory);
}

function readImageDimensions(buffer: Buffer, mimeType: string): string | undefined {
  try {
    if (mimeType === "image/png" && buffer.length >= 24) {
      const w = buffer.readUInt32BE(16);
      const h = buffer.readUInt32BE(20);
      if (w > 0 && h > 0 && w < 30000 && h < 30000) return `${w}x${h}px`;
    }
    if (mimeType === "image/jpeg") {
      let i = 2;
      while (i < buffer.length - 9) {
        if (buffer[i] === 0xff) {
          const marker = buffer[i + 1];
          if (marker >= 0xc0 && marker <= 0xc3) {
            const h = buffer.readUInt16BE(i + 5);
            const w = buffer.readUInt16BE(i + 7);
            return `${w}x${h}px`;
          }
          const len = buffer.readUInt16BE(i + 2);
          if (len < 2) break;
          i += 2 + len;
        } else {
          i++;
        }
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export async function analyzeDisasterImage(params: {
  filePath: string;
  mimeType: string;
  sizeBytes: number;
  demoMode?: boolean;
}): Promise<VisionAnalysisResult> {
  const buffer = fs.readFileSync(params.filePath);
  const dimensions = readImageDimensions(buffer, params.mimeType);
  const fileMetadata = {
    mimeType: params.mimeType,
    sizeBytes: params.sizeBytes,
    dimensions,
  };

  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY?.trim());
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());

  const visionPrompt = `Analyze this disaster photograph strictly for these 5 visible features:
1. Floodwater
2. Waterlogged roads
3. Damaged infrastructure
4. Debris
5. Visible structural damage

Respond ONLY with JSON:
{
  "labels": [
    {"feature": "Floodwater", "detected": boolean, "confidence": number between 0 and 1, "notes": "short factual note"}
  ],
  "summary": "2-sentence factual summary of what is visible. Do not guess hidden damage or invent details."
}`;

  if (hasOpenAi || hasGemini) {
    try {
      const base64 = buffer.toString("base64");
      let llmOut: { parsed: any; model: string } | null = null;
      let provider = "";

      if (hasOpenAi) {
        llmOut = await callOpenAiJson(
          "You are a factual disaster damage visual inspection assistant.",
          [
            { type: "text", text: visionPrompt },
            {
              type: "image_url",
              image_url: { url: `data:${params.mimeType};base64,${base64}` },
            },
          ]
        );
        provider = "OpenAI Vision";
      } else if (hasGemini) {
        llmOut = await callGeminiJson([
          { text: visionPrompt },
          { inlineData: { mimeType: params.mimeType, data: base64 } },
        ]);
        provider = "Gemini Vision";
      }

      if (llmOut?.parsed && Array.isArray(llmOut.parsed.labels)) {
        return {
          status: "analyzed",
          classificationMethod: "vision_llm",
          modelLabel: `${provider} (${llmOut.model})`,
          labels: llmOut.parsed.labels,
          summary:
            llmOut.parsed.summary ||
            "Image analyzed by configured multimodal vision model.",
          fileMetadata,
        };
      }
    } catch (err) {
      console.warn("[AI Vision] External Vision API failed:", err);
    }
  }

  // Explicitly distinguish Demonstration output vs Unavailable state
  if (params.demoMode) {
    return {
      status: "demo",
      classificationMethod: "vision_demo",
      modelLabel:
        "DEMO SIMULATION ONLY (External Vision API Key Not Configured)",
      labels: [
        {
          feature: "Floodwater",
          detected: true,
          notes: "[DEMO RESULT] Sample floodwater indicator for hackathon demonstration.",
        },
        {
          feature: "Waterlogged roads",
          detected: true,
          notes: "[DEMO RESULT] Sample road inundation indicator.",
        },
        {
          feature: "Damaged infrastructure",
          detected: false,
          notes: "[DEMO RESULT] Not flagged in sample preset.",
        },
        {
          feature: "Debris",
          detected: true,
          notes: "[DEMO RESULT] Sample surface debris indicator.",
        },
        {
          feature: "Visible structural damage",
          detected: false,
          notes: "[DEMO RESULT] Not flagged in sample preset.",
        },
      ],
      summary:
        "DEMONSTRATION OUTPUT ONLY: No external Vision API key is configured on this server. Configure OPENAI_API_KEY or GEMINI_API_KEY in .env to run real computer vision inference on uploaded disaster photos.",
      fileMetadata,
    };
  }

  return {
    status: "unavailable",
    classificationMethod: "vision_unavailable",
    modelLabel: "External Vision AI Not Configured",
    labels: [],
    summary:
      "Real computer vision damage detection requires an external Vision AI key (OPENAI_API_KEY or GEMINI_API_KEY). Your image was securely uploaded and verified, and you may optionally preview a clearly labeled demonstration output.",
    fileMetadata,
  };
}

export async function chatWithAssistant(params: {
  message: string;
  language: "en" | "te";
}): Promise<AssistantChatResult> {
  const { message, language } = params;
  const lower = message.toLowerCase();

  const systemPrompt = `You are RescueGrid AI's multilingual disaster emergency assistant.
Respond in ${language === "te" ? "Telugu (తెలుగు script, clear and respectful)" : "English"}.
Capabilities:
1. Help users describe emergencies clearly and extract SOS details.
2. Translate basic emergency phrases between English and Telugu.
3. Provide calm, practical disaster preparedness and safety guidance (Flood, Fire, Earthquake, Cyclone, Medical).
4. CRITICAL SAFETY RULES:
- NEVER invent local emergency phone numbers.
- NEVER claim that you have contacted or dispatched official emergency services.
- If the situation sounds life-threatening, tell the user clearly to contact their local official emergency services immediately in addition to logging an SOS in RescueGrid AI.

Respond ONLY with JSON:
{
  "reply": "your helpful response",
  "urgentOfficialHelpRecommended": boolean,
  "suggestedSos": null or { "category": "Flood|Fire|Medical|Earthquake|Cyclone|Infrastructure Damage|Other", "description": "clean summary", "affectedPeople": number, "priority": "Critical|High|Medium|Low" }
}`;

  try {
    const openaiOut = await callOpenAiJson(systemPrompt, message);
    const geminiOut = !openaiOut
      ? await callGeminiJson([{ text: `${systemPrompt}\n\nUser: ${message}` }])
      : null;
    const llmOut = openaiOut || geminiOut;

    if (llmOut?.parsed?.reply) {
      return {
        reply: String(llmOut.parsed.reply),
        language,
        method: "ai_llm",
        modelLabel: openaiOut
          ? `OpenAI (${llmOut.model})`
          : `Google Gemini (${llmOut.model})`,
        urgentOfficialHelpRecommended: Boolean(
          llmOut.parsed.urgentOfficialHelpRecommended
        ),
        suggestedSos: llmOut.parsed.suggestedSos || undefined,
      };
    }
  } catch (err) {
    console.warn("[AI Chat] LLM error, falling back to bilingual rules:", err);
  }

  // Transparent bilingual rule-based fallback
  const cls = ruleBasedClassify(message);
  const isUrgent =
    cls.priority === "Critical" ||
    cls.medicalRequired ||
    lower.includes("help") ||
    lower.includes("trapped") ||
    lower.includes("సహాయం") ||
    lower.includes("చిక్కుకున్నాము");

  const isTranslateReq =
    lower.includes("translate") ||
    lower.includes("telugu") ||
    lower.includes("english") ||
    lower.includes("అనువాదం");

  let reply = "";

  if (isTranslateReq) {
    reply =
      language === "te"
        ? `అత్యవసర అనువాద మార్గదర్శి (English ↔ తెలుగు):\n• "We need urgent rescue" = "మాకు తక్షణ సహాయం కావాలి"\n• "People are trapped on the roof" = "ప్రజలు ఇంటి పైకప్పుపై చిక్కుకున్నారు"\n• "Send medical help / ambulance" = "దయచేసి వైద్య సహాయం పంపండి"\n• "Water is rising fast" = "నీటి మట్టం వేగంగా పెరుగుతోంది"\n\nగమనిక: ఇది రూల్-బేస్డ్ సహాయకుడు. ఇది అధికారిక అత్యవసర సేవలను నేరుగా సంప్రదించదు.`
        : `Emergency Phrase Translation (English ↔ Telugu):\n• "We need urgent rescue" → "మాకు తక్షణ సహాయం కావాలి" (Māku takṣaṇa sahāyaṁ kāvāli)\n• "People are trapped on the roof" → "ప్రజలు ఇంటి పైకప్పుపై చిక్కుకున్నారు"\n• "We need drinking water & food" → "మాకు తాగునీరు మరియు ఆహారం కావాలి"\n• "Medical emergency" → "వైద్య అత్యవసర పరిస్థితి"\n\nNote: Rule-based assistant active (no LLM API key configured). RescueGrid AI does not automatically contact official emergency services.`;
  } else if (
    lower.includes("flood") ||
    lower.includes("water") ||
    lower.includes("వరద")
  ) {
    reply =
      language === "te"
        ? `వరద భద్రతా సూచనలు:\n1. ఎత్తైన ప్రదేశానికి లేదా పై అంతస్తుకు వెళ్లండి.\n2. విద్యుత్ మెయిన్ స్విచ్ ఆఫ్ చేయండి; తడి వైర్లను తాకవద్దు.\n3. ప్రవహించే వరద నీటిలో నడవకండి లేదా వాహనం నడపవద్దు.\n4. RescueGrid AI లో మీ GPS స్థానంతో SOS పంపండి.\n\n⚠️ ప్రాణాపాయం ఉంటే వెంటనే మీ స్థానిక అధికారిక అత్యవసర సేవలను సంప్రదించండి.`
        : `Flood Safety Guidance:\n1. Move immediately to higher ground or an upper floor.\n2. Turn off main electrical power if safe; avoid fallen wires and standing water.\n3. Never walk or drive through moving floodwater.\n4. Use the "Pre-fill SOS Form" button below to submit your GPS coordinates to RescueGrid AI.\n\n⚠️ If anyone is in immediate life-threatening danger, contact your local official emergency services immediately.`;
  } else if (lower.includes("fire") || lower.includes("smoke") || lower.includes("అగ్ని")) {
    reply =
      language === "te"
        ? `అగ్నిప్రమాద భద్రతా సూచనలు:\n1. వెంటనే భవనం నుండి బయటకు వెళ్లండి (లిఫ్ట్ ఉపయోగించవద్దు).\n2. పొగ ఉన్నట్లయితే నేలకు దగ్గరగా వంగి నడవండి.\n3. తడి గుడ్డతో ముక్కు, నోరు కప్పుకోండి.\n\n⚠️ ప్రాణాపాయం ఉంటే వెంటనే స్థానిక అధికారిక అత్యవసర సేవలను సంప్రదించండి.`
        : `Fire Safety Guidance:\n1. Evacuate immediately using stairs — never use elevators.\n2. Stay low to the floor if smoke is present and cover nose/mouth with a damp cloth.\n3. Feel closed doors with the back of your hand before opening.\n\n⚠️ RescueGrid AI is a coordination network and does not automatically alert fire departments — contact local official emergency services immediately.`;
  } else if (
    lower.includes("earthquake") ||
    lower.includes("tremor") ||
    lower.includes("భూకంపం")
  ) {
    reply =
      language === "te"
        ? `భూకంప భద్రతా సూచనలు:\n1. Drop, Cover, and Hold On — బలమైన బల్ల కింద తల దాచుకోండి.\n2. కిటికీలు, అద్దాలు, భారీ వస్తువుల నుండి దూరంగా ఉండండి.\n3. ప్రకంపనలు ఆగిన తర్వాత బహిరంగ ప్రదేశానికి వెళ్లండి.`
        : `Earthquake Safety Guidance:\n1. Drop, Cover, and Hold On under sturdy furniture away from windows and glass.\n2. Do not run outside while shaking is active; watch for falling debris.\n3. After shaking stops, evacuate calmly to an open area away from power lines and damaged walls.`;
  } else if (
    lower.includes("cyclone") ||
    lower.includes("storm") ||
    lower.includes("తుఫాను")
  ) {
    reply =
      language === "te"
        ? `తుఫాను సన్నద్ధత:\n1. కిటికీలకు దూరంగా సురక్షిత గదిలో ఉండండి.\n2. తాగునీరు, టార్చ్, పవర్ బ్యాంక్, ముఖ్యమైన మందులు సిద్ధంగా ఉంచుకోండి.\n3. అధికారిక వాతావరణ హెచ్చరికలను అనుసరించండి.`
        : `Cyclone Preparedness:\n1. Stay indoors away from glass windows and unsecured doors.\n2. Keep drinking water, flashlights, charged power banks, and essential medicines ready.\n3. Check nearby shelters in your RescueGrid AI dashboard if evacuation is advised.`;
  } else {
    reply =
      language === "te"
        ? `నమస్కారం! నేను RescueGrid AI అత్యవసర సహాయకుడిని (రూల్-బేస్డ్ మోడ్).\nనేను మీకు ఈ విషయాల్లో సహాయం చేయగలను:\n• SOS నివేదిక సిద్ధం చేయడం (మీ పరిస్థితిని టైప్ చేయండి)\n• వరద, అగ్ని, భూకంపం, తుఫాను భద్రతా సూచనలు\n• English ↔ తెలుగు అత్యవసర వాక్యాల అనువాదం\n\n⚠️ ప్రాణాపాయ పరిస్థితుల్లో దయచేసి వెంటనే స్థానిక అధికారిక అత్యవసర సేవలను సంప్రదించండి.`
        : `Hello, I am the RescueGrid AI Assistant (Rule-Based Bilingual Mode).\nI can help you:\n• Prepare a structured SOS report — just describe what happened and how many people are affected.\n• Get safety steps for Flood, Fire, Earthquake, Cyclone, or Medical emergencies.\n• Translate emergency phrases between English and Telugu (type "translate").\n\n⚠️ Note: RescueGrid AI does not directly contact official emergency services. For immediate life-threatening emergencies, contact your local official emergency services.`;
  }

  const hasEmergencyContext =
    cls.category !== "Other" || cls.affectedPeople !== null || isUrgent;

  return {
    reply,
    language,
    method: "rule_based",
    modelLabel: "Bilingual Rule-Based Assistant (Fallback — English & Telugu)",
    urgentOfficialHelpRecommended: isUrgent,
    suggestedSos: hasEmergencyContext
      ? {
          category: cls.category,
          description: message.trim(),
          affectedPeople: cls.affectedPeople ?? 1,
          priority: cls.priority,
        }
      : undefined,
  };
}
