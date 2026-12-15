export function score(value) {
  return Number.isFinite(value) ? value.toFixed(1) : "—";
}

export function formatSalary(value) {
  if (!Number.isFinite(value)) return "—";
  value = Math.round(value);
  const eok = Math.floor(value / 10000);
  const man = value % 10000;
  return [eok ? `${eok}억` : "", man ? `${man.toLocaleString("ko-KR")}만` : ""].filter(Boolean).join(" ");
}

export function formatAnnualContract(value) {
  // Truncate in units of 10,000 won before converting to eok for display.
  const place = 10 ** Math.floor(Math.log10(value) - 1);
  const truncated = Math.floor(value / place) * place;
  return `${truncated / 10000}억`;
}

export function valuePerEok(final, salary) {
  return Number.isFinite(final) && salary > 0 ? (final - 50) / (salary / 10000) : null;
}

export function valueScore(final, salary) {
  const value = valuePerEok(final, salary);
  if (value == null) return "—";
  const formatted = score(value);
  return value >= 0.05 ? `+${formatted}` : formatted === "-0.0" ? "0.0" : formatted;
}
