import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env.LOVABLE_API_KEY;
        if (!apiKey) {
          return new Response(
            JSON.stringify({ error: "LOVABLE_API_KEY not configured" }),
            { status: 500, headers: { "Content-Type": "application/json" } },
          );
        }

        const form = await request.formData();
        const file = form.get("file");
        const language = (form.get("language") as string | null) || undefined;

        if (!(file instanceof File) || file.size < 512) {
          return new Response(
            JSON.stringify({ error: "Empty or missing audio" }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          );
        }
        if (file.size > 24 * 1024 * 1024) {
          return new Response(
            JSON.stringify({ error: "Audio too large (max 24MB)" }),
            { status: 413, headers: { "Content-Type": "application/json" } },
          );
        }

        // Choose file extension from the real MIME type
        const mime = (file.type || "audio/webm").split(";")[0];
        const extMap: Record<string, string> = {
          "audio/webm": "webm",
          "audio/mp4": "mp4",
          "audio/mpeg": "mp3",
          "audio/wav": "wav",
          "audio/wave": "wav",
          "audio/x-wav": "wav",
          "audio/ogg": "ogg",
        };
        const ext = extMap[mime] ?? "webm";

        const upstream = new FormData();
        upstream.append("model", "openai/gpt-4o-transcribe");
        upstream.append("file", file, `recording.${ext}`);
        if (language && /^[a-z]{2}$/i.test(language)) {
          upstream.append("language", language.toLowerCase());
        }

        const res = await fetch(
          "https://ai.gateway.lovable.dev/v1/audio/transcriptions",
          {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}` },
            body: upstream,
          },
        );

        const bodyText = await res.text();
        if (!res.ok) {
          return new Response(
            JSON.stringify({ error: `Transcription failed: ${res.status} ${bodyText}` }),
            { status: res.status, headers: { "Content-Type": "application/json" } },
          );
        }
        // Provider returns JSON with { text: ... }
        try {
          const parsed = JSON.parse(bodyText);
          return new Response(JSON.stringify({ text: parsed.text ?? "" }), {
            headers: { "Content-Type": "application/json" },
          });
        } catch {
          return new Response(JSON.stringify({ text: bodyText }), {
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
