export const COMPARISON_LIMIT = 10;
export const ROTATION_PRESET = "team-rotation";
// Preserve links created when this preset covered only three players.
export const TEAM_FOREIGN_PRESET = "team-foreign-trio";
export const teamDraftPresetId = (year) => `team-draft-${year}`;
export const usesComparisonTeam = (presetId) => presetId === ROTATION_PRESET || presetId === TEAM_FOREIGN_PRESET || /^team-draft-\d{4}$/.test(presetId);
export const DEFAULT_COMPARISON_TEAM = "삼성";

export function comparisonSlots(ids, limit = COMPARISON_LIMIT) {
  return [...new Set(ids.filter(Boolean))].slice(0, limit).map((id, slot) => ({ id, slot }));
}

export function readComparisonChoice(search) {
  const params = new URLSearchParams(search);
  const presetId = params.get("preset") || null;
  const choice = { presetId, players: presetId ? [] : comparisonSlots(params.getAll("player_id"), Infinity) };
  if (usesComparisonTeam(presetId)) choice.team = params.get("team") ?? DEFAULT_COMPARISON_TEAM;
  return choice;
}

export function comparisonChoiceUrl(href, { presetId, players, team }) {
  const url = new URL(href);
  url.searchParams.delete("preset");
  url.searchParams.delete("player_id");
  url.searchParams.delete("team");
  if (presetId) url.searchParams.set("preset", presetId);
  else for (const { id } of players) url.searchParams.append("player_id", id);
  if (usesComparisonTeam(presetId)) url.searchParams.set("team", team ?? DEFAULT_COMPARISON_TEAM);
  return url.href;
}
