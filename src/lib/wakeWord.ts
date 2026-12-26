// "Hey Nextoris" detection on speech-to-text output.
//
// The browser's recognizer has never heard the word "Nextoris", so it writes
// it many ways: "next oris", "nexturis", "next stories", "nexus"… We accept a
// greeting followed by anything that starts like "next…" / "nex…", or the
// name on its own when it comes out close to "Nextoris".

const GREETING = "(?:hey|hi|hay|hai|ok|okay|hello)";
const NAME =
  "(?:next[\\s-]*(?:oris|or is|orris|horus|horis|tories|stories|doris|doors|toys|ores|orus|ours|iris)|nex\\w*|nec[\\s-]*toris|nek[\\s-]*toris|netoris)";
const WAKE = new RegExp(`\\b(?:${GREETING}[\\s,]+${NAME}|nexto\\w*|nextor\\w*|nectoris)\\b[\\s,.!?:;-]*`, "i");

/** If the text contains the wake phrase, returns what was said after it ("" if nothing yet). */
export function matchWake(text: string): { command: string } | null {
  const m = WAKE.exec(text);
  if (!m) return null;
  return { command: text.slice(m.index + m[0].length).trim() };
}

/** Short two-note chime so you know Nextoris heard you, even from another tab. */
export function playWakeChime() {
  try {
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    [659.25, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = now + i * 0.11;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.07, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
    setTimeout(() => void ctx.close(), 600);
  } catch {
    /* no audio: the ball's animation is the cue */
  }
}
