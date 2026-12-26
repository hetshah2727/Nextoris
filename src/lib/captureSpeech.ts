"use client";

export interface SpeechCapture {
  finish(): Promise<Blob | undefined>;
  cancel(): void;
}

/** Records the microphone while the browser recognizer finds turn boundaries. */
export async function startSpeechCapture(): Promise<SpeechCapture | undefined> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return undefined;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch { return undefined; }
  try {
    const mimeType = ["audio/webm;codecs=opus", "audio/webm"].find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.start(1000);
    const limit = setTimeout(() => { if (recorder.state !== "inactive") recorder.stop(); }, 180_000);
    const close = () => { clearTimeout(limit); stream.getTracks().forEach((track) => track.stop()); };
    recorder.addEventListener("stop", close);
    return {
      finish: () => new Promise((resolve) => {
        if (recorder.state === "inactive") { close(); return resolve(chunks.length ? new Blob(chunks, { type: recorder.mimeType || "audio/webm" }) : undefined); }
        const timer = setTimeout(() => { close(); resolve(undefined); }, 2000);
        recorder.addEventListener("stop", () => {
          clearTimeout(timer);
          close();
          const audio = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          resolve(audio.size ? audio : undefined);
        }, { once: true });
        recorder.stop();
      }),
      cancel: () => {
        if (recorder.state !== "inactive") recorder.stop();
        close();
      },
    };
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    return undefined;
  }
}
