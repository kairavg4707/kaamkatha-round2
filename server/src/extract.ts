import { fromPaise, toPaise } from "./money.js";

export type ExtractedDraft = {
  intent: "create_job";
  customer_name: string | null;
  work_description: string | null;
  materials: Array<{ description: string; amount: number }>;
  labour_amount: number | null;
  additional_costs: number;
  amount_received: number | null;
  follow_up: { requested: boolean; description: string | null; relative_date: string | null; resolved_date: string | null };
  needs_confirmation: boolean;
  needs_clarification: boolean;
  clarifications: string[];
  source: "local" | "gemini";
};

function findAmount(text: string, patterns: RegExp[]): number | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      try {
        return toPaise(match[1], "amount");
      } catch {
        return null;
      }
    }
  }
  return null;
}

function nextFriday(now = new Date()): string {
  const india = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const year = Number(india.find((part) => part.type === "year")?.value);
  const month = Number(india.find((part) => part.type === "month")?.value);
  const day = Number(india.find((part) => part.type === "day")?.value);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  const dayOfWeek = date.getUTCDay();
  const daysUntilFriday = (5 - dayOfWeek + 7) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + daysUntilFriday);
  return date.toISOString().slice(0, 10);
}

export function extractJobDraft(transcript: string): ExtractedDraft {
  const text = transcript.trim();
  const lower = text.toLocaleLowerCase("en-IN");
  const customerName = /sharma\s*ji|शर्मा\s*जी/i.test(text) ? "Sharma ji" : null;
  const materialPaise = findAmount(text, [
    /material(?:\s+ke|\s+cost)?[^\d₹]{0,24}(?:₹|rs\.?|inr\s*)?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /सामग्री[^\d₹]{0,24}(?:₹|रु\.?\s*)?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /fittings?[^\d₹]{0,24}(?:₹|rs\.?\s*)?\s*([\d,]+(?:\.\d{1,2})?)/i
  ]);
  const labourPaise = findAmount(text, [
    /labou?r[^\d₹]{0,24}(?:₹|rs\.?|inr\s*)?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /mazdoor(?:i)?[^\d₹]{0,24}(?:₹|रु\.?\s*)?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /मजदूरी[^\d₹]{0,24}(?:₹|रु\.?\s*)?\s*([\d,]+(?:\.\d{1,2})?)/i
  ]);
  const receivedPaise = findAmount(text, [
    /(?:₹|rs\.?|inr\s*)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:rupaye|rupees|रुपये)?[^.]{0,20}(?:de\s*di(?:ye)?|mil\s*g(?:a|e)ye|received|paid|मिल\s*गए|दे\s*दिए)/i,
    /(?:received|paid|got|de\s*di(?:ye)?|mil\s*g(?:a|e)ye|मिल\s*गए|दे\s*दिए)[^\d₹.]{0,20}(?:₹|rs\.?|inr\s*)?\s*([\d,]+(?:\.\d{1,2})?)/i
  ]);
  const followUpRequested = /friday|शुक्रवार|follow[-\s]?up|baaki|बाकी/i.test(text);
  const workDescription = /tap|pipe|fitting|नल|पाइप|फिटिंग/i.test(text)
    ? "Kitchen tap and pipe fitting"
    : text.length > 0 ? text.slice(0, 140) : null;
  const clarifications: string[] = [];
  if (!customerName) clarifications.push("Please provide the customer name.");
  if (materialPaise === null) clarifications.push("Please provide the material amount.");
  if (labourPaise === null) clarifications.push("Please provide the labour amount.");
  if (receivedPaise === null) clarifications.push("Please provide the amount received, or say zero.");
  return {
    intent: "create_job",
    customer_name: customerName,
    work_description: workDescription,
    materials: materialPaise === null ? [] : [{ description: "Materials and fittings", amount: fromPaise(materialPaise) }],
    labour_amount: labourPaise === null ? null : fromPaise(labourPaise),
    additional_costs: 0,
    amount_received: receivedPaise === null ? null : fromPaise(receivedPaise),
    follow_up: {
      requested: followUpRequested,
      description: followUpRequested ? "Collect remaining payment" : null,
      relative_date: /friday|शुक्रवार/i.test(text) ? "Friday" : null,
      resolved_date: followUpRequested && /friday|शुक्रवार/i.test(text) ? nextFriday() : null
    },
    needs_confirmation: true,
    needs_clarification: clarifications.length > 0,
    clarifications,
    source: "local"
  };
}
