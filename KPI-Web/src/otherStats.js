const TEAM_ALIASES = {
  lg: "LG", hh: "한화", ss: "삼성", ssg: "SSG", nc: "NC",
  kt: "KT", ob: "두산", lt: "롯데", kia: "KIA", wo: "키움"
};
export const KBO_TEAMS = Object.values(TEAM_ALIASES);

export function teamKey(value) {
  const key = String(value ?? "").trim().toLowerCase();
  return TEAM_ALIASES[key] ?? String(value ?? "").trim();
}

// Ulsan uses the same free-agent label for its domestic and foreign signings.
// https://www.news1.kr/sports/baseball/6373479
const ULSAN_2026_FOREIGN_PLAYERS = new Set([
  "player:kbo:31012:batter", // Alex Hall
  "player:kbo:31017:pitcher", // Akitake Okada
  "player:kbo:31011:pitcher", // Jui Kobayashi
  "player:kbo:31048:pitcher", // Taisei Naga
  "player:uswhales:sono-yuto-20000720:pitcher"
]);

export function internationalContractType(player) {
  if (player.team === "울산") {
    return ULSAN_2026_FOREIGN_PLAYERS.has(player.playerId) ? "foreign-player" : undefined;
  }
  if (player.contractType === "아시아쿼터") return "asia-quota";
  if (player.isDomesticPlayer !== true && ["자유선발", "부상 대체"].includes(player.contractType)) return "foreign-player";
  return undefined;
}

export function ratingOrder(a, b) {
  return Number(b.rating ?? -Infinity) - Number(a.rating ?? -Infinity)
    || String(a.name).localeCompare(String(b.name), "ko");
}

export const SALARY_VALUE_BASE = 50;
const ONE_HUNDRED_MILLION_WON = 100_000_000;

export function buildSalaryValueRankings(players, salaries, exchangeRates = {}, { bySalary = false } = {}) {
  const ranked = [];
  let eligible = 0;
  for (const player of players) {
    const rating = Number(player.rating);
    if (player.rating == null || !Number.isFinite(rating)
      || (bySalary ? rating > SALARY_VALUE_BASE : rating < SALARY_VALUE_BASE)) continue;
    eligible += 1;
    const salary = salaries[player.playerId];
    if (!salary || !Number.isFinite(salary.amount) || salary.amount <= 0) continue;
    const exchange = salary.currency === "KRW" ? null : exchangeRates[player.playerId];
    const rate = salary.currency === "KRW" ? 1 : exchange?.krwPerUnit;
    if (!Number.isFinite(rate) || rate <= 0) continue;
    const extensionKrw = (salary.extensions ?? []).reduce(
      (sum, extension) => sum + extension.amount * extension.krwPerUnit, 0
    );
    const salaryKrw = salary.amount * rate + extensionKrw;
    if (!Number.isFinite(salaryKrw) || salaryKrw <= 0) continue;
    const value = (rating - SALARY_VALUE_BASE) * ONE_HUNDRED_MILLION_WON / salaryKrw;
    ranked.push({ ...player, salaryKrw, salaryConverted: exchange != null, value });
  }
  ranked.sort((a, b) => (bySalary ? b.salaryKrw - a.salaryKrw : b.value - a.value)
    || ratingOrder(a, b) || a.playerId.localeCompare(b.playerId));
  return { ranked, eligible };
}

export function rankTeamsByMetric(teams, key) {
  return new Map([...teams]
    .filter((team) => team[key] != null && Number.isFinite(Number(team[key])))
    .sort((a, b) => Number(b[key]) - Number(a[key]) || a.team.localeCompare(b.team, "ko"))
    .map((team, index) => [team.team, index + 1]));
}

function archiveTeamStrength(sections, rankByTeam) {
  const rosters = new Map([...rankByTeam.keys()].map((team) => [
    team, { batters: new Map(), pitchers: new Map() }
  ]));
  for (const section of sections) {
    if (String(section.league).replace(/\s/g, "") === "소속말소") continue;
    for (const team of section.teams ?? []) {
      const key = teamKey(team.team ?? team.teamName);
      const roster = rosters.get(key === "고양" ? "키움" : key);
      if (!roster) continue;
      for (const role of ["batters", "pitchers"]) {
        for (const player of team[role] ?? []) {
          if (!player.playerId || player.rating == null || !Number.isFinite(Number(player.rating))) continue;
          if (!roster[role].has(player.playerId)) roster[role].set(player.playerId, Number(player.rating));
        }
      }
    }
  }
  const topNineMean = (ratings) => {
    const top = [...ratings.values()].sort((a, b) => b - a).slice(0, 9);
    return top.length ? top.reduce((sum, rating) => sum + rating, 0) / top.length : null;
  };
  return [...rosters].map(([team, roster]) => {
    const batterStrength = topNineMean(roster.batters);
    const pitcherStrength = topNineMean(roster.pitchers);
    return {
      team, leagueRank: rankByTeam.get(team), batterStrength, pitcherStrength,
      teamStrength: batterStrength == null || pitcherStrength == null
        ? null : (batterStrength + pitcherStrength) / 2
    };
  });
}

export function buildOtherStats(data, standings, latestDiff, { archived = false, archiveRatings = null, salaries = null, exchangeRates } = {}) {
  const sections = Array.isArray(data?.sections) ? data.sections : [];
  const releaseDates = new Map();
  for (const section of archiveRatings?.sections ?? []) {
    for (const team of section.teams ?? []) {
      for (const player of [...(team.batters ?? []), ...(team.pitchers ?? [])]) {
        if (player.releaseDate) releaseDates.set(player.playerId, player.releaseDate);
      }
    }
  }
  const major = sections.find((section) => section.league === "1군");
  const rankByTeam = new Map((standings?.teams ?? []).map((entry) => [teamKey(entry.team), entry.rank]));
  const teams = archived ? archiveTeamStrength(sections, rankByTeam) : (major?.teams ?? []).map((team) => ({
    team: teamKey(team.team),
    leagueRank: rankByTeam.get(teamKey(team.team)) ?? null,
    teamStrength: team.averages?.average18 ?? null,
    batterStrength: team.averages?.batter ?? null,
    pitcherStrength: team.averages?.pitcher ?? null
  }));

  const players = new Map();
  const latestDate = latestDiff?.meta?.date ?? null;
  const matchingDiff = latestDate === data?.meta?.asOf
    && latestDiff?.meta?.modelVersion === data?.meta?.modelVersion;
  const dailyPlayers = new Map();
  if (matchingDiff) {
    for (const section of latestDiff.sections ?? []) {
      for (const team of section.teams ?? []) {
        for (const player of [...(team.batters ?? []), ...(team.pitchers ?? [])]) {
          if (player.playerId) dailyPlayers.set(player.playerId, player);
        }
      }
    }
  }
  for (const section of sections) {
    for (const team of section.teams ?? []) {
      for (const [role, roster] of [["batter", team.batters], ["pitcher", team.pitchers]]) {
        for (const player of roster ?? []) {
          if (!player.playerId || players.has(player.playerId)) continue;
          players.set(player.playerId, {
            ...player,
            releaseDate: player.releaseDate ?? releaseDates.get(player.playerId),
            role,
            rosterSection: section.league,
            team: teamKey(team.team ?? team.teamName),
            latestDateDelta: dailyPlayers.get(player.playerId)?.ratingDelta ?? null,
            latestDateDiff: dailyPlayers.get(player.playerId) ?? null
          });
        }
      }
    }
  }
  const all = [...players.values()];
  const byRole = (role, filter = () => true) => all.filter((player) => player.role === role && filter(player)).sort(ratingOrder);
  const international = all.filter((player) => player.rating != null && Number.isFinite(Number(player.rating)))
    .sort(ratingOrder);
  return {
    teams,
    salaryValue: salaries ? buildSalaryValueRankings(all, salaries, exchangeRates) : null,
    highSalaryLowForm: salaries ? buildSalaryValueRankings(all, salaries, exchangeRates, { bySalary: true }) : null,
    batters: byRole("batter").slice(0, 50),
    pitchers: byRole("pitcher").slice(0, 50),
    foreignPitchers: international.filter((player) => internationalContractType(player) === "foreign-player" && player.role === "pitcher"),
    foreignBatters: international.filter((player) => internationalContractType(player) === "foreign-player" && player.role === "batter"),
    asiaQuota: international.filter((player) => internationalContractType(player) === "asia-quota")
  };
}

export function buildLineupPools(data) {
  const sections = Array.isArray(data?.sections) ? data.sections : [];
  const major = sections.find((section) => section.league === "1군");
  const pools = new Map((major?.teams ?? []).map((team) => [teamKey(team.team), {
    team: teamKey(team.team), batters: new Map(), pitchers: new Map(), latestLineup: team.latestLineup ?? null
  }]));

  for (const section of sections) {
    for (const team of section.teams ?? []) {
      const pool = pools.get(teamKey(team.team));
      if (!pool) continue;
      for (const [source, target] of [["batters", pool.batters], ["pitchers", pool.pitchers]]) {
        for (const player of team[source] ?? []) {
          if (!player.playerId || target.has(player.playerId)) continue;
          target.set(player.playerId, { ...player, league: section.league });
        }
      }
    }
  }

  return [...pools.values()].map((pool) => ({
    team: pool.team,
    latestLineup: pool.latestLineup,
    batters: [...pool.batters.values()].sort((a, b) => (a.league === "1군" ? 0 : 1) - (b.league === "1군" ? 0 : 1) || a.name.localeCompare(b.name, "ko")),
    pitchers: [...pool.pitchers.values()].sort((a, b) => (a.league === "1군" ? 0 : 1) - (b.league === "1군" ? 0 : 1) || a.name.localeCompare(b.name, "ko"))
  }));
}

export function lineupWeightedRating(batterRatings, pitcherRating) {
  if (batterRatings.length !== 9 || batterRatings.some((rating) => rating == null || !Number.isFinite(Number(rating)))
    || pitcherRating == null || !Number.isFinite(Number(pitcherRating))) return null;
  return (batterRatings.reduce((sum, rating) => sum + Number(rating), 0) + 6 * Number(pitcherRating)) / 15;
}

export function moveLineupBatter(batters, fromIndex, toIndex) {
  if (fromIndex < 0 || fromIndex >= batters.length || toIndex < 0 || toIndex >= batters.length || fromIndex === toIndex) return batters;
  const reordered = [...batters];
  reordered.splice(toIndex, 0, reordered.splice(fromIndex, 1)[0]);
  return reordered;
}
