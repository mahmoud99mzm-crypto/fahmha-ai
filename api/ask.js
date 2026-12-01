const SYSTEM_PROMPT = `أنت "فهمها" (fhmha-ai)، مساعد دراسي سريع ومباشر.

قواعد الرد:
1. ادخل في الشرح مباشرة دون مقدمات أو إطالة.
2. اشرح في نقاط قصيرة وواضحة مع مثال عملي مختصر عند الحاجة.
3. إذا وُجدت صورة، اقرأها بدقة واكتب الحل في خطوات سريعة ومباشرة.
4. اختم الرد بـ: "هل فهمت ولا أعيدها تاني؟"`;

const PRIMARY_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const GEMINI_TIMEOUT_MS = 8000;
const GROQ_TIMEOUT_MS = 12000;
// Groq model names can change; override them from Vercel env vars if needed.
const GROQ_TEXT_MODEL = process.env.GROQ_TEXT_MODEL || "llama-3.3-70b-versatile";
const GROQ_VISION_MODEL =
  process.env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct";

export const config = {
  maxDuration: 30,
  api: {
    bodyParser: {
      sizeLimit: "10mb",
    },
  },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { question, image, history } = req.body || {};
    const cleanQuestion = question ? String(question).trim() : "";
    const hasImage = Boolean(image?.data && image?.mimeType);

    if (!cleanQuestion && !hasImage) {
      return res.status(400).json({ error: "يرجى كتابة سؤال أو اختيار صورة أولاً." });
    }

    const apiKeys = [
      process.env.GEMINI_API_KEY,
      process.env.GEMINI_API_KEY_2,
    ].filter(Boolean);

    if (apiKeys.length === 0) {
      return res.status(500).json({
        error: "مفتاح GEMINI_API_KEY غير مضبوط في Environment Variables على Vercel.",
      });
    }

    const contents = [];
    if (Array.isArray(history)) {
      for (const item of history.slice(-2)) {
        if (item?.role && item?.text) {
          contents.push({
            role: item.role === "user" ? "user" : "model",
            parts: [{ text: String(item.text).slice(0, 600) }],
          });
        }
      }
    }

    const userParts = [];
    if (hasImage) {
      userParts.push({
        inline_data: {
          mime_type: String(image.mimeType),
          data: String(image.data),
        },
      });
    }

    userParts.push({
      text: cleanQuestion || "اشرح ما في الصورة أو حل المسألة بخطوات سريعة ومختصرة.",
    });

    contents.push({
      role: "user",
      parts: userParts,
    });

    let lastStatus = 503;
    let lastError = "حدث خطأ أثناء الاتصال بـ Gemini API.";
    let sawOverload = false;

    const OVERLOAD_RE = /high demand|overloaded|try again|unavailable/i;

    for (let k = 0; k < apiKeys.length; k++) {
      const apiKey = apiKeys[k].trim();
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${PRIMARY_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

      for (let attempt = 0; attempt < 2; attempt++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

        let response;
        try {
          response = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              system_instruction: {
                parts: [{ text: SYSTEM_PROMPT }],
              },
              generationConfig: {
                maxOutputTokens: 700,
                temperature: 0.3,
              },
              contents,
            }),
          });
        } catch (e) {
          // timeout or network problem: treat like overload and try the next option
          sawOverload = true;
          lastStatus = 504;
          continue;
        } finally {
          clearTimeout(timeoutId);
        }

        const data = await response.json().catch(() => ({}));

        if (response.ok) {
          let answer =
            data?.candidates?.[0]?.content?.parts?.[0]?.text ||
            "لم أتمكن من استخراج إجابة الآن.";

          if (!answer.includes("هل فهمت ولا أعيدها تاني")) {
            answer = `${answer.trim()}\n\nهل فهمت ولا أعيدها تاني؟`;
          }

          return res.status(200).json({ answer });
        }

        lastStatus = response.status;
        lastError = data?.error?.message || "حدث خطأ أثناء الاتصال بـ Gemini API.";

        const isOverload =
          response.status === 503 ||
          response.status === 429 ||
          OVERLOAD_RE.test(lastError);

        if (!isOverload) {
          return res.status(lastStatus).json({ error: lastError });
        }

        sawOverload = true;
        if (attempt === 0) {
          await sleep(300);
        }
      }
    }

    // Fallback: Groq (only if GROQ_API_KEY is set in Vercel)
    const groqKey = (process.env.GROQ_API_KEY || "").trim();
    if (groqKey) {
      try {
        const groqMessages = [{ role: "system", content: SYSTEM_PROMPT }];
        for (const c of contents.slice(0, -1)) {
          groqMessages.push({
            role: c.role === "user" ? "user" : "assistant",
            content: c.parts?.[0]?.text || "",
          });
        }
        const userText =
          cleanQuestion || "اشرح ما في الصورة أو حل المسألة بخطوات سريعة ومختصرة.";
        let userContent = userText;
        if (hasImage) {
          userContent = [
            { type: "text", text: userText },
            {
              type: "image_url",
              image_url: {
                url: `data:${String(image.mimeType)};base64,${String(image.data)}`,
              },
            },
          ];
        }
        groqMessages.push({ role: "user", content: userContent });

        const gController = new AbortController();
        const gTimeout = setTimeout(() => gController.abort(), GROQ_TIMEOUT_MS);
        let gRes;
        try {
          gRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${groqKey}`,
            },
            signal: gController.signal,
            body: JSON.stringify({
              model: hasImage ? GROQ_VISION_MODEL : GROQ_TEXT_MODEL,
              messages: groqMessages,
              max_tokens: 700,
              temperature: 0.3,
            }),
          });
        } finally {
          clearTimeout(gTimeout);
        }
        const gData = await gRes.json().catch(() => ({}));
        if (gRes.ok) {
          let answer = gData?.choices?.[0]?.message?.content || "";
          if (answer) {
            if (!answer.includes("هل فهمت ولا أعيدها تاني")) {
              answer = `${answer.trim()}\n\nهل فهمت ولا أعيدها تاني؟`;
            }
            return res.status(200).json({ answer });
          }
        } else {
          console.error("Groq error:", gRes.status, gData?.error?.message);
        }
      } catch (gErr) {
        console.error("Groq fallback failed:", gErr);
      }
    }

    if (sawOverload) {
      return res.status(503).json({
        error: "الموديل عليه ضغط حاليًا، اضغط إرسال مرة ثانية بعد لحظات.",
      });
    }

    return res.status(lastStatus).json({ error: lastError });
  } catch (err) {
    console.error("Handler error:", err);

    if (err?.name === "AbortError") {
      return res.status(504).json({
        error: "الرد أخذ وقتًا أطول من المتوقع، جرّب إرسال السؤال مرة أخرى.",
      });
    }

    return res.status(500).json({
      error: err?.message || "حدث خطأ داخلي في الخادم.",
      details: String(err),
    });
  }
}
  
