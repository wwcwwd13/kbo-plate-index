import { awards, contractReports, domesticDeals, faApplicants, foreignTeams, trades } from "./content/stove2027.js";
import { fa2027Contracts } from "./content/fa2027Contracts.js";
import { valuePerEok } from "./contractMetrics.js";

export const filters = ["전체", "FA", "비FA 다년계약", "자유계약"];
export const legacyFilters = { "#fa": "FA", "#multi": "비FA 다년계약", "#free": "자유계약" };
export const contractOrder = { key: "date", direction: 1 };
export const formOrder = { key: "final", direction: -1 };

export function sortRows(rows, order, fallback) {
  function compare(a, b, { key, direction }) {
    const x = a[key], y = b[key];
    if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1;
    return (typeof x === "string" ? x.localeCompare(y, "ko") : x - y) * direction;
  }
  return [...rows].sort((a, b) => compare(a, b, order) || compare(a, b, fallback)
    || a.name.localeCompare(b.name, "ko"));
}

function form(player, ratings) {
  const record = ratings.get(player.playerId);
  return { ...player, final: record?.rating, peak: record?.peakRating, usage: record?.pitcherUsage };
}

export function buildMarket(ratings, salaries, contracts = fa2027Contracts, compensation = awards) {
  function domestic(player) {
    const entry = salaries[player.playerId];
    const salary = player.salary ?? (entry?.currency === "KRW" ? entry.amount / 10000 : null);
    const row = form(player, ratings);
    return { ...row, age: 2026 - player.birthYear, salary, value: valuePerEok(row.final, salary) };
  }

  const signed = [], pending = [];
  for (const player of [...faApplicants, ...domesticDeals]) {
    const row = domestic(player);
    const contract = player.kind === "FA" ? contracts[player.kboId] : player.contract;
    if (!contract) {
      pending.push({ ...row, report: contractReports[player.kboId] });
      continue;
    }
    const { date, team, contractTotal, years } = contract;
    const annual = contractTotal && years ? contractTotal / years : null;
    const signAndTrade = player.kind === "FA" && trades
      .flatMap(trade => trade.players)
      .find(p => p.signAndTrade && p.kboId === player.kboId && p.from === team);
    const to = signAndTrade?.to ?? team;
    const isTransfer = player.kind === "FA" && to !== player.from;
    const award = isTransfer && !signAndTrade ? compensation[player.kboId] : null;
    signed.push({
      ...row, date, to, signAndTrade: Boolean(signAndTrade), source: contract.source, category: player.kind + (player.grade ?? ""),
      term: contract.term ?? (years ? years + "년" : null), years, total: contractTotal, annual,
      delta: annual != null && row.salary != null ? annual - row.salary : null,
      newValue: valuePerEok(row.final, annual), isTransfer,
      // The award follows its parent through every filter/sort and never counts as a signing.
      award: award && { ...award, player: award.player && domestic({ ...award.player, to: player.from }) }
    });
  }
  const exchanges = trades.map(t => ({ ...t, players: t.players.map(domestic) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const foreign = foreignTeams.map(group => ({
    team: group.team,
    count: group.players.filter(p => p.status !== "결별").length,
    players: group.players.map(p => {
      const annual = p.total == null ? null : p.total / p.years;
      return { ...form(p, ratings), annual,
        delta: p.previous != null && annual != null ? annual - p.previous : null };
    })
  }));
  return { signed, pending, exchanges, foreign };
}

export const ratedPlayerIds = [...new Set([
  ...faApplicants, ...domesticDeals, ...Object.values(awards).map(a => a.player),
  ...trades.flatMap(t => t.players), ...foreignTeams.flatMap(t => t.players)
].map(p => p?.playerId).filter(Boolean))];

// Only request history when the team response doesn't already include the peak.
export function historyBatches(ratings) {
  const ids = ratedPlayerIds.filter(id => !Number.isFinite(ratings.get(id)?.peakRating));
  const batches = [];
  for (let i = 0; i < ids.length; i += 10) batches.push(ids.slice(i, i + 10));
  return batches;
}

export function foreignSlots(players) {
  const active = players.filter(p => p.status !== "결별");
  const regular = active.filter(p => !p.aq);
  const pitcher = regular.find(p => p.position === "투수");
  const batter = regular.find(p => p.position !== "투수");
  const remaining = regular.find(p => p !== pitcher && p !== batter);
  return {
    slots: [pitcher, remaining, batter, active.find(p => p.aq)],
    departed: players.filter(p => p.status === "결별")
  };
}
