// Character trigrams tolerate spelling differences and word splits in dictation.
function grams(word: string) {
  const padded = "^" + word + "$";
  return new Set(Array.from({ length: padded.length - 2 }, (_, i) => padded.slice(i, i + 3)));
}

const stop = new Set("please could would with that this from into your make want change should what have then".split(" "));
function terms(text: string) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(word => !stop.has(word));
}

export function retrieveVoiceContext(text: string, candidates: string[]) {
  const query = terms(text).slice(0, 80);
  const keys = [...new Set([...query, ...query.slice(1).map((word, i) => query[i] + word)])]
    .filter(word => word.length >= 3).map(grams);
  if (!keys.length) return [];
  return [...new Set(candidates.map(line => line.trim().slice(0, 360)).filter(Boolean))]
    .map(line => {
      const words = terms(line);
      const features = [...new Set([...words, ...words.slice(1).map((word, i) => words[i] + word)])].map(grams);
      let score = 0;
      for (const key of keys) {
        let best = 0;
        for (const feature of features) {
          let overlap = 0;
          for (const gram of feature) if (key.has(gram)) overlap++;
          best = Math.max(best, 2 * overlap / (key.size + feature.size));
        }
        if (best >= 0.5) score += best;
      }
      return { line, score };
    })
    .filter(hit => hit.score > 0)
    .sort((a, b) => b.score - a.score).slice(0, 4).map(hit => hit.line);
}
