import React, { useEffect, useMemo, useRef, useState } from "react";
import { fetchPlayerRatingHistories, fetchPlayerRatingHistory, fetchTeamRatings, OPENING_PREVIEW_MODEL } from "./data";
import { selectedSeason } from "./season";
import { comparisonName, comparisonRoster, comparisonTimeline, comparisonTooltipRows, queueComparisonHistories } from "./playerComparisonData";
import { buildComparisonPresets, includeDraftPicks, includeGameParticipants } from "./comparisonPresets";
import { COMPARISON_LIMIT, DEFAULT_COMPARISON_TEAM, comparisonChoiceUrl, comparisonSlots, readComparisonChoice, usesComparisonTeam } from "./comparisonSelection";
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
  if (!rows.length) return null;
  const content = document.createElement("div");
  content.innerHTML = [`<strong>${escapeTooltipText(date)}</strong>`, ...rows.map(({ label, slot, rating }) =>
    `<div class="compare-tooltip-row" data-slot="${slot}"><span class="compare-legend-line" style="--series-color:${seriesColor(slot)};--series-line:${lineType(slot)}"></span><span>${escapeTooltipText(label)}</span><span class="compare-tooltip-score">${score(rating)}</span></div>`
  )].join("");
  return content;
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

function FormChart({ timeline, tradeDate, highlightedPlayerId }) {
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
    let tooltipContent;
    let hoveredSlot;
    // ECharts reuses the tooltip DOM as the pointer moves within the same date.
    const updateTooltipFocus = () => {
      const focusedRow = tooltipContent?.querySelector(`[data-slot="${hoveredSlot}"]`);
      for (const row of tooltipContent?.querySelectorAll(".compare-tooltip-row") ?? []) {
        row.classList.toggle("is-dimmed", Boolean(focusedRow && row !== focusedRow));
      }
    };
    const resetTooltipFocus = () => {
      hoveredSlot = undefined;
      updateTooltipFocus();
    };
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
        grid: { top: tradeDate ? 28 : 18, right: 14, bottom: 34, left: 36 },
        xAxis: { type: "category", data: dates, boundaryGap: dates.length === 1,
          axisLine: { lineStyle: { color: "#c8cdd0" } }, axisTick: { show: false },
          axisLabel: { color: "#5f666a", hideOverlap: true,
            interval: (_, date) => date.endsWith("-01"), formatter: (date) => date.endsWith("-01") ? `${Number(date.slice(5, 7))}월` : "" } },
        yAxis: { type: "value", min: floor, max: ceiling, splitNumber: 5,
          axisLabel: { color: "#5f666a" }, splitLine: { lineStyle: { color: "#e7e9e9" } } },
        tooltip: { trigger: "axis", renderMode: "html", confine: true, padding: [6, 8], textStyle: { fontSize: 12 }, axisPointer: { type: "line", snap: true },
          formatter: (items) => {
            tooltipContent = formatComparisonTooltip(timeline, items[0]?.axisValue);
            updateTooltipFocus();
            return tooltipContent ?? "";
          } },
        series: series.map((p, index) => ({ id: p.playerId, name: p.chartName, type: "line", step: "end", triggerEvent: "line",
          markArea: index === 0 ? { silent: true, z: 0, label: { show: false }, data: ratingBandAreas(floor, ceiling) } : undefined,
          markLine: index === 0 && tradeDate ? {
            silent: true,
            symbol: "none",
            lineStyle: { color: "#334155", type: "dashed", width: 1.5 },
            label: {
              position: "end",
              align: dates.indexOf(tradeDate) >= dates.length / 2 ? "right" : "left",
              color: "#334155",
              fontSize: 11,
              formatter: `트레이드 ${tradeDate.slice(5).replace("-", ".")}`
            },
            data: [{ xAxis: tradeDate }]
          } : undefined,
          data: p.values.map((point) => point.value), showSymbol: true, showAllSymbol: true,
          symbolSize: (_, params) => p.values[params.dataIndex].observed === dates[params.dataIndex] ? 4 : 0,
          emphasis: { focus: "series", lineStyle: { width: 3 } },
          blur: { itemStyle: { opacity: 0.2 }, lineStyle: { opacity: 0.2 } },
          itemStyle: { color: seriesColor(p.slot) }, lineStyle: { width: 2, type: lineType(p.slot), color: seriesColor(p.slot) } }))
      });
      chart.on("mouseover", "series.line", ({ seriesIndex }) => {
        hoveredSlot = series[seriesIndex]?.slot;
        updateTooltipFocus();
      });
      chart.on("mouseout", "series.line", resetTooltipFocus);
      chart.on("globalout", resetTooltipFocus);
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
  }, [timeline, tradeDate]);
  return <>{failed && <p className="compare-note" role="alert">그래프를 표시하지 못했습니다.</p>}
    <div className="compare-canvas" ref={element} role="img"
      aria-label={`선택한 선수들의 날짜별 폼 추이${tradeDate ? ` · 트레이드 ${tradeDate}` : ""}`} /></>;
}

export default function PlayerComparison({ teamKey, playerHref }) {
  const [roster, setRoster] = useState(null);
  const [rosterError, setRosterError] = useState(false);
  const [rosterAttempt, setRosterAttempt] = useState(0);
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
      const rosterPlayers = comparisonRoster(data.sections, teamKey);
      const participants = includeGameParticipants(rosterPlayers, data.comparisonGroups);
      const players = includeDraftPicks(participants, data.comparisonGroups?.draftClasses);
      const preview = data.meta?.modelVersion === OPENING_PREVIEW_MODEL;
      setRoster({ players, preview, comparisonGroups: data.comparisonGroups });
    }).catch(() => { if (active) setRosterError(true); });
    return () => { active = false; };
  }, [season, teamKey, rosterAttempt]);

  const requestedTeam = teamKey(choice.team);
  const comparisonTeam = KBO_TEAMS.includes(requestedTeam) ? requestedTeam : DEFAULT_COMPARISON_TEAM;
  const presets = useMemo(() => roster ? buildComparisonPresets(roster.players, season, {
    preview: roster.preview, comparisonGroups: roster.comparisonGroups, comparisonTeam
  }) : [], [roster, season, comparisonTeam]);
  const preset = presets.find(item => item.id === choice.presetId);
  const groups = ["전체", "구단별", "신인", "트레이드", "직접 선택"];
  function category(item) {
    if (usesComparisonTeam(item.id)) return "구단별";
    if (item.category === "trade") return "트레이드";
    return item.id.startsWith("draft-") ? "신인" : "전체";
  }
  const [tab, setTab] = useState(null);
  const active = tab ?? (preset ? category(preset) : "전체");
  const [picker, setPicker] = useState(() => !choice.presetId);
  const [pinned, setPinned] = useState(null);
  const [wide, setWide] = useState(false);
  const focus = hoveredPlayerId ?? pinned;
  useEffect(() => {
    if (!wide) return;
    const escape = e => { if (e.key === "Escape") setWide(false); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [wide]);
  const items = presets.filter(item => category(item) === active);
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
    setPinned(null);
    if (next.presetId) setPicker(false);
    if (!next.presetId && !next.players.length) {
      setWide(false);
      setPicker(true);
    }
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
  const tradeDate = preset?.tradeDate?.startsWith(`${season}-`) ? preset.tradeDate : undefined;
  const timeline = useMemo(() => comparisonTimeline(selected.filter(({ id }) => histories[id]?.points?.length)
    .map(({ id, slot, player, chartName }) => ({ ...player, slot, chartName, context: preset?.entryNotes?.get(id),
      initialRating: histories[id].initialRating, points: histories[id].points })), tradeDate), [selected, histories, preset, tradeDate]);
  const waiting = selected.some(({ id, player }) => player && histories[id] === undefined);
  const hasEmpty = selected.some(({ id, player }) => player && histories[id]?.points?.length === 0);

  return <main className="page-content compare-page">
    <header className="compare-title"><h2>선수 비교</h2><span>{season} 시즌</span></header>
    {rosterError ? <p className="sheet-card compare-note" role="alert">선수 명단을 불러오지 못했습니다. <button type="button" onClick={() => setRosterAttempt(rosterAttempt + 1)}>다시 시도</button></p>
      : !roster ? <p className="sheet-card compare-note" role="status">선수 명단을 불러오는 중입니다.</p>
      : !roster.players.length ? <p className="sheet-card compare-note">이 시즌에 비교할 수 있는 선수가 없습니다.</p>
      : <>
        <nav className="view-tabs" aria-label="비교 방식">
          {groups.filter(label => label === "직접 선택" || presets.some(item => category(item) === label)).map(label =>
            <button key={label} aria-pressed={active === label} onClick={() => {
              setTab(label);
              setPicker(label === "직접 선택");
            }}>{label}</button>)}
        </nav>
        {items.length > 0 && <div className="compare-presets" role="group" aria-label={active}>
          {items.map(item => <button key={item.id} aria-pressed={item.id === choice.presetId}
            onClick={() => choose({ presetId: item.id, players: [], team: active === "구단별" ? comparisonTeam : undefined })}>
            {item.label}</button>)}
        </div>}
        {active === "구단별" && usesComparisonTeam(preset?.id) && <div className="compare-rotation-teams" role="group" aria-label="비교할 구단">
          {KBO_TEAMS.map(team => <button key={team} aria-pressed={team === comparisonTeam}
            onClick={() => choose({ presetId: preset.id, players: [], team })}>{team}</button>)}
        </div>}
        {preset && <p className="compare-preset-note" role="status">{preset.description}
          {preset.missingTeams?.length > 0 && ` · 선정 선수 없는 구단 ${preset.missingTeams.join(", ")}`}
          {preset.sourceUrl && <> · <a href={preset.sourceUrl} target="_blank" rel="noreferrer">지명 명단 출처</a></>}</p>}
        {choice.presetId && !preset && <p className="compare-preset-note" role="status">이 시즌에서 선택할 수 없는 프리셋입니다.</p>}
        <div className={picker ? "compare-layout" : "compare-layout single"}>
        {picker && <PlayerPicker players={roster.players} selected={selected} onToggle={toggle} />}
        <section className={"sheet-card compare-panel" + (wide ? " wide" : "")} aria-labelledby="compare-graph-title">
          <div className="compare-panel-heading"><h3 id="compare-graph-title">폼 추이</h3><div className="compare-selection-count">
            {!wide && <button className="compare-clear" aria-expanded={picker} onClick={() => setPicker(!picker)}>{picker ? "선택 접기" : "선수 추가"}</button>}
            {selected.length > 0 && <button className="compare-clear" aria-pressed={wide} onClick={() => setWide(!wide)}>{wide ? "전체화면 닫기" : "전체화면"}</button>}
            <span>선택 {selection.length}{selection.length <= COMPARISON_LIMIT ? ` / ${COMPARISON_LIMIT}` : ""}명</span>
            {selected.length > 0 && <button type="button" className="compare-clear" onClick={() => choose({ presetId: null, players: [] })}>전체 해제</button>}
          </div></div>
          {preset?.recordsUnavailable ? <div className="compare-placeholder" role="status"><div>
            이 시즌의 선발 명단 데이터를 불러올 수 없습니다. <button type="button" onClick={() => setRosterAttempt(rosterAttempt + 1)}>다시 불러오기</button>
          </div></div>
          : !selected.length ? <p className="compare-placeholder">{preset?.emptyMessage ?? (preset ? "이 시즌에는 프리셋 조건에 맞는 선수가 없습니다." : "비교할 선수를 선택해 주세요.")}</p> : <>
            <ul className="compare-legend" aria-label="비교할 선수">
              {selected.map(({ id, slot, player, chartName }) => {
                const history = player ? histories[id] : undefined;
                const href = playerHref(player);
                return <li key={id} style={{ "--series-color": seriesColor(slot), "--series-line": lineType(slot) }} aria-busy={Boolean(player && history === undefined)}
                  onPointerEnter={e => { if (e.pointerType === "mouse") setHoveredPlayerId(id); }}
                  onPointerLeave={() => setHoveredPlayerId(null)}>
                  <button className="legend-focus" aria-label={chartName + " 강조"} aria-pressed={pinned === id}
                    onClick={() => setPinned(pinned === id ? null : id)}>
                  <span className="compare-legend-line" aria-hidden="true" />
                    {chartName}
                  </button>
                  {href && <a className="compare-legend-name" aria-label={chartName + " 상세"} href={href}>↗</a>}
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
            {timeline.dates.length > 0 ? <FormChart timeline={timeline} tradeDate={tradeDate}
              highlightedPlayerId={timeline.series.some((player) => player.playerId === focus) ? focus : null} />
              : waiting ? <p className="compare-placeholder" role="status">폼 기록을 불러오는 중입니다.</p>
              : hasEmpty ? <p className="compare-placeholder">{roster.preview ? "시즌 경기 전입니다. 지난 시즌에서 이어받은 시작 폼을 표시합니다." : "선택한 선수에게 이 시즌의 경기별 폼 기록이 없습니다."}</p> : null}
          </>}
        </section>
      </div></>}
  </main>;
}
