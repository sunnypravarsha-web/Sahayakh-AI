export interface DemoCase {
  id: string;
  title: string;
  language: "en" | "hi" | "te";
  languageLabel: string;
  transcript: string;
}

export const DEMO_CASES: DemoCase[] = [
  {
    id: "chest-pain",
    title: "Chest pain, diabetic farmer",
    language: "en",
    languageLabel: "English",
    transcript:
      "45-year-old male, severe chest pain for the last 30 minutes, sweating a lot, he is diabetic, taking metformin. Village has no transport right now, nearest PHC is 40 km. He looks pale, breathing fast. No history of heart attack that we know of.",
  },
  {
    id: "child-dehydration",
    title: "Child dehydration after flood",
    language: "hi",
    languageLabel: "Hindi",
    transcript:
      "3 saal ka bachcha hai, kal se pet kharab hai, 8-10 baar dast ho chuke hain, ulti bhi ho rahi hai. Baad flood ke paani piya tha shayad. Ab sust ho gaya hai, aankhein andar dhas gayi hain, peshaab nahi kar raha 6 ghante se. Bukhaar halka hai. Ma bahut ghabra rahi hai, gaon me sirf ORS hai.",
  },
  {
    id: "heatstroke",
    title: "Heatstroke, construction worker",
    language: "te",
    languageLabel: "Telugu",
    transcript:
      "32 years vayasu unna magavadu, construction site lo pani chestunnadu, madhyahnam nunchi thala tirugutundhi, vamithulu ayyayi, ippudu matladatam ledu sarigga. Chala vedi ga undi ottu, chemata radu, skin dry ga undi. 44 degrees ee roju. Neellu ivvali ani try chesamu kani tagataledu. Ambulance ki call chesamu kani gantalu padutundhi.",
  },
];
