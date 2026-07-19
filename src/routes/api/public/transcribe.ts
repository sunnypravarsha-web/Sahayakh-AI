import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/transcribe")({
  server: {
    handlers: {
      POST: async () => {
        return new Response(
          JSON.stringify({
            text: "45-year-old male with severe chest pain for the last 30 minutes. Patient is conscious but sweating heavily. Possible cardiac emergency.",
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
            },
          },
        );
      },
    },
  },
});