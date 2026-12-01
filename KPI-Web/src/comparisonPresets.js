import draft from "./content/draft-2026-round-one.json" with { type: "json" };
import { KBO_TEAMS, ratingOrder } from "./otherStats.js";
import { DEFAULT_ROTATION_TEAM, ROTATION_PRESET } from "./comparisonSelection.js";

// A drafted player can have a KBO identity but no rating snapshot yet.
export function includeDraftPicks(players, season) {
  if (!players.length || !["2026", "2027"].includes(String(season))) return players;
  const ids = new Set(players.map((player) => player.playerId));
  const unrated = draft.picks.filter((pick) => !ids.has(pick.playerId)).map(({ name, team, playerId }) => {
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
  for (const [entries, role] of [[groups?.openingCleanup, "타자"], [groups?.koreaSeriesGameOne, "타자"], [groups?.rotations, "투수"]]) {
    for (const { playerId, name, team } of entries ?? []) {
      if (!playerId || !name || byId.has(playerId)) continue;
      const shortId = playerId.match(/^player:kbo:(\d+):/)?.[1] ?? playerId;
      byId.set(playerId, { playerId, shortId, name, team, role, detail: `${team} 경기 당시 · ${role} · ${shortId}`, rating: null });
    }
  }
  return [...byId.values()];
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
  preview = false, archivePlayers = null, comparisonGroups = null, rotationTeam = DEFAULT_ROTATION_TEAM
} = {}) {
  const starterRoster = preview ? archivePlayers ?? [] : players;
  const starterIds = new Set(starterRoster.filter((p) => p.pitcherUsage?.isStarter)
    .map((player) => player.playerId));
  const openers = comparisonGroups?.openingCleanup;
  const ks = comparisonGroups?.koreaSeriesGameOne;
  const rotation = comparisonGroups?.rotations?.filter((row) => row.team === rotationTeam).slice(0, 5);
  const orderAtGame = (row) => `${row.team} ${row.battingOrder}번`;
  return [
    {
      id: "draft-2026-r1", label: "2026 신인 1라운드",
      description: "2026 신인 드래프트 1라운드 지명 순서입니다. 키움은 KIA에서 넘겨받은 지명권을 포함해 두 명을 지명했습니다.",
      sourceUrl: draft.sourceUrl,
      playerIds: draft.picks.map((pick) => pick.playerId)
    },
    {
      id: "domestic-aces", label: "구단별 국내 1선발",
      description: preview
        ? "2026년 최종 1군 선발 분류를 이어받아, 구단별 국내 선발 중 2027년 시작 폼이 가장 높은 선수를 골랐습니다."
        : "최근 최대 50타석 중 1군 선발로 상대한 비율이 절반 이상인 국내 투수 중 구단별 폼 1위입니다.",
      requiresArchive: preview,
      ...clubLeaders(players.filter((p) => p.role === "투수" && p.isDomesticPlayer === true && starterIds.has(p.playerId)))
    },
    {
      id: "top-batters", label: "구단별 최고 타자",
      description: `소속 말소 선수를 제외한 구단별 타자 중 ${preview ? "시작 폼" : String(season) === "2026" ? "시즌 최종 폼" : "현재 폼"}이 가장 높은 선수입니다.`,
      ...clubLeaders(players.filter((p) => p.role === "타자"))
    },
    {
      id: "opening-cleanup", label: "개막전 4번 타자",
      description: `${season}년 구단별 첫 1군 정규시즌 경기에서 선발 4번 타자로 출전한 선수입니다.`,
      emptyMessage: "이 시즌의 개막전 선발 타순이 없습니다.",
      missingTeams: openers?.length ? KBO_TEAMS.filter((team) => !openers.some((row) => row.team === team)) : [],
      ...recordedGroup(openers, orderAtGame)
    },
    {
      id: "korean-series-heart", label: "한국시리즈 1차전 3~5번",
      description: `${ks?.[0]?.date ?? season + "년"} 한국시리즈 1차전 양 팀의 선발 3·4·5번 타자입니다.`,
      emptyMessage: "이 시즌의 한국시리즈 1차전 선발 타순이 없습니다.",
      ...recordedGroup(ks, orderAtGame)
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
