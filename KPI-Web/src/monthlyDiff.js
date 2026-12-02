const DAY_MS = 86_400_000;

export function monthlyDiffPeriod(dates, endDate) {
  if (!endDate) return null;
  const startDate = new Date(Date.parse(endDate) - 29 * DAY_MS).toISOString().slice(0, 10);
  return {
    startDate,
    endDate,
    gameDates: [...new Set(dates.map(({ date }) => date))].filter((date) => date >= startDate && date <= endDate).sort()
  };
}

export function diffPlayers(sections) {
  return sections.flatMap((section) => (section.teams ?? []).flatMap((team) =>
    [["batter", team.batters], ["pitcher", team.pitchers]].flatMap(([role, players]) =>
      (players ?? []).map((player) => ({ ...player, role, team: team.team, league: section.league })))));
}

export async function loadMonthlyDiff(gameDates, loadDay) {
  const totals = new Map();
  for (let index = 0; index < gameDates.length; index += 4) {
    const days = await Promise.all(gameDates.slice(index, index + 4).map(loadDay));
    for (const day of days) {
      for (const player of diffPlayers(day.sections)) {
        if (player.ratingDelta == null || player.ratingDelta === "") continue;
        const delta = Number(player.ratingDelta);
        if (!Number.isFinite(delta)) continue;
        const key = JSON.stringify([player.role, player.playerId || [player.team, player.name]]);
        // Keep the latest recorded club and league while adding changes across all clubs.
        totals.set(key, { ...player, delta: (totals.get(key)?.delta ?? 0) + delta });
      }
    }
  }
  return [...totals.values()].map((player) => ({ ...player, delta: Number(player.delta.toFixed(8)) }));
}
