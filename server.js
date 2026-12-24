
const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "100kb" }));

// تقديم ملفات الواجهة
app.use(express.static(__dirname));

const GEMINI_KEY = process.env.GEMINI_API_KEY;
const GROQ_KEY = process.env.GROQ_API_KEY;

async function callAI(prompt) {
  // المحاولة الأولى: Gemini
  if (GEMINI_KEY) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.6 }
          }),
          signal: AbortSignal.timeout(45000)
        }
      );

      if (!response.ok) {
        throw new Error("Gemini request failed");
      }

      const data = await response.json();
      const answer = data.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("\n");

      if (answer) return answer;
    } catch (error) {
      console.error("Gemini error:", error.message);
    }
  }

  // المحاولة الثانية: Groq
  if (GROQ_KEY) {
    try {
      const response = await fetch(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${GROQ_KEY}`
          },
          body: JSON.stringify({
            model: "openai/gpt-oss-120b",
            messages: [{ role: "user", content: prompt }],
            temperature: 0.6
          }),
          signal: AbortSignal.timeout(45000)
        }
      );

      if (!response.ok) {
        throw new Error("Groq request failed");
      }

      const data = await response.json();
      const answer = data.choices?.[0]?.message?.content;

      if (answer) return answer;
    } catch (error) {
      console.error("Groq error:", error.message);
    }
  }

  throw new Error("No AI provider available");
}

function validText(value, max = 300) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= max;
}

// شرح أو تلخيص درس
app.post("/api/lesson", async (req, res) => {
  try {
    const { name, grade, term, subject, lesson, mode } = req.body || {};

    if (
      !validText(name, 80) ||
      !validText(grade, 100) ||
      ![1, 2].includes(Number(term)) ||
      !validText(subject, 100) ||
      !validText(lesson, 200) ||
      !["explain", "summary"].includes(mode)
    ) {
      return res.status(400).json({
        error: "Invalid request data"
      });
    }

    const task = mode === "summary"
      ? "قدم ملخصاً منظماً وواضحاً للدرس"
      : "اشرح الدرس شرحاً تعليمياً مبسطاً ومفصلاً";

    const prompt = `
أنت VEXA، مساعد تعليمي باللغة العربية.

بيانات الطالب:
الصف: ${grade}
الترم: ${term === 1 ? "الأول" : "الثاني"}
المادة: ${subject}
اسم الدرس: ${lesson}

المطلوب:
${task} باللغة العربية المناسبة لطالب في هذا الصف.

تعليمات:
- التزم بموضوع الدرس المحدد.
- استخدم عناوين ونقاطاً واضحة.
- اشرح المصطلحات الصعبة ببساطة.
- أضف أمثلة تعليمية مناسبة عند الحاجة.
- لا تدّعِ أن معلومة موجودة في الكتاب إذا لم تكن متأكداً.
- إذا كانت هناك معلومة غير مؤكدة، وضّح ذلك.
- لا تخرج عن موضوع الدرس.
`;

    const answer = await callAI(prompt);
    res.json({ answer });

  } catch (error) {
    console.error("Lesson error:", error.message);
    res.status(503).json({
      error: "AI service unavailable"
    });
  }
});

// توليد اختبار
app.post("/api/quiz", async (req, res) => {
  try {
    const { grade, term, subject, lessons } = req.body || {};

    if (
      !validText(grade, 100) ||
      ![1, 2].includes(Number(term)) ||
      !validText(subject, 100) ||
      !Array.isArray(lessons) ||
      lessons.length === 0 ||
      lessons.length > 100 ||
      !lessons.every(item => validText(item, 200))
    ) {
      return res.status(400).json({
        error: "Invalid quiz data"
      });
    }

    const prompt = `
أنت خبير في إعداد الاختبارات التعليمية.

الصف: ${grade}
الترم: ${term === 1 ? "الأول" : "الثاني"}
المادة: ${subject}

الدروس المتاحة:
${lessons.map((lesson, i) => `${i + 1}. ${lesson}`).join("\n")}

أنشئ 10 أسئلة اختيار من متعدد باللغة العربية.

الشروط:
- الأسئلة من الدروس المذكورة فقط.
- لكل سؤال 4 اختيارات بالضبط.
- اجعل هناك إجابة صحيحة واحدة.
- اجعل مستوى الأسئلة مناسباً للصف.
- لا تكرر الأسئلة.
- اجعل الشرح قصيراً وواضحاً.

أعد النتيجة بصيغة JSON فقط، دون Markdown أو أي نص خارج JSON:

{
  "questions": [
    {
      "q": "نص السؤال",
      "options": ["اختيار 1", "اختيار 2", "اختيار 3", "اختيار 4"],
      "correct": 0,
      "explain": "توضيح الإجابة الصحيحة"
    }
  ]
}

ملاحظة: correct هو رقم الاختيار الصحيح ويبدأ من صفر.
`;

    const answer = await callAI(prompt);

    // استخراج JSON حتى لو أضاف النموذج علامات Markdown
    const cleaned = answer
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");

    if (start === -1 || end === -1) {
      throw new Error("Invalid AI JSON");
    }

    const parsed = JSON.parse(cleaned.slice(start, end + 1));

    if (!Array.isArray(parsed.questions)) {
      throw new Error("Questions missing");
    }

    const questions = parsed.questions.filter(q =>
      q &&
      typeof q.q === "string" &&
      Array.isArray(q.options) &&
      q.options.length === 4 &&
      q.options.every(option => typeof option === "string") &&
      Number.isInteger(q.correct) &&
      q.correct >= 0 &&
      q.correct < 4
    ).slice(0, 10);

    if (!questions.length) {
      throw new Error("No valid questions");
    }

    res.json({ questions });

  } catch (error) {
    console.error("Quiz error:", error.message);
    res.status(503).json({
      error: "Quiz generation failed"
    });
  }
});

// تشغيل السيرفر
app.listen(PORT, () => {
  console.log(`VEXA server running on port ${PORT}`);
});
