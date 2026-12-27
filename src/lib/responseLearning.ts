/** A small, per-project contextual bandit for response presentation. */
export type ResponseStyle = "concise" | "explanatory";
export type ResponseRating = "helpful" | "unhelpful";
export interface ResponseFeedback {
  projectId: string;
  style: ResponseStyle;
  rating: ResponseRating;
}
export type FeedbackRecords = Record<string, ResponseFeedback>;

export function chooseResponseStyle(records: FeedbackRecords, projectId: string): ResponseStyle {
  const feedback = Object.values(records).filter((entry) => entry.projectId === projectId);
  if (!feedback.length) return "concise";
  const styles: ResponseStyle[] = ["concise", "explanatory"];
  // Try each option before using an upper-confidence bound to balance learning and reward.
  const missing = styles.find((style) => !feedback.some((entry) => entry.style === style));
  if (missing) return missing;
  const score = (style: ResponseStyle) => {
    const samples = feedback.filter((entry) => entry.style === style);
    const reward = samples.filter((entry) => entry.rating === "helpful").length / samples.length;
    return reward + Math.sqrt((2 * Math.log(feedback.length)) / samples.length);
  };
  return score("concise") >= score("explanatory") ? "concise" : "explanatory";
}
