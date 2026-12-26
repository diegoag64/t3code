export function reviewProgress(report: string) {
  const reviewed = Array.from(
    report
      .replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/gu, "")
      .slice(-900)
      .matchAll(
        /\b(?:reviewed|checked|inspected|audited)\s+(\d+)\s*(?:of|\/)\s*(\d+)\s+(files?|changes?|modules?|commits?|patches?|sections?)\b/giu,
      ),
  ).at(-1);
  if (reviewed) {
    const done = Number(reviewed[1]),
      total = Number(reviewed[2]);
    if (Number.isSafeInteger(total) && total > 0 && done <= total)
      return { done, total, unit: reviewed[3] };
  }
  return null;
}
