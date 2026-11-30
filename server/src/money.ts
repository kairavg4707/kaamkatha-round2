export function toPaise(value: unknown, fieldName: string): number {
  if (typeof value === "string" && value.trim() === "") {
    throw new Error(`${fieldName} must be a valid amount`);
  }
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000_000 || !/^\d+(\.\d{1,2})?$/.test(String(value).trim())) {
    throw new Error(`${fieldName} must be a non-negative amount with at most two decimals`);
  }
  const paise = Math.round(amount * 100);
  if (!Number.isSafeInteger(paise)) {
    throw new Error(`${fieldName} is too large`);
  }
  return paise;
}

export function fromPaise(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export function formatMoney(paise: number): string {
  return `₹${fromPaise(paise).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}
