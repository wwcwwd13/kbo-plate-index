import React, { useEffect, useMemo, useRef, useState } from "react";
import { fetchPlayerRatingHistories, fetchPlayerRatingHistory, fetchRatingDiff, fetchRatingDiffDates, fetchTeamArchive2026, fetchTeamRatings, OPENING_PREVIEW_MODEL } from "./data";
import { selectedSeason } from "./season";
import { comparisonName, comparisonRoster, comparisonTimeline, comparisonTooltipRows, queueComparisonHistories } from "./playerComparisonData";
import { buildComparisonPresets, firstDomesticStarters, includeDraftPicks, includeGameParticipants, includeVerifiedForeignContracts } from "./comparisonPresets";
import { COMPARISON_LIMIT, DEFAULT_ROTATION_TEAM, comparisonChoiceUrl, comparisonSlots, readComparisonChoice, usesComparisonTeam } from "./comparisonSelection";
import { KBO_TEAMS } from "./otherStats";
import { ratingBandAreas } from "./ratingChartAxis";
import "./playerComparison.css";

const COLORS = ["#225c87", "#a84829", "#157866", "#7853a1", "#9b6813", "#ab4774", "#376cac", "#657c2b", "#665455", "#167e94"];
const seriesColor = (slot) => COLORS[slot] ?? `hsl(${(slot * 137.508) % 360}, 65%, 34%)`;
const lineType = (slot) => slot >= 5 ? "dashed" : "solid";
const score = (rating) => Number.isFinite(rating) ? rating.toFixed(1) : "—";
const escapeTooltipText = (text) => text.replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char]);

function formatComparisonTooltip(timeline, date) {
  const rows = comparisonTooltipRows(timeline, date);
  if (!rows.length) return "";
  return [escapeTooltipText(date), ...rows.map(({ label, slot, rating }) =>
    `<div class="compare-tooltip-row"><span class="compare-legend-line" style="--series-color:${seriesColor(slot)};--series-line:${lineType(slot)}"></span><span>${escapeTooltipText(label)}</span><span class="compare-tooltip-score">${score(rating)}</span></div>`
  )].join("");
}

function highlightComparisonSeries(chart, playerId) {
  chart?.dispatchAction({ type: "downplay" });
  if (playerId) chart?.dispatchAction({ type: "highlight", seriesId: playerId });
}

function PlayerPicker({ players, selected, onToggle }) {
  const [search, setSearch] = useState("");
  const [team, setTeam] = useState("");
  const [role, setRole] = useState("");
  const [limit, setLimit] = useState(30);
  const teams = useMemo(() => [...new Set(players.map((p) => p.team))].filter(Boolean).sort((a, b) => a.localeCompare(b, "ko")), [players]);
  const query = search.trim().toLowerCase();
  const filtered = query ? players.filter((player) => (!team || player.team === team) && (!role || player.role === role)
    && (player.name.toLowerCase().includes(query) || player.playerId.toLowerCase().includes(query)))
    : selected.map(({ id, player, chartName }) => player ?? { playerId: id, name: chartName, detail: "이 시즌에 없는 선수" });
  const selectedIds = new Set(selected.map((item) => item.id));
  const update = (setter, value) => { setter(value); setLimit(30); };

  return <aside className="sheet-card compare-picker" aria-labelledby="compare-picker-title">
    <div className="compare-picker-controls">
      <h3 id="compare-picker-title">선수 선택</h3>
      <input type="search" className="compare-search" aria-label="선수 이름 또는 KBO ID 검색" placeholder="선수 이름 또는 KBO ID"
        value={search} onChange={(event) => update(setSearch, event.target.value)} />
      <div className="compare-filters">
        <select aria-label="구단" value={team} disabled={!query} onChange={(event) => update(setTeam, event.target.value)}>
          <option value="">전체 구단</option>{teams.map((name) => <option key={name}>{name}</option>)}
        </select>
        <select aria-label="역할" value={role} disabled={!query} onChange={(event) => update(setRole, event.target.value)}>
          <option value="">타자·투수</option><option>타자</option><option>투수</option>
        </select>
      </div>
    </div>
    <ul className="compare-results" aria-label={query ? "선수 검색 결과" : "선택한 선수"}>
      {filtered.slice(0, limit).map((p) => {
        const checked = selectedIds.has(p.playerId);
        return <li key={p.playerId}><button type="button" aria-pressed={checked} disabled={!checked && selected.length >= COMPARISON_LIMIT}
          onClick={() => onToggle(p.playerId)}><span><strong>{p.name}</strong><small>{p.detail}</small></span>
          <span className="compare-check" aria-hidden="true">{checked ? "✓" : "+"}</span></button></li>;
      })}
      {query && !filtered.length && <li className="compare-result-note">검색 결과가 없습니다.</li>}
      {filtered.length > limit && <li><button className="compare-more" type="button" onClick={() => setLimit(limit + 30)}>선수 더 보기</button></li>}
    </ul>
  </aside>;
}

function FormChart({ timeline, highlightedPlayerId }) {
  const element = useRef(null);
  const chartRef = useRef(null);
  const highlightedRef = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    highlightedRef.current = highlightedPlayerId;
    highlightComparisonSeries(chartRef.current, highlightedPlayerId);
  }, [highlightedPlayerId]);
  useEffect(() => {
    let cancelled = false;
    let chart;
    let observer;
    const resize = () => chart?.resize();
    setFailed(false);
    import("./echarts").then(({ default: echarts }) => {
      if (cancelled || !element.current) return;
      chart = echarts.init(element.current);
      chartRef.current = chart;
      const { dates, series } = timeline;
      const ratings = series.flatMap((p) => p.values.map(({ value }) => value).filter(Number.isFinite));
      const floor = Math.floor((Math.min(...ratings) - 1) / 2) * 2;
      const ceiling = Math.ceil((Math.max(...ratings) + 1) / 2) * 2;
      chart.setOption({
        animation: false,
        grid: { top: 18, right: 14, bottom: 34, left: 36 },
        xAxis: { type: "category", data: dates, boundaryGap: dates.length === 1,
          axisLine: { lineStyle: { color: "#c8cdd0" } }, axisTick: { show: false },
          axisLabel: { color: "#5f666a", hideOverlap: true,
            interval: (_, date) => date.endsWith("-01"), formatter: (date) => date.endsWith("-01") ? `${Number(date.slice(5, 7))}월` : "" } },
        yAxis: { type: "value", min: floor, max: ceiling, splitNumber: 5,
          axisLabel: { color: "#5f666a" }, splitLine: { lineStyle: { color: "#e7e9e9" } } },
        tooltip: { trigger: "axis", renderMode: "html", confine: true, padding: [6, 8], textStyle: { fontSize: 12 }, axisPointer: { type: "line", snap: true },
          formatter: (items) => formatComparisonTooltip(timeline, items[0]?.axisValue) },
        series: series.map((p, index) => ({ id: p.playerId, name: p.chartName, type: "line", step: "end",
          markArea: index === 0 ? { silent: true, z: 0, label: { show: false }, data: ratingBandAreas(floor, ceiling) } : undefined,
          data: p.values.map((point) => point.value), showSymbol: true, showAllSymbol: true,
          symbolSize: (_, params) => p.values[params.dataIndex].observed === dates[params.dataIndex] ? 4 : 0,
          emphasis: { focus: "series", lineStyle: { width: 3 } },
          blur: { itemStyle: { opacity: 0.2 }, lineStyle: { opacity: 0.2 } },
          itemStyle: { color: seriesColor(p.slot) }, lineStyle: { width: 2, type: lineType(p.slot), color: seriesColor(p.slot) } }))
      });
      if (highlightedRef.current) highlightComparisonSeries(chart, highlightedRef.current);
      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(resize);
        observer.observe(element.current);
      } else window.addEventListener("resize", resize);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      chartRef.current = null;
      chart?.dispose();
    };
  }, [timeline]);
  return <>{failed && <p className="compare-note" role="alert">그래프를 표시하지 못했습니다.</p>}
    <div className="compare-canvas" ref={element} role="img" aria-label="선택한 선수들의 날짜별 폼 추이" /></>;
}

export default function PlayerComparison({ teamKey }) {
  const [roster, setRoster] = useState(null);
  const [rosterError, setRosterError] = useState(false);
  const [rosterAttempt, setRosterAttempt] = useState(0);
  const [openers, setOpeners] = useState(null);
  const [openersAttempt, setOpenersAttempt] = useState(0);
  const [choice, setChoice] = useState(() => readComparisonChoice(window.location.search));
  const [hoveredPlayerId, setHoveredPlayerId] = useState(null);
  const [gameHistories, setGameHistories] = useState({});
  const [attempt, setAttempt] = useState(0);
  const requests = useRef(new Map());
  const season = selectedSeason();
  useEffect(() => {
    let active = true;
    setRosterError(false);
    fetchTeamRatings(season).then((data) => {
      if (!active) return;
      const rosterPlayers = includeVerifiedForeignContracts(comparisonRoster(data.sections, teamKey), season);
      const participants = includeGameParticipants(rosterPlayers, data.comparisonGroups);
      const players = includeDraftPicks(participants, season);
      const preview = data.meta?.modelVersion === OPENING_PREVIEW_MODEL;
      setRoster({ players, preview, comparisonGroups: data.comparisonGroups });
    }).catch(() => { if (active) setRosterError(true); });
    return () => { active = false; };
  }, [season, teamKey, rosterAttempt]);

  const rotationTeam = teamKey(choice.team ?? DEFAULT_ROTATION_TEAM);
  const needsOpeners = choice.presetId === "domestic-aces" && roster && !roster.preview && !openers?.rows;
  useEffect(() => {
    if (!needsOpeners) return;
    const controller = new AbortController();
    const dates = season === "2026"
      ? fetchTeamArchive2026().then(({ games }) => games
        .filter(({ stage }) => ["1군", "정규경기", "정규리그", "정규시즌", "REGULAR"].includes(stage))
        .map(({ date }) => date))
      : fetchRatingDiffDates().then(({ dates }) => dates.filter(({ date, gameCount }) => date.startsWith(season) && gameCount > 0)
        .map(({ date }) => date));
    dates.then((days) => firstDomesticStarters(roster.players, days, (date) => {
      controller.signal.throwIfAborted();
      return fetchRatingDiff(date);
    }, teamKey))
      .then((rows) => { if (!controller.signal.aborted) setOpeners({ rows }); })
      .catch(() => { if (!controller.signal.aborted) setOpeners({ error: true }); });
    return () => controller.abort();
  }, [needsOpeners, roster, season, teamKey, openersAttempt]);

  const presets = useMemo(() => roster ? buildComparisonPresets(roster.players, season, {
    preview: roster.preview,
    comparisonGroups: { ...roster.comparisonGroups, domesticOpeners: roster.preview ? [] : openers?.rows }, rotationTeam
  }) : [], [roster, season, openers, rotationTeam]);
  const preset = presets.find((item) => item.id === choice.presetId);
  const selection = useMemo(() => choice.presetId ? comparisonSlots(preset?.playerIds ?? [], Infinity) : choice.players, [choice, preset]);
  const selected = useMemo(() => {
    if (!roster) return [];
    const byId = new Map(roster.players.map((p) => {
      const former = preset?.playerOverrides?.get(p.playerId);
      return [p.playerId, former ? { ...p, ...former, detail: `${former.team} (소속 말소) · ${p.role}` } : p];
    }));
    const players = selection.map(({ id }) => byId.get(id)).filter(Boolean);
    return selection.map(({ id, slot }) => {
      const player = byId.get(id);
      return { id, slot, player, chartName: player ? comparisonName(player, players) : id };
    });
  }, [roster, selection, preset]);

  const histories = useMemo(() => {
    if (!roster?.preview) return gameHistories;
    return Object.fromEntries(selected.filter(({ player }) => player).map(({ id, player }) => [
      id, { initialRating: Number.isFinite(player.rating) ? player.rating : null, points: [] }
    ]));
  }, [roster, selected, gameHistories]);

  useEffect(() => {
    if (roster?.preview) return;
    let active = true;
    const ids = selected.filter(({ player }) => player).map(({ id }) => id);
    queueComparisonHistories(requests.current, ids, fetchPlayerRatingHistory, fetchPlayerRatingHistories);
    for (const id of ids) {
      const record = (value) => {
        if (active) setGameHistories((current) => current[id] === value ? current : { ...current, [id]: value });
      };
      requests.current.get(id).then(record, () => record(null));
    }
    return () => { active = false; };
  }, [roster?.preview, selected, attempt]);

  function choose(next) {
    setHoveredPlayerId(null);
    setChoice(next);
    window.history.replaceState(window.history.state, "", comparisonChoiceUrl(window.location.href, next));
  }
  function toggle(id) {
    const next = selection.filter((p) => p.id !== id);
    if (next.length === selection.length) {
      if (next.length >= COMPARISON_LIMIT) return;
      const slot = COLORS.findIndex((_, index) => !next.some((p) => p.slot === index));
      if (slot < 0) return;
      next.push({ id, slot });
    }
    choose({ presetId: null, players: next });
  }
  function retry(id) {
    requests.current.delete(id);
    setGameHistories((current) => ({ ...current, [id]: undefined }));
    setAttempt((current) => current + 1);
  }
  function retryOpeners() {
    setOpeners(null);
    setOpenersAttempt((value) => value + 1);
  }
  const timeline = useMemo(() => comparisonTimeline(selected.filter(({ id }) => histories[id]?.points?.length)
    .map(({ id, slot, player, chartName }) => ({ ...player, slot, chartName, context: preset?.entryNotes?.get(id),
      initialRating: histories[id].initialRating, points: histories[id].points }))), [selected, histories, preset]);
  const waiting = selected.some(({ id, player }) => player && histories[id] === undefined);
  const hasEmpty = selected.some(({ id, player }) => player && histories[id]?.points?.length === 0);

  return <main className="page-content compare-page">
    <header className="compare-title"><h2>선수 비교</h2><span>{season} 시즌</span></header>
    {rosterError ? <p className="sheet-card compare-note" role="alert">선수 명단을 불러오지 못했습니다. <button type="button" onClick={() => setRosterAttempt(rosterAttempt + 1)}>다시 시도</button></p>
      : !roster ? <p className="sheet-card compare-note" role="status">선수 명단을 불러오는 중입니다.</p>
      : !roster.players.length ? <p className="sheet-card compare-note">이 시즌에 비교할 수 있는 선수가 없습니다.</p>
      : <>
        <div className="compare-presets" role="group" aria-label="비교 프리셋">
          <strong>프리셋</strong>
          {presets.map((item) => <button key={item.id} type="button" aria-pressed={item.id === choice.presetId}
            onClick={() => choose({ presetId: item.id, players: [], team: usesComparisonTeam(item.id) ? rotationTeam : undefined })}>{item.label}</button>)}
        </div>
        {usesComparisonTeam(preset?.id) && <div className="compare-rotation-teams" role="group" aria-label="비교할 구단">
          <strong>구단</strong>
          {KBO_TEAMS.map((team) => <button key={team} type="button" aria-pressed={team === rotationTeam}
            onClick={() => choose({ presetId: preset.id, players: [], team })}>{team}</button>)}
        </div>}
        {preset && <p className="compare-preset-note" role="status">{preset.description}
          {preset.missingTeams?.length > 0 && ` · 선정 선수 없는 구단 ${preset.missingTeams.join(", ")}`}
          {preset.sourceUrl && <> · <a href={preset.sourceUrl} target="_blank" rel="noreferrer">지명 명단 출처</a></>}</p>}
        {choice.presetId && !preset && <p className="compare-preset-note" role="status">이 시즌에서 선택할 수 없는 프리셋입니다.</p>}
        <div className="compare-layout">
        <PlayerPicker players={roster.players} selected={selected} onToggle={toggle} />
        <section className="sheet-card compare-panel" aria-labelledby="compare-graph-title">
          <div className="compare-panel-heading"><h3 id="compare-graph-title">폼 추이</h3><div className="compare-selection-count">
            <span>선택 {selection.length}{selection.length <= COMPARISON_LIMIT ? ` / ${COMPARISON_LIMIT}` : ""}명</span>
            {selected.length > 0 && <button type="button" className="compare-clear" onClick={() => choose({ presetId: null, players: [] })}>전체 해제</button>}
          </div></div>
          {needsOpeners ? <div className="compare-placeholder" role="status">{openers?.error ? <div>
            시즌 초 선발 기록을 불러오지 못했습니다. <button type="button" onClick={retryOpeners}>다시 시도</button>
          </div> : "시즌 초 선발 기록을 불러오는 중입니다."}</div>
          : preset?.recordsUnavailable ? <div className="compare-placeholder" role="status"><div>
            이 시즌의 선발 명단 데이터를 불러올 수 없습니다. <button type="button" onClick={() => setRosterAttempt(rosterAttempt + 1)}>다시 불러오기</button>
          </div></div>
          : !selected.length ? <p className="compare-placeholder">{preset?.emptyMessage ?? (preset ? "이 시즌에는 프리셋 조건에 맞는 선수가 없습니다." : "비교할 선수를 선택해 주세요.")}</p> : <>
            <ul className="compare-legend" aria-label="비교할 선수">
              {selected.map(({ id, slot, player, chartName }) => {
                const history = player ? histories[id] : undefined;
                return <li key={id} style={{ "--series-color": seriesColor(slot), "--series-line": lineType(slot) }} aria-busy={Boolean(player && history === undefined)}
                  onMouseEnter={() => setHoveredPlayerId(id)} onMouseLeave={() => setHoveredPlayerId(null)}>
                  <span className="compare-legend-line" aria-hidden="true" />
                  <span className="compare-legend-name">{chartName}</span>
                  {(usesComparisonTeam(preset?.id) || preset?.id === "asia-quota") && preset.entryNotes?.has(id) && <small>{preset.entryNotes.get(id)}</small>}
                  {player?.contractType === "아시아쿼터" && <small title="아시아쿼터">AQ</small>}
                  {player?.released && <small>소속 말소</small>}
                  {!player && <small>이 시즌에 없는 선수</small>}
                  {history === null && <button className="compare-retry" type="button" aria-label={`${chartName} 기록 불러오기 재시도`} onClick={() => retry(id)}>다시 시도</button>}
                  {history?.points.length === 0 && <small>{Number.isFinite(history.initialRating) ? `시작 폼 ${score(history.initialRating)}` : "경기 기록 없음"}</small>}
                  <button className="compare-remove" type="button" aria-label={`${chartName} 비교에서 제외`} onClick={() => toggle(id)}>×</button>
                </li>;
              })}
            </ul>
            {timeline.dates.length > 0 ? <FormChart timeline={timeline}
              highlightedPlayerId={timeline.series.some((player) => player.playerId === hoveredPlayerId) ? hoveredPlayerId : null} />
              : waiting ? <p className="compare-placeholder" role="status">폼 기록을 불러오는 중입니다.</p>
              : hasEmpty ? <p className="compare-placeholder">{roster.preview ? "시즌 경기 전입니다. 지난 시즌에서 이어받은 시작 폼을 표시합니다." : "선택한 선수에게 이 시즌의 경기별 폼 기록이 없습니다."}</p> : null}
          </>}
        </section>
      </div></>}
  </main>;
}
