import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const InputSchema = z.object({
  transcript: z.string().min(1),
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

export const generateHandoff = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => InputSchema.parse(raw))
  .handler(async (): Promise<HandoffResult> => {
    return {
      patient_age: "45",
      patient_sex: "Male",
      chief_complaint: "Severe chest pain",
      symptoms: ["Chest pain", "Sweating", "Difficulty breathing"],
      duration: "30 minutes",
      medical_history: [],
      medications: [],
      location_context: "Demo Mode",
      red_flags: ["Possible cardiac emergency"],
      missing_questions: [],
      urgency_level: "critical",
      urgency_reason: "Possible heart attack. Immediate transport required.",
      sbar: {
        situation: "Patient has severe chest pain.",
        background: "Information generated in demo mode.",
        assessment: "Possible cardiac emergency.",
        recommendation: "Shift patient to the nearest hospital immediately.",
      },
      shareable_card:
        "🚨 DEMO\n45-year-old male\nChest pain for 30 minutes\nPossible cardiac emergency\nImmediate transport recommended.",
      disclaimer: "Demo mode only. This is not a medical diagnosis.",
    };
  });