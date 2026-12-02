import draft2025 from "./content/draft-2025-round-one.json" with { type: "json" };
import draft2026 from "./content/draft-2026-round-one.json" with { type: "json" };
import foreign2026 from "./content/foreign-roster-2026.json" with { type: "json" };
import { KBO_TEAMS, ratingOrder } from "./otherStats.js";
import { DEFAULT_ROTATION_TEAM, TEAM_FOREIGN_PRESET, ROTATION_PRESET } from "./comparisonSelection.js";

const drafts = [[2026, draft2026], [2025, draft2025]];
const foreignContracts = new Set(["자유선발", "아시아쿼터", "부상 대체"]);

export function includeVerifiedForeignContracts(players, season) {
  if (String(season) !== "2026") return players;
  // KBO profile IDs identify injury replacements. Wells's KBO profile
  // describes his 2025 Kiwoom contract rather than his 2026 LG quota slot.
  return players.map((player) => {
    const contractType = foreign2026.missingContractTypes[player.playerId];
    return contractType && !player.contractType ? { ...player, contractType } : player;
  });
}

// A drafted player can have a KBO identity but no rating snapshot yet.
export function includeDraftPicks(players, season) {
  if (!players.length || !["2026", "2027"].includes(String(season))) return players;
  const ids = new Set(players.map((player) => player.playerId));
  const unrated = drafts.flatMap(([, draft]) => draft.picks).filter((pick) => !ids.has(pick.playerId)).map(({ name, team, playerId }) => {
    const [, , shortId, roleCode] = playerId.split(":");
    const role = roleCode === "pitcher" ? "투수" : "타자";
    return { playerId, name, team, shortId, role, detail: `${team} 지명 · ${role}`, rating: null };
  });
  return players.concat(unrated);
}

// Keep players who appeared in the original lineups selectable even if the
// current ratings roster no longer lists them or they have no modeled PA yet.
export function includeGameParticipants(players, groups) {
  const byId = new Map(players.map((player) => [player.playerId, player]));
  for (const entries of [groups?.rotations, groups?.domesticOpeners]) {
    for (const { playerId, name, team } of entries ?? []) {
      if (!playerId || !name || byId.has(playerId)) continue;
      const shortId = playerId.match(/^player:kbo:(\d+):/)?.[1] ?? playerId;
      byId.set(playerId, { playerId, shortId, name, team, role: "투수", detail: `${team} 경기 당시 · 투수 · ${shortId}`, rating: null });
    }
  }
  return [...byId.values()];
}

export async function firstDomesticStarters(players, dates, loadDay, teamKey) {
  const domesticIds = new Set(players.filter((p) => p.isDomesticPlayer === true).map((p) => p.playerId));
  const remaining = new Set(KBO_TEAMS);
  const openers = new Map();
  // The daily 1군 list puts the pitcher who faced the first batter first.
  for (const date of [...new Set(dates)].sort()) {
    const { sections } = await loadDay(date);
    for (const section of sections ?? []) {
      if (section.league !== "1군" && section.league !== "major") continue;
      for (const club of section.teams ?? []) {
        const team = teamKey(club.team || club.teamName);
        const starter = club.pitchers?.[0];
        if (!remaining.has(team) || !domesticIds.has(starter?.playerId)) continue;
        openers.set(team, { team, playerId: starter.playerId, name: starter.name, date });
        remaining.delete(team);
      }
    }
    if (!remaining.size) break;
  }
  return KBO_TEAMS.map((team) => openers.get(team)).filter(Boolean);
}

function recordedGroup(rows, describe) {
  const entries = rows ?? [];
  return {
    playerIds: entries.map((row) => row.playerId),
    entryNotes: new Map(entries.map((row) => [row.playerId, describe(row)])),
    recordsUnavailable: !Array.isArray(rows)
  };
}

function clubLeaders(players) {
  const ranked = players.filter((player) => !player.released && Number.isFinite(player.rating))
    .sort((a, b) => ratingOrder(a, b) || a.playerId.localeCompare(b.playerId));
  const leaders = KBO_TEAMS.map((team) => ranked.find((player) => player.team === team));
  return {
    playerIds: leaders.filter(Boolean).map((player) => player.playerId),
    missingTeams: KBO_TEAMS.filter((_, index) => !leaders[index])
  };
}

export function buildComparisonPresets(players, season, {
  preview = false, comparisonGroups = null, rotationTeam = DEFAULT_ROTATION_TEAM
} = {}) {
  const domesticOpeners = comparisonGroups?.domesticOpeners;
  const rotation = comparisonGroups?.rotations?.filter((row) => row.team === rotationTeam).slice(0, 5);
  const foreign = players.filter((p) => foreignContracts.has(p.contractType)).sort(ratingOrder);
  const foreignHitters = KBO_TEAMS.map((team) => foreign.find((p) => p.team === team && p.role === "타자" && p.contractType === "자유선발" && !p.released));
  const teamForeign = foreign.filter((p) => p.team === rotationTeam);
  const quota = KBO_TEAMS.flatMap((team) => foreign.filter((p) => p.team === team && p.contractType === "아시아쿼터"));
  const formerClubs = new Map((String(season) === "2026" ? foreign2026.formerClubs : [])
    .filter((row) => row.team === rotationTeam && foreign.some((p) => p.playerId === row.playerId && p.team !== row.team))
    .map(({ playerId, team, releaseDate }) => [playerId, { team, released: true, releaseDate }]));
  return [
    ...drafts.map(([year, draft]) => ({
      id: `draft-${year}-r1`, label: `${year} 신인 1라운드`,
      description: `${year} 신인 드래프트 1라운드 지명 순서입니다. 그래프는 선택한 시즌의 폼을 표시합니다.`,
      sourceUrl: draft.sourceUrl,
      playerIds: draft.picks.map((pick) => pick.playerId)
    })),
    {
      id: "domestic-aces", label: "구단별 국내 1선발",
      description: `${season}년 1군 정규시즌에 각 구단에서 가장 먼저 선발 등판한 국내 투수입니다.`,
      emptyMessage: "이 시즌의 국내 투수 선발 등판 기록이 없습니다.",
      missingTeams: domesticOpeners?.length ? KBO_TEAMS.filter((team) => !domesticOpeners.some((row) => row.team === team)) : [],
      ...recordedGroup(domesticOpeners, (row) => `${row.team} · ${row.date.slice(5).replace("-", ".")}`)
    },
    {
      id: "top-batters", label: "구단별 최고 타자",
      description: `소속 말소 선수를 제외한 구단별 타자 중 ${preview ? "시작 폼" : String(season) === "2026" ? "시즌 최종 폼" : "현재 폼"}이 가장 높은 선수입니다.`,
      ...clubLeaders(players.filter((p) => p.role === "타자"))
    },
    {
      id: "foreign-hitters", label: "구단별 외국인 타자",
      description: "10개 구단에서 자유선발 계약으로 소속된 외국인 타자를 한 명씩 비교합니다.",
      playerIds: foreignHitters.filter(Boolean).map((p) => p.playerId),
      missingTeams: KBO_TEAMS.filter((_, index) => !foreignHitters[index])
    },
    {
      id: "asia-quota", label: "10구단 아시아쿼터",
      description: "선택한 시즌의 10개 구단 아시아쿼터 선수를 비교합니다. 소속 말소 선수도 포함합니다.",
      emptyMessage: "이 시즌의 아시아쿼터 명단이 없습니다.",
      playerIds: quota.map((p) => p.playerId),
      missingTeams: KBO_TEAMS.filter((team) => !quota.some((p) => p.team === team)),
      entryNotes: new Map(quota.map((p) => [p.playerId, p.team]))
    },
    {
      id: TEAM_FOREIGN_PRESET, label: "구단별 외국인 전체",
      description: `${rotationTeam}의 자유선발, 아시아쿼터, 부상 대체 선수를 비교합니다. 소속 말소 선수도 포함합니다.`,
      emptyMessage: `${rotationTeam}에 비교할 외국인 선수가 없습니다.`,
      playerIds: [...teamForeign.map((p) => p.playerId), ...formerClubs.keys()],
      playerOverrides: formerClubs
    },
    {
      id: ROTATION_PRESET, label: "구단별 선발 5인",
      description: `${season}년 1군 정규시즌에서 해당 구단 소속으로 선발 등판한 횟수가 많은 투수부터 최대 5명을 비교합니다.`,
      emptyMessage: KBO_TEAMS.includes(rotationTeam)
        ? `${rotationTeam}의 이 시즌 정규시즌 선발 등판 기록이 없습니다.` : "비교할 구단을 선택해 주세요.",
      ...recordedGroup(rotation, (row) => `${row.starts}선발`)
    }
  ];
}
