// Dates arrive as plain days, so read them as UTC or they shift by one in the US.
const dayFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export const formatDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));

export function formatDrop(seconds: number): string {
  if (seconds === 0) return "No change";
  return `${Math.abs(seconds).toFixed(2)} s ${seconds > 0 ? "faster" : "slower"}`;
}

export const swimmers = (count: number) => `${count} ${count === 1 ? "swimmer" : "swimmers"}`;

/** The problem with a question, or null when it can be sent. */
export function questionProblem(question: string): string | null {
  // The API counts characters the way people do, so an emoji is one, not two.
  const length = [...question].length;
  if (length === 0) return "Type a question first, or pick one of the examples.";
  if (length > 300) return `That's ${length} characters. Shorten it to 300 or fewer.`;
  return null;
}
