import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const InputSchema = z.object({
  transcript: z.string().min(3).max(4000),
  language: z.enum(["en", "hi", "te"]),
});

export type HandoffLanguage = "en" | "hi" | "te";

export interface HandoffResult {
  patient_age: string | null;
  patient_sex: string | null;
  chief_complaint: string;
  symptoms: string[];
  duration: string | null;
  medical_history: string[];
  medications: string[];
  location_context: string | null;
  red_flags: string[];
  missing_questions: string[];
  urgency_level: "critical" | "urgent" | "moderate" | "low";
  urgency_reason: string;
  sbar: {
    situation: string;
    background: string;
    assessment: string;
    recommendation: string;
  };
  shareable_card: string;
  disclaimer: string;
}

const langLabel = { en: "English", hi: "Hindi (Devanagari)", te: "Telugu" } as const;

export const generateHandoff = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => InputSchema.parse(raw))
  .handler(async ({ data }): Promise<HandoffResult> => {
    const key = process.env.LOVABLE_API_KEY;

if (!key) {
  return {
    summary: "Demo emergency handoff",
    sbar: {
      situation: "Patient requires immediate attention.",
      background: "Information entered in demo mode.",
      assessment: "Possible medical emergency.",
      recommendation: "Transport to nearest hospital immediately."
    },
    redFlags: ["Demo Mode"],
    priority: "HIGH"
  };
}

    const targetLang = langLabel[data.language];

    const system = `You are a clinical triage assistant helping community health workers in rural India convert rushed, unstructured patient voice notes into a structured SBAR emergency handoff for a doctor or ambulance team.

CRITICAL RULES:
- You DO NOT diagnose. You organize information and highlight preset danger signs for human review.
- Output MUST be valid JSON matching the provided schema exactly.
- Write ALL narrative fields (chief_complaint, sbar.*, shareable_card, urgency_reason) in ${targetLang}.
- Keep list items short and clinical.
- red_flags: emergency danger signs actually mentioned or strongly implied (e.g. chest pain + sweating in adult, altered consciousness, cyanosis, severe dehydration signs, high fever + rigidity, heavy bleeding, respiratory distress, seizure, stroke signs).
- missing_questions: critical triage questions NOT answered in the note (e.g. "Blood pressure?", "Any allergies?", "Time of last meal?"). Max 6.
- urgency_level: "critical" (immediate transfer), "urgent" (within 1h), "moderate", "low".
- shareable_card: a concise WhatsApp-ready message (<= 500 chars) with age/sex, top symptoms, duration, red flags, urgency, and location context. Use line breaks and emoji sparingly (🚨 for critical).
- disclaimer: one short sentence reminding this is a handoff aid, not a diagnosis.`;

    const schema = {
      type: "object",
      additionalProperties: false,
      properties: {
        patient_age: { type: ["string", "null"] },
        patient_sex: { type: ["string", "null"] },
        chief_complaint: { type: "string" },
        symptoms: { type: "array", items: { type: "string" } },
        duration: { type: ["string", "null"] },
        medical_history: { type: "array", items: { type: "string" } },
        medications: { type: "array", items: { type: "string" } },
        location_context: { type: ["string", "null"] },
        red_flags: { type: "array", items: { type: "string" } },
        missing_questions: { type: "array", items: { type: "string" } },
        urgency_level: { type: "string", enum: ["critical", "urgent", "moderate", "low"] },
        urgency_reason: { type: "string" },
        sbar: {
          type: "object",
          additionalProperties: false,
          properties: {
            situation: { type: "string" },
            background: { type: "string" },
            assessment: { type: "string" },
            recommendation: { type: "string" },
          },
          required: ["situation", "background", "assessment", "recommendation"],
        },
        shareable_card: { type: "string" },
        disclaimer: { type: "string" },
      },
      required: [
        "patient_age",
        "patient_sex",
        "chief_complaint",
        "symptoms",
        "duration",
        "medical_history",
        "medications",
        "location_context",
        "red_flags",
        "missing_questions",
        "urgency_level",
        "urgency_reason",
        "sbar",
        "shareable_card",
        "disclaimer",
      ],
    };

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: "google/gemini-3.5-flash",
        messages: [
          { role: "system", content: system },
          {
            role: "user",
            content: `Patient voice note (raw, may be broken sentences):\n\n"""${data.transcript}"""\n\nProduce the structured handoff JSON now. Narrative fields in ${targetLang}.`,
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: "handoff", strict: true, schema },
        },
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (res.status === 429) throw new Error("AI service is busy. Please retry in a moment.");
      if (res.status === 402) throw new Error("AI credits exhausted. Please add credits.");
      throw new Error(`AI request failed (${res.status}): ${text.slice(0, 200)}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) throw new Error("Empty AI response");

    try {
      return JSON.parse(content) as HandoffResult;
    } catch {
      throw new Error("AI returned malformed JSON");
    }
  });
