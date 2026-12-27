import { connection } from "next/server";

export async function POST(request: Request) {
  await connection();
  const key = process.env.GROQ_API_KEY;
  if (!key) return Response.json({ error: "GROQ_API_KEY is missing." }, { status: 503 });
  let file: FormDataEntryValue | null;
  try { file = (await request.formData()).get("audio"); }
  catch { return Response.json({ error: "Invalid audio upload." }, { status: 400 }); }
  if (!(file instanceof File) || !file.size || file.size > 25_000_000) {
    return Response.json({ error: "Audio must be between 1 byte and 25 MB." }, { status: 400 });
  }
  const form = new FormData();
  form.append("file", file, "speech.webm");
  form.append("model", process.env.GROQ_STT_MODEL || "whisper-large-v3-turbo");
  form.append("language", "en");
  let vocabulary = "Nextoris";
  try {
    const projects = JSON.parse(process.env.NEXTORIS_PROJECTS_JSON || "[]") as { name: string; aliases?: string[] }[];
    vocabulary = ["Nextoris", ...projects.flatMap((project) => [project.name, ...(project.aliases || [])])].join(", ").slice(0, 600);
  } catch { /* Use the app name when no project vocabulary is available. */ }
  form.append("prompt", vocabulary);
  try {
    const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form,
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({})) as { error?: { message?: string } };
      console.error("Groq transcription failed", response.status, detail.error?.message);
      return Response.json({ error: `Transcription failed (${response.status}): ${detail.error?.message || "Provider rejected the audio."}` }, { status: response.status === 429 ? 429 : 503 });
    }
    const result = await response.json() as { text?: string };
    return Response.json({ text: result.text?.trim() || "" });
  } catch {
    return Response.json({ error: "Transcription service is unavailable." }, { status: 502 });
  }
}
