export const COMPARISON_LIMIT = 10;
export const ROTATION_PRESET = "team-rotation";
export const FOREIGN_TRIO_PRESET = "team-foreign-trio";
export const usesComparisonTeam = (presetId) => presetId === ROTATION_PRESET || presetId === FOREIGN_TRIO_PRESET;
export const DEFAULT_ROTATION_TEAM = "삼성";

export function comparisonSlots(ids) {
  return [...new Set(ids.filter(Boolean))].slice(0, COMPARISON_LIMIT).map((id, slot) => ({ id, slot }));
}

export function readComparisonChoice(search) {
  const params = new URLSearchParams(search);
  const presetId = params.get("preset") || null;
  const choice = { presetId, players: presetId ? [] : comparisonSlots(params.getAll("player_id")) };
  if (usesComparisonTeam(presetId)) choice.team = params.get("team") ?? DEFAULT_ROTATION_TEAM;
  return choice;
}

export function comparisonChoiceUrl(href, { presetId, players, team }) {
  const url = new URL(href);
  url.searchParams.delete("preset");
  url.searchParams.delete("player_id");
  url.searchParams.delete("team");
  if (presetId) url.searchParams.set("preset", presetId);
  else for (const { id } of players) url.searchParams.append("player_id", id);
  if (usesComparisonTeam(presetId)) url.searchParams.set("team", team ?? DEFAULT_ROTATION_TEAM);
  return url.href;
}
