import { ratingOrder } from "./otherStats.js";

// Keep promises per player so overlapping selections can reuse work in flight.
export function queueComparisonHistories(requests, ids, loadOne, loadGroup) {
  const missing = [...new Set(ids)].filter((id) => !requests.has(id));
  if (!missing.length) return;
  if (missing.length === 1) {
    requests.set(missing[0], loadOne(missing[0]));
    return;
  }
  const batch = loadGroup(missing).then(({ histories }) => new Map(histories.map((history) => [history.playerId, history])));
  for (const id of missing) {
    requests.set(id, batch.then((histories) => {
      if (!histories.has(id)) throw new Error("Player history is unavailable");
      return histories.get(id);
    }));
  }
}

export function comparisonRoster(sections, teamKey) {
  const players = new Map();
  const labelCounts = new Map();
  for (const section of sections ?? []) {
    for (const club of section.teams ?? []) {
      const team = teamKey(club.team || club.teamName) || "소속 미상";
      const released = section.league?.replace(/\s/g, "") === "소속말소";
      for (const [role, roster] of [["타자", club.batters], ["투수", club.pitchers]]) {
        for (const entry of roster ?? []) {
          if (!entry.playerId || players.has(entry.playerId)) continue;
          const label = [entry.name, team, role].join(" · ");
          players.set(entry.playerId, { ...entry, team, role, label, released });
          labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
        }
      }
    }
  }
  return [...players.values()].map((player) => {
    const id = player.playerId.match(/^(?:player:kbo:)?(\d+)(?::(?:pitcher|batter))?$/)?.[1];
    const identity = labelCounts.get(player.label) > 1 ? (id ? `KBO ${id}` : player.playerId) : "";
    const team = player.released ? `${player.team} (소속 말소)` : player.team;
    return { ...player, shortId: id || player.playerId, detail: [team, player.role, identity].filter(Boolean).join(" · ") };
  }).sort(ratingOrder);
}

export function comparisonName(player, selected) {
  const peers = selected.filter((p) => p.playerId !== player.playerId && p.name === player.name);
  if (!peers.length) return player.name;
  const qualifiers = [
    (p) => p.team,
    (p) => p.role,
    (p) => `${p.team} ${p.role}`,
    (p) => p.shortId,
    (p) => `${p.shortId} ${p.role}`
  ];
  const qualify = qualifiers.find((value) => peers.every((p) => value(p) !== value(player)));
  return `${player.name} (${qualify ? qualify(player) : player.playerId})`;
}

// One calendar tick per day. A carried value keeps its last actual observation date.
export function comparisonTimeline(players) {
  const dated = players.filter((player) => player.points.length);
  if (!dated.length) return { dates: [], series: [] };
  const starts = dated.map((player) => player.points[0].date).sort();
  const ends = dated.map((player) => player.points.at(-1).date).sort();
  const start = Date.parse(starts[0]);
  const end = Date.parse(ends.at(-1));
  const dates = [];
  for (let time = start; time <= end; time += 86_400_000) {
    dates.push(new Date(time).toISOString().slice(0, 10));
  }
  const series = dated.map((player) => {
    const points = new Map(player.points.map((point) => [point.date, point]));
    let last = null;
    return { ...player, values: dates.map((date) => {
      last = points.get(date) ?? last;
      return { value: last?.rating ?? null, observed: last?.date ?? null };
    }) };
  });
  return { dates, series };
}

export function comparisonTooltip({ dates, series }, date) {
  const index = dates.indexOf(date);
  if (index < 0) return "";
  const rows = series.map((player) => {
    const { value, observed } = player.values[index];
    const score = Number.isFinite(value) ? value.toFixed(1) : "—";
    const asOf = observed && observed !== date ? ` (${observed.slice(5).replace("-", ".")} 기준)` : "";
    const label = player.context ? `${player.chartName} · ${player.context}` : player.chartName;
    return `${label}   ${score}${asOf}`;
  });
  return [date, ...rows].join("\n");
}
