import "server-only";

export async function makeTaskPrompt(transcript: string, project: { name: string; previewUrl?: string }): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY is missing from .env.");

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
      messages: [
        {
          role: "system",
          content: "Rewrite the user's spoken request as a clear coding task for Codex. Preserve every requirement and constraint. For a small change, use one or two short sentences. For a broad change, use a concise numbered list. Do not invent features, files, or deployment commands. Return only the task prompt.",
        },
        { role: "user", content: `Project: ${project.name}\nLive URL: ${project.previewUrl ?? "Not configured"}\nSpoken request: ${transcript}` },
      ],
      temperature: 0.2,
      max_completion_tokens: 700,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Groq prompt request failed (${response.status}).`);
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const prompt = data.choices?.[0]?.message?.content?.trim();
  if (!prompt) throw new Error("Groq returned an empty task prompt.");
  return prompt;
}
