/** Match standalone review confirmations without closing tasks for longer requests. */
export function isTaskCompletion(text: string): boolean {
  return /^(?:it['\u2019]?s done|it is done)[.!\s]*$/i.test(text.trim());
}
