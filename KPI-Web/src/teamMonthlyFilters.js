const LEVEL_LABELS = {
  major: "1군",
  futures: "2군",
  residual: "잔류군",
  released: "소속 말소",
  unknown: "소속 미확인"
};
const ROLE_LABELS = { batter: "타자", pitcher: "투수" };

function rosterLevel(player) {
  return Object.hasOwn(LEVEL_LABELS, player.rosterLevel) ? player.rosterLevel : "unknown";
}

export function monthlyRosterLabel(player) {
  return LEVEL_LABELS[rosterLevel(player)];
}

function filterOptions(labels, candidates, keyFor) {
  return [
    { value: "all", label: "전체", count: candidates.length },
    ...Object.entries(labels).map(([value, label]) => ({
      value, label, count: candidates.filter((player) => keyFor(player) === value).length
    }))
  ];
}

export function monthlyRankingView(data, selectedLevel, selectedRole) {
  const players = [...data.gainers, ...data.losers];
  const levelsPresent = new Set(players.map(rosterLevel));
  const matchesLevel = (player) => selectedLevel === "all" || rosterLevel(player) === selectedLevel;
  const matchesRole = (player) => selectedRole === "all" || player.role === selectedRole;
  const matchesBoth = (player) => matchesLevel(player) && matchesRole(player);
  return {
    gainers: data.gainers.filter(matchesBoth),
    losers: data.losers.filter(matchesBoth),
    levels: filterOptions(LEVEL_LABELS, players.filter(matchesRole), rosterLevel)
      .filter(({ value }) => ["all", "major", "futures"].includes(value) || levelsPresent.has(value)),
    roles: filterOptions(ROLE_LABELS, players.filter(matchesLevel), (player) => player.role)
  };
}
