import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { fetch2026FinalStandings, fetchLeagueMonthlyMovements, fetchOtherStats, fetchPlayerDetail, fetchRatingDiff, fetchRatingDiffDates, fetchTeamArchive2026, fetchTeamRatings, isSeasonAwaitingApi, OPENING_PREVIEW_MODEL } from "./data";
import { selectedRatingModel } from "./ratingModel";
import { selectedSeason, seasonHref, seasonSwitchUrl } from "./season";
import modelEffects from "./content/model-effects.json";
import { buildLineupPools, buildOtherStats, internationalContractType, lineupWeightedRating, moveLineupBatter, rankTeamsByMetric, ratingOrder, SALARY_VALUE_BASE } from "./otherStats";
import { ratingAxisScale, ratingBandAreas, visibleLineRatings } from "./ratingChartAxis";
import { initialRatingLines } from "./initialRating";
import FreeAgentPage from "./FreeAgentPage";
import PlayerComparison from "./PlayerComparison";
import aboutContent from "./content/about.json";
import TeamMonthlyMovements from "./TeamMonthlyMovements";
import { comparisonRoster } from "./playerComparisonData";
import "../styles.css";
import "./layout.css";

const DEFAULT_PLAYER_ID = "player:demo:noname:batter";

function isPagePath(pageName) {
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  return pathname.endsWith(`/${pageName}`)
    || pathname.endsWith(`/${pageName}.html`)
    || pathname.endsWith(`/${pageName}/index.html`);
}

function siteRelativePrefix() {
  return /\/(?:player|team|diff|compare|other|about|fa)\/(?:index\.html)?$/.test(window.location.pathname) ? "../" : "./";
}

function homeHref() {
  return seasonHref(siteRelativePrefix());
}

function pageHref(pageName, query = "") {
  const suffix = query ? (query.startsWith("?") ? query : `?${query}`) : "";
  return seasonHref(`${siteRelativePrefix()}${pageName}/${suffix}`);
}

function playerPageHref(player) {
  if (!player?.playerId) return null;
  return pageHref("player", `player_id=${encodeURIComponent(player.playerId)}`);
}

function teamPageHref(team) {
  return pageHref("team", new URLSearchParams({ team: ratingTeamKey(team) }).toString());
}

function toNumber(value) {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function formatRating(value) {
  const number = toNumber(value);
  return number === null ? "—" : number.toFixed(1);
}

function formatDate(value) {
  return value ? String(value) : "—";
}

function formatShortDate(value) {
  const date = String(value ?? "");
  return date.length >= 10 ? date.slice(5).replace("-", "/") : date;
}

function formatDateWithWeekday(value) {
  const date = String(value ?? "");
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return date;
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay()];
  return `${date} (${weekday})`;
}

function normalizePlateAppearanceResult(value) {
  const result = String(value ?? "").trim();
  if (result === "\ubcfc\ub128" || result === "\ubcfc\ub12c") return "\ubcfc\ub137";
  return result;
}

function sectionDisplayName(league) {
  if (league === "선수단") return league;
  if (["말소", "소속 말소", "released"].includes(league)) return "소속 말소";
  if (league === "잔류군" || league === "residual") return "잔류군";
  return league === "1군" || league === "major" ? "KBO 리그" : "퓨쳐스리그";
}

function useHorizontalDragScroll() {
  const containerRef = useRef(null);
  const dragRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const handlePointerDown = useCallback((event) => {
    dragRef.current = null;
    if (event.pointerType === "touch") return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest("a, button, input, select, textarea, [role='button']")) return;
    const container = event.currentTarget;
    if (container.scrollWidth <= container.clientWidth) return;

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startScrollLeft: container.scrollLeft,
      axis: null
    };
  }, []);

  const handlePointerMove = useCallback((event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.axis) {
      if (Math.hypot(deltaX, deltaY) < 6) return;
      if (Math.abs(deltaY) > Math.abs(deltaX)) {
        dragRef.current = null;
        return;
      }
      drag.axis = "x";
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setIsDragging(true);
    }

    if (drag.axis !== "x") return;
    event.preventDefault();
    event.currentTarget.scrollLeft = drag.startScrollLeft - deltaX;
  }, []);

  const finishPointerDrag = useCallback((event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    setIsDragging(false);
  }, []);

  return {
    containerRef,
    isDragging,
    handlePointerDown,
    handlePointerMove,
    finishPointerDrag
  };
}

function MatrixScroller({ children, className = "" }) {
  const dragScroll = useHorizontalDragScroll();
  const classes = ["matrix-scroller", className, dragScroll.isDragging ? "is-dragging" : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={dragScroll.containerRef}
      onMouseOver={event => {
        const cell = event.target.closest("td");
        const table = event.currentTarget;
        let index = 0;
        for (let td = cell?.previousElementSibling; td; td = td.previousElementSibling) index += td.colSpan;
        const club = cell ? Math.floor(index / 4) : -1;
        if (table.dataset.club === String(club)) return;
        table.dataset.club = String(club);
        table.querySelectorAll(".team-row").forEach(row => {
          row.querySelector(".focus-team")?.classList.remove("focus-team");
          row.cells[club]?.classList.add("focus-team");
        });
      }}
      onMouseLeave={event => { delete event.currentTarget.dataset.club;
        event.currentTarget.querySelectorAll(".focus-team").forEach(el => el.classList.remove("focus-team")); }}
      className={classes}
      onPointerDown={dragScroll.handlePointerDown}
      onPointerMove={dragScroll.handlePointerMove}
      onPointerUp={dragScroll.finishPointerDrag}
      onPointerCancel={dragScroll.finishPointerDrag}
    >
      {children}
    </div>
  );
}

function gameLeagueLabel(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (["1군", "major", "kbo", "kbo 리그"].includes(normalized)) return "1군";
  if (["2군", "minor", "futures", "퓨처스리그", "퓨쳐스리그"].includes(normalized)) return "2군";
  return String(value ?? "").trim() || "—";
}

const TEAM_ORDER_2025 = ["LG", "한화", "삼성", "SSG", "NC", "KT", "롯데", "KIA", "두산", "키움"];

function canonicalTeamLabel(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (["hh", "한화", "한화 이글스"].includes(normalized)) return "한화";
  if (["ss", "삼성", "삼성 라이온즈"].includes(normalized)) return "삼성";
  if (["sk", "ssg", "ssg 랜더스"].includes(normalized)) return "SSG";
  if (["lg 트윈스"].includes(normalized)) return "LG";
  if (normalized === "lg") return "LG";
  if (["nc 다이노스"].includes(normalized)) return "NC";
  if (normalized === "nc") return "NC";
  if (["kt 위즈"].includes(normalized)) return "KT";
  if (normalized === "kt") return "KT";
  if (["ob", "두산", "두산 베어스"].includes(normalized)) return "두산";
  if (["lt", "롯데", "롯데 자이언츠"].includes(normalized)) return "롯데";
  if (["kia", "ht", "기아", "kia 타이거즈"].includes(normalized)) return "KIA";
  if (["wo", "키움", "키움 히어로즈", "고양", "goyang"].includes(normalized)) return "키움";
  if (["sm", "상무", "상무 피닉스"].includes(normalized)) return "상무";
  if (["ul", "울산"].includes(normalized)) return "울산";
  if (["so", "소프트"].includes(normalized)) return "소프트";
  if (["fn", "북부"].includes(normalized)) return "북부";
  if (["fs", "남부"].includes(normalized)) return "남부";
  return String(value ?? "").trim();
}

const TEAM_FULL_NAMES = {
  LG: "LG 트윈스",
  한화: "한화 이글스",
  삼성: "삼성 라이온즈",
  SSG: "SSG 랜더스",
  NC: "NC 다이노스",
  KT: "KT 위즈",
  두산: "두산 베어스",
  롯데: "롯데 자이언츠",
  KIA: "KIA 타이거즈",
  키움: "키움 히어로즈"
};

const TEAM_COLORS = {
  LG: "#a50034", 한화: "#a84616", 삼성: "#174699", SSG: "#a31339",
  NC: "#234b75", KT: "#262933", 두산: "#252952", 롯데: "#113864",
  KIA: "#a51633", 키움: "#6f183e"
};

// Emblem codes from the KBO club directory, including SK for SSG and HT for KIA.
const TEAM_EMBLEM_CODES = {
  LG: "lg", 한화: "hh", 삼성: "ss", SSG: "sk", NC: "nc",
  KT: "kt", 두산: "ob", 롯데: "lt", KIA: "ht", 키움: "wo"
};

function TeamEmblem({ team }) {
  return <img className="team-emblem" src={`${siteRelativePrefix()}team-logos/${TEAM_EMBLEM_CODES[team]}.png`}
    alt="" width="64" height="41" />;
}

function TeamLink({ team, showEmblem = false }) {
  const key = ratingTeamKey(team);
  return Object.hasOwn(TEAM_FULL_NAMES, key)
    ? <a className="team-page-link" href={teamPageHref(key)} aria-label={`${fullTeamName(key)} 팀 페이지`}>
        {showEmblem && <TeamEmblem team={key} />}{team}
      </a>
    : team;
}

function fullTeamName(value) {
  const canonical = canonicalTeamLabel(value);
  return canonical ? (TEAM_FULL_NAMES[canonical] ?? canonical) : "구단 미상";
}

function isPitcherPlayer(player) {
  const role = String(player?.role ?? "").trim().toLowerCase();
  const position = String(player?.profile?.position ?? "").trim().toLowerCase();
  return ["투수", "pitcher", "picher"].includes(role) || ["투수", "pitcher", "picher"].includes(position);
}

function roleLabel(role) {
  const normalized = String(role ?? "").trim().toLowerCase();
  if (["투수", "pitcher", "picher"].includes(normalized)) return "투수";
  if (["타자", "batter", "hitter"].includes(normalized)) return "타자";
  return String(role ?? "").trim() || "—";
}

function positionLabel(profile) {
  if (profile?.isCatcher) return "포수";
  const normalized = String(profile?.position ?? "").trim().toLowerCase();
  if (["포수", "catcher"].includes(normalized)) return "포수";
  if (["내야수", "내야", "infielder", "infield"].includes(normalized)) return "내야수";
  if (["외야수", "외야", "outfielder", "outfilder", "outfield"].includes(normalized)) return "외야수";
  if (["투수", "pitcher", "picher"].includes(normalized)) return "투수";
  return String(profile?.position ?? "").trim() || "—";
}

function rolePositionLabel(player) {
  if (isPitcherPlayer(player)) return "투수";
  const position = positionLabel(player?.profile ?? {});
  return position === "—" || position === "투수" ? "야수" : `야수 · ${position}`;
}

function currentAffiliationLabel(player) {
  const profile = player?.profile ?? {};
  const value = profile.currentAffiliation
    ?? profile.currentRosterGroup
    ?? player?.currentAffiliation
    ?? player?.rosterGroup
    ?? profile.league
    ?? player?.league;
  const normalized = String(value ?? "").trim().toLowerCase();
  if (["1군", "major", "kbo", "kbo 리그"].includes(normalized)) return "1군";
  if (["2군", "minor", "futures", "퓨처스리그", "퓨쳐스리그"].includes(normalized)) return "2군";
  if (["잔류군", "residual", "reserve"].includes(normalized)) return "잔류군";
  if (["말소", "소속 말소", "released", "release"].includes(normalized)) return "소속 말소";
  return String(value ?? "").trim() || "—";
}

function profileHandednessLabel(profile) {
  const raw = String(profile?.batsThrowsRaw ?? "").trim();
  if (raw) return raw;

  const formatHand = (value, suffix) => {
    const text = String(value ?? "").trim();
    if (!text) return null;
    return /[투타]$/.test(text) ? text : `${text}${suffix}`;
  };
  return [formatHand(profile?.throws, "투"), formatHand(profile?.bats, "타")]
    .filter(Boolean)
    .join("") || null;
}

function profileMeasurement(value, unit) {
  const number = toNumber(value);
  if (number === null) return null;
  const formatted = Number.isInteger(number) ? String(number) : number.toFixed(1);
  return `${formatted}${unit}`;
}

function teamOrderIndex(value) {
  const index = TEAM_ORDER_2025.indexOf(canonicalTeamLabel(value));
  return index === -1 ? TEAM_ORDER_2025.length : index;
}

function ratingBand(value) {
  const number = toNumber(value);
  if (number === null) return "band-empty";
  if (number >= 80) return "band-high";
  if (number >= 65) return "band-good";
  if (number >= 50) return "band-mid";
  return "band-low";
}


const MEDICAL_STATUS_LABELS = {
  injury_list: "부상자 명단",
  rehab_list: "치료·재활 명단",
  foreign_player_rehab: "외국인 재활 명단"
};

function medicalStatusText(player) {
  const label = MEDICAL_STATUS_LABELS[player?.medicalStatus];
  if (!label) return null;
  const details = [label, player.medicalEventDate, player.medicalNote].filter(Boolean);
  return details.join(" · ");
}

function isAsianGamesAssignment(player) {
  const reason = String(player?.rosterStatusReason ?? "").trim().toLowerCase().replace(/\s+/g, "");
  return ["아시안게임출전", "asian_games_assignment"].includes(reason);
}

function medicalTooltipPosition(element) {
  const rect = element.getBoundingClientRect();
  const margin = 12;
  const gap = 8;
  const width = Math.min(260, Math.max(190, window.innerWidth - margin * 2));
  const left = Math.min(
    Math.max(rect.left, margin),
    Math.max(margin, window.innerWidth - width - margin)
  );
  const estimatedHeight = 78;
  const below = rect.bottom + gap;
  const top = below + estimatedHeight <= window.innerHeight - margin
    ? below
    : Math.max(margin, rect.top - estimatedHeight - gap);
  return { left, top };
}

function averageBand(value, values) {
  const number = toNumber(value);
  if (number === null) return "average-empty";

  const rankedValues = values
    .map(toNumber)
    .filter((candidate) => candidate !== null)
    .sort((a, b) => b - a);
  const rank = rankedValues.findIndex((candidate) => candidate === number) + 1;
  const total = rankedValues.length;

  if (!rank || !total) return "average-empty";
  if (rank <= 2) return "average-top";
  if (rank >= Math.max(total - 1, 3)) return "average-bottom";
  return rank <= Math.ceil(total / 2) ? "average-upper" : "average-lower";
}

function deltaClass(value) {
  const number = toNumber(value);
  if (number === null || number === 0) return "delta-neutral";
  return number > 0 ? "delta-positive" : "delta-negative";
}

function Delta({ value, precision = 1 }) {
  const number = toNumber(value);
  if (number === null) return <span className="delta-neutral">—</span>;
  const sign = number > 0 ? "+" : "";
  return <span className={deltaClass(number)}>{sign}{number.toFixed(precision)}</span>;
}

function PlayerSearch() {
  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState(null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = query.trim();
  useEffect(() => {
    if (!open || players) return;
    let active = true;
    setFailed(false);
    fetchTeamRatings().then(({ sections }) => {
      if (active) setPlayers(comparisonRoster(sections, ratingTeamKey));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [open, players]);
  const results = players?.filter(p => p.name.includes(name)) ?? [];
  return <div className="player-search" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
  }} onKeyDown={e => {
    if (e.key === "Escape") setOpen(false);
    if (e.key === "Enter" && e.target.tagName === "INPUT" && name && results.length === 1)
      window.location.assign(playerPageHref(results[0]));
  }}>
    <input type="search" aria-label="선수 이름 검색" placeholder="선수 이름 검색" value={query}
      onFocus={() => setOpen(true)} onChange={e => { setQuery(e.target.value); setOpen(true); }} />
    {open && name && <div className="search-list">
      {results.length ? results.map(p => <a key={p.playerId} href={playerPageHref(p)}>
        <b>{p.name}</b><span>{p.detail}</span></a>) :
        <p role="status">{failed ? "검색할 수 없습니다." : players ? "일치하는 선수가 없습니다." : "명단 불러오는 중…"}</p>}
    </div>}
  </div>;
}

function PageHeader() {
  const isDiffPage = isPagePath("diff");
  const isComparePage = isPagePath("compare");
  const isOtherPage = isPagePath("other");
  const isFaPage = isPagePath("fa");
  const isAboutPage = isPagePath("about");
  return (
    <header className="page-header">
      <div className="header-main">
        <a className="brand-link" href={homeHref()} aria-label="오늘의 폼 메인 페이지">
          <img className="brand-mark" src={`${siteRelativePrefix()}favicon.svg`} alt="" />
          <h1>오늘의 폼</h1>
        </a>
        <nav className="top-nav" aria-label="주요 메뉴">
          <a className={isDiffPage ? "is-active" : ""} href={pageHref("diff")}>폼 변동</a>
          <a className={isComparePage ? "is-active" : ""} aria-current={isComparePage ? "page" : undefined} href={pageHref("compare")}>선수 비교</a>
          <a className={isOtherPage ? "is-active" : ""} href={pageHref("other")}>순위·통계</a>
          {selectedSeason() === "2026" && <a className={isFaPage ? "is-active" : ""} aria-current={isFaPage ? "page" : undefined} href={pageHref("fa")}>FA</a>}
          <a className={isAboutPage ? "is-active" : ""} href={pageHref("about")} title="오늘의 폼 소개" aria-label="오늘의 폼 소개">ⓘ</a>
        </nav>
        <PlayerSearch />
        <label className="season-picker">
          <span>시즌</span>
          <select value={selectedSeason()} onChange={(event) => {
            const target = isFaPage && event.target.value !== "2026" ? new URL(homeHref(), window.location.href).href : window.location.href;
            window.location.assign(seasonSwitchUrl(target, event.target.value));
          }}>
            <option value="2026">2026년</option>
            <option value="2027">2027년 (현재)</option>
          </select>
        </label>
      </div>
    </header>
  );
}

function SiteFooter({ status }) {
  return (
    <footer className="site-footer">
      <p>
        {status ? <><span className="site-footer-status">{status}</span> · </> : null}
        오늘의 폼은 개인이 취미로 만들고 있는 비공식·비영리 프로젝트입니다. · 선수·구단·리그 및 관련 자료에 대한 권리는 각 원권리자에게 있습니다. · 표시 정보는 공개 자료를 바탕으로 정리한 참고용 데이터입니다.
      </p>
    </footer>
  );
}

function LoadingState({ children }) {
  return <div className="loading-state" role="status">{children}<div className="loading-grid" aria-hidden="true" /></div>;
}

function LoadError({ children }) {
  return (
    <div className="error-state">
      <strong>데이터를 불러오지 못했습니다.</strong>
      <span>{children}</span>
    </div>
  );
}

function EmptyDataState({ title = "구단 데이터가 없습니다.", children }) {
  return (
    <div className="empty-data-state" role="status">
      <strong>{title}</strong>
      {children ? <span>{children}</span> : null}
    </div>
  );
}

function PlayerLink({ player, showMedicalStatus = true }) {
  const medicalTooltipRef = useRef(null);
  const [medicalTooltipVisible, setMedicalTooltipVisible] = useState(false);
  const [medicalTooltipCoordinates, setMedicalTooltipCoordinates] = useState(null);
  const medicalText = showMedicalStatus ? medicalStatusText(player) : null;
  const asianGamesText = isAsianGamesAssignment(player) ? "아시안 게임 출전" : null;
  const usage = player?.pitcherUsage;
  const pitcherMarks = [
    ...(usage?.isStarter ? [{ label: "선", description: `선발투수 · 최근 1·2군 ${usage.starterWindowPlateAppearances ?? usage.plateAppearances}타석 중 1군 선발 등판에서 ${usage.starterPlateAppearances}타석을 상대했습니다. (50% 이상)` }] : []),
    ...(usage?.isCloser ? [{ label: "마", description: `마무리투수 · 최근 1·2군 ${usage.plateAppearances}타석 중 1군 경기 9회에 ${usage.ninthInningPlateAppearances}타석을 상대했습니다. (50% 이상)` }] : [])
  ];
  const statusTooltipText = [medicalText, asianGamesText, ...pitcherMarks.map((mark) => mark.description)].filter(Boolean).join(" · ");

  const updateMedicalTooltipPosition = useCallback(() => {
    if (!medicalTooltipRef.current) return;
    setMedicalTooltipCoordinates(medicalTooltipPosition(medicalTooltipRef.current));
  }, []);

  useEffect(() => {
    if (!medicalTooltipVisible) return undefined;
    updateMedicalTooltipPosition();
    window.addEventListener("resize", updateMedicalTooltipPosition);
    window.addEventListener("scroll", updateMedicalTooltipPosition, true);
    return () => {
      window.removeEventListener("resize", updateMedicalTooltipPosition);
      window.removeEventListener("scroll", updateMedicalTooltipPosition, true);
    };
  }, [medicalTooltipVisible, updateMedicalTooltipPosition]);

  useEffect(() => {
    if (statusTooltipText) return;
    setMedicalTooltipVisible(false);
    setMedicalTooltipCoordinates(null);
  }, [statusTooltipText]);

  const showMedicalTooltip = () => {
    if (!statusTooltipText) return;
    updateMedicalTooltipPosition();
    setMedicalTooltipVisible(true);
  };

  const hideMedicalTooltip = (event) => {
    if (event?.type === "blur" && event.currentTarget.contains(event.relatedTarget)) return;
    setMedicalTooltipVisible(false);
  };

  if (!player) return <td className="name-cell empty-cell" aria-label="선수 없음" />;
  const grayClass = player.gray ? " is-gray" : "";
  const medicalClass = medicalText ? " is-medical" : "";
  const contractClass = player.contractType === "자유선발" ? " is-foreign-player" : player.contractType === "아시아쿼터" ? " is-asia-quota" : "";
  const href = playerPageHref(player);
  return (
    <td className={`name-cell${grayClass}${medicalClass}${contractClass}`}>
      <span
        ref={statusTooltipText ? medicalTooltipRef : null}
        className="player-name-content"
        onMouseEnter={statusTooltipText ? showMedicalTooltip : undefined}
        onMouseLeave={statusTooltipText ? hideMedicalTooltip : undefined}
        onFocus={statusTooltipText ? showMedicalTooltip : undefined}
        onBlur={statusTooltipText ? hideMedicalTooltip : undefined}
      >
        {href ? (
          <a className="player-link" href={href}>{player.name}</a>
        ) : (
          <span className="player-link player-link--unresolved">{player.name}</span>
        )}
        {medicalText ? <span className="medical-status-mark" aria-label={medicalText}>+</span> : null}
        {asianGamesText ? <span className="asian-games-status-mark" aria-label={asianGamesText}>✵</span> : null}
        {pitcherMarks.map((mark) => <span className="pitcher-role-mark" key={mark.label} tabIndex={0} aria-label={mark.description}>{mark.label}</span>)}
      </span>
      {medicalTooltipVisible && medicalTooltipCoordinates && statusTooltipText ? createPortal(
        <div
          className="medical-hover-card"
          role="tooltip"
          style={{ left: `${medicalTooltipCoordinates.left}px`, top: `${medicalTooltipCoordinates.top}px` }}
        >
          {asianGamesText ? <strong>{asianGamesText}</strong> : null}
          {pitcherMarks.map((mark) => <span key={mark.label}>{mark.description}</span>)}
          {medicalText ? <strong>{MEDICAL_STATUS_LABELS[player.medicalStatus] ?? "부상·재활 명단"}</strong> : null}
          {player.medicalEventDate ? <span>기준일 {formatDate(player.medicalEventDate)}</span> : null}
          {player.medicalNote ? <span>{player.medicalNote}</span> : null}
        </div>,
        document.body
      ) : null}
    </td>
  );
}

function PlayerRating({ player }) {
  if (!player) return <td className="rating-cell empty-cell" aria-label="폼 없음" />;
  const href = playerPageHref(player);
  return (
    <td className={`rating-cell ${ratingBand(player.rating)}`}>
      {href ? <a className="player-link rating-link" href={href}>{formatRating(player.rating)}</a> : formatRating(player.rating)}
    </td>
  );
}

function AverageRow({ teams, activeTeamKeys = null, paletteClass }) {
  if (!teams.length || teams[0].league !== "1군") return null;
  const batterValues = teams.map((team) => team.averages?.batter);
  const pitcherValues = teams.map((team) => team.averages?.pitcher);
  const lastActiveIndex = activeTeamKeys
    ? teams.reduce((lastIndex, team, index) => activeTeamKeys.has(ratingTeamKey(team.team)) ? index : lastIndex, -1)
    : teams.length - 1;
  const visibleTeams = teams.slice(0, lastActiveIndex + 1);
  const trailingEmptySpan = (teams.length - lastActiveIndex - 1) * 4;

  return (
    <tr className={`average-row ${paletteClass}`}>
      {visibleTeams.map((team, index) => {
        if (activeTeamKeys && !activeTeamKeys.has(ratingTeamKey(team.team))) {
          return <td className="empty-group-cell" colSpan="4" aria-hidden="true" key={`${team.team}-average-empty`} />;
        }
        const batterClass = averageBand(team.averages?.batter, batterValues);
        const pitcherClass = averageBand(team.averages?.pitcher, pitcherValues);
        return (
          <Fragment key={`${team.team}-average`}>
            <td className="average-label">9명 평균</td>
            <td className={`average-value ${batterClass}`}>{formatRating(team.averages?.batter)}</td>
            <td className="average-label">9명 평균</td>
            <td className={`average-value ${pitcherClass}`}>{formatRating(team.averages?.pitcher)}</td>
          </Fragment>
        );
      })}
      {trailingEmptySpan > 0 ? <td className="empty-group-cell trailing-empty-group" colSpan={trailingEmptySpan} aria-hidden="true" /> : null}
    </tr>
  );
}

function EstimatedStrengthRow({ teams, activeTeamKeys = null, paletteClass }) {
  if (!teams.length || teams[0].league !== "1군") return null;
  const lastActiveIndex = activeTeamKeys
    ? teams.reduce((lastIndex, team, index) => activeTeamKeys.has(ratingTeamKey(team.team)) ? index : lastIndex, -1)
    : teams.length - 1;
  const visibleTeams = teams.slice(0, lastActiveIndex + 1);
  const trailingEmptySpan = (teams.length - lastActiveIndex - 1) * 4;

  return (
    <tr className={`strength-row ${paletteClass}`}>
      {visibleTeams.map((team) => {
        if (activeTeamKeys && !activeTeamKeys.has(ratingTeamKey(team.team))) {
          return <td className="empty-group-cell" colSpan="4" aria-hidden="true" key={`${team.team}-strength-empty`} />;
        }
        const rank = team.estimatedStrengthRank;
        return (
          <td className="team-strength-cell" colSpan="4" key={`${team.team}-strength`}>
            팀 전력: {rank ? `${rank}등` : "—"} ({formatRating(team.averages?.average18)})
          </td>
        );
      })}
      {trailingEmptySpan > 0 ? <td className="empty-group-cell trailing-empty-group" colSpan={trailingEmptySpan} aria-hidden="true" /> : null}
    </tr>
  );
}

function ratingTeamKey(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (["고양", "고양 히어로즈", "goyang", "goyang heroes"].includes(normalized)) return "키움";
  return canonicalTeamLabel(value);
}

function sortedRatingTeams(teams) {
  return [...(teams ?? [])].sort((a, b) => {
    const orderDifference = teamOrderIndex(ratingTeamKey(a.team)) - teamOrderIndex(ratingTeamKey(b.team));
    return orderDifference || String(a.team ?? "").localeCompare(String(b.team ?? ""), "ko");
  });
}

function ratingSectionThemeClass(league) {
  const label = sectionDisplayName(league);
  if (label === "선수단") return "palette-brand-blue";
  if (label === "\u004b\u0042\u004f \ub9ac\uadf8") return "palette-brand-blue";
  if (label.includes("\ub9d0\uc18c") || label === "\uc794\ub958\uad70") return "palette-brand-gray";
  return "palette-brand-brown";
}

function recordLeagueCellClassName(league) {
  const label = gameLeagueLabel(league);
  return `record-league-cell${label === "1군" ? " is-major" : label === "2군" ? " is-minor" : ""}`;
}

function ratingSectionOrder(section) {
  const order = ["선수단", "KBO 리그", "퓨쳐스리그", "잔류군", "소속 말소"];
  const index = order.indexOf(sectionDisplayName(section?.league));
  return index === -1 ? order.length : index;
}

function archiveRosterSections(sections) {
  const clubs = new Map();
  const released = [];
  for (const section of sections) {
    if (sectionDisplayName(section.league) === "소속 말소") {
      released.push(section);
      continue;
    }
    for (const team of section.teams ?? []) {
      const key = ratingTeamKey(team.team);
      if (!clubs.has(key)) {
        clubs.set(key, { team: key, league: "선수단", batters: new Map(), pitchers: new Map() });
      }
      const club = clubs.get(key);
      for (const role of ["batters", "pitchers"]) {
        for (const player of team[role] ?? []) {
          const id = player.playerId ?? player.name;
          if (!club[role].has(id)) club[role].set(id, player);
        }
      }
    }
  }
  const teams = [...clubs.values()].map((club) => ({
    ...club,
    batters: [...club.batters.values()].sort(ratingOrder),
    pitchers: [...club.pitchers.values()].sort(ratingOrder)
  }));
  return [...(teams.length ? [{ league: "선수단", teams }] : []), ...released];
}

function CombinedTeamRatingTable({ sections, teamOrder, archived = false }) {
  if (archived) sections = archiveRosterSections(sections ?? []);
  const orderedSections = [...(sections ?? [])].sort((a, b) => ratingSectionOrder(a) - ratingSectionOrder(b));
  const teamMap = new Map();

  orderedSections.forEach((section) => {
    sortedRatingTeams(section.teams).forEach((team) => {
      const key = ratingTeamKey(team.team);
      if (key && !teamMap.has(key)) teamMap.set(key, { key, label: team.team });
    });
  });

  const teams = [...teamMap.values()].sort((a, b) => {
    const rank = (key) => teamOrder ? (teamOrder.get(key) ?? Infinity) : teamOrderIndex(key);
    const orderDifference = rank(a.key) - rank(b.key);
    return orderDifference || String(a.label ?? "").localeCompare(String(b.label ?? ""), "ko");
  });
  const columnCount = teams.length * 4;

  if (!teams.length) return null;

  return (
    <>
    <nav className="view-tabs" aria-label="선수단 바로가기">
      {orderedSections.map(({ league }, i) => <button key={league} onClick={() =>
        document.getElementById("roster-" + i)?.scrollIntoView({ block: "start" })}>{sectionDisplayName(league)}</button>)}
    </nav>
    <MatrixScroller className="team-rating-matrix-scroller">
      <table className="rating-matrix" aria-label="구단별 폼">
        <colgroup>
          {teams.map((team) => (
            <Fragment key={`${team.key}-columns`}>
              <col className="name-column" />
              <col className="rating-column" />
              <col className="name-column" />
              <col className="rating-column" />
            </Fragment>
          ))}
        </colgroup>
        <tbody>
          {orderedSections.map((section, sectionIndex) => {
            const sectionTeams = sortedRatingTeams(section.teams);
            const sectionTeamMap = new Map(sectionTeams.map((team) => [ratingTeamKey(team.team), team]));
            const rowTeams = teams.map((team) => sectionTeamMap.get(team.key) ?? {
              team: team.label,
              league: section.league,
              batters: [],
              pitchers: []
            });
            const rowCount = Math.max(1, ...rowTeams.map((team) => Math.max(team.batters?.length || 0, team.pitchers?.length || 0)));
            const sectionLabel = sectionDisplayName(section.league);
            const paletteClass = ratingSectionThemeClass(section.league);
            const lastActiveTeamIndex = teams.reduce((lastIndex, team, index) => sectionTeamMap.has(team.key) ? index : lastIndex, -1);
            const visibleTeams = teams.slice(0, lastActiveTeamIndex + 1);
            const trailingEmptySpan = (teams.length - lastActiveTeamIndex - 1) * 4;

            return (
              <Fragment key={`rating-section-${section.league}`}>
                <tr id={"roster-" + sectionIndex} className={`rating-section-row ${paletteClass}`}>
                  <th colSpan={columnCount} scope="rowgroup">
                    <span className="rating-section-label">{sectionLabel}</span>
                  </th>
                </tr>
                <tr className={`team-row ${paletteClass}`}>
                  {visibleTeams.map((team, teamIndex) => sectionTeamMap.has(team.key)
                    ? <th key={`${section.league}-${team.key}-team`} className={teamIndex === lastActiveTeamIndex ? "active-group-boundary" : ""} colSpan="4" scope="colgroup"><TeamLink team={team.label} /></th>
                    : <th key={`${section.league}-${team.key}-team-empty`} className="empty-group-header" colSpan="4" scope="colgroup" aria-hidden="true" />)}
                  {trailingEmptySpan > 0 ? <th className="empty-group-header trailing-empty-group" colSpan={trailingEmptySpan} scope="colgroup" aria-hidden="true" /> : null}
                </tr>
                <tr className={`role-row ${paletteClass}`}>
                  {visibleTeams.map((team) => sectionTeamMap.has(team.key)
                    ? (
                      <Fragment key={`${section.league}-${team.key}-roles`}>
                        <th colSpan="2">타자</th>
                        <th colSpan="2">투수</th>
                      </Fragment>
                    )
                    : <th key={`${section.league}-${team.key}-roles-empty`} className="empty-group-header" colSpan="4" aria-hidden="true" />)}
                  {trailingEmptySpan > 0 ? <th className="empty-group-header trailing-empty-group" colSpan={trailingEmptySpan} aria-hidden="true" /> : null}
                </tr>
                <tr className={`field-row ${paletteClass}`}>
                  {visibleTeams.map((team) => sectionTeamMap.has(team.key)
                    ? (
                      <Fragment key={`${section.league}-${team.key}-fields`}>
                        <th>이름</th><th>폼</th><th>이름</th><th>폼</th>
                      </Fragment>
                    )
                    : <th key={`${section.league}-${team.key}-fields-empty`} className="empty-group-header" colSpan="4" aria-hidden="true" />)}
                  {trailingEmptySpan > 0 ? <th className="empty-group-header trailing-empty-group" colSpan={trailingEmptySpan} aria-hidden="true" /> : null}
                </tr>
                {Array.from({ length: rowCount }, (_, rowIndex) => (
                  <tr key={`${section.league}-row-${rowIndex}`} className={paletteClass}>
                    {rowTeams.slice(0, lastActiveTeamIndex + 1).map((team, teamIndex) => {
                      const isActiveTeam = sectionTeamMap.has(teams[teamIndex].key);
                      if (!isActiveTeam) {
                        return <td className="empty-group-cell" colSpan="4" aria-hidden="true" key={`${section.league}-${teams[teamIndex].key}-${rowIndex}-empty`} />;
                      }
                      const batter = team.batters?.[rowIndex] ?? null;
                      const pitcher = team.pitchers?.[rowIndex] ?? null;
                      return (
                        <Fragment key={`${section.league}-${team.team}-${rowIndex}`}>
                          <PlayerLink player={batter} showMedicalStatus={!archived} />
                          <PlayerRating player={batter} />
                          <PlayerLink player={pitcher} showMedicalStatus={!archived} />
                          <PlayerRating player={pitcher} />
                        </Fragment>
                      );
                    })}
                    {trailingEmptySpan > 0 ? <td className="empty-group-cell trailing-empty-group" colSpan={trailingEmptySpan} aria-hidden="true" /> : null}
                  </tr>
                ))}
                <AverageRow teams={rowTeams} activeTeamKeys={sectionTeamMap} paletteClass={paletteClass} />
                <EstimatedStrengthRow teams={rowTeams} activeTeamKeys={sectionTeamMap} paletteClass={paletteClass} />
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </MatrixScroller></>
  );
}

function diffDeltaClass(value) {
  const number = toNumber(value);
  if (number === null || number === 0) return "is-neutral";
  return number > 0 ? "is-up" : "is-down";
}

function formatDiffDelta(value, precision = 1) {
  const number = toNumber(value);
  if (number === null || number === 0) return "—";
  return `${number > 0 ? "+" : "-"}${Math.abs(number).toFixed(precision)}`;
}

function floatingDiffTooltipPosition(rect) {
  const margin = 12;
  const gap = 7;
  const width = Math.min(260, Math.max(190, window.innerWidth - margin * 2));
  const left = Math.min(Math.max(rect.left, margin), Math.max(margin, window.innerWidth - width - margin));
  const estimatedHeight = 180;
  const below = rect.bottom + gap;
  const top = below + estimatedHeight <= window.innerHeight - margin
    ? below
    : Math.max(margin, rect.top - estimatedHeight - gap);
  return { left, top };
}

function DiffHoverCard({ player, role, position }) {
  const plateAppearances = (Array.isArray(player.plateAppearances) ? player.plateAppearances : []).map((appearance) => ({
    ...appearance,
    result: normalizePlateAppearanceResult(appearance.result)
  }));
  return createPortal(
    <div
      className="diff-hover-card diff-hover-card--floating"
      role="tooltip"
      style={{ left: `${position.left}px`, top: `${position.top}px` }}
    >
      <strong>{player.summary || (role === "pitcher" ? "당일 투구 기록 요약 없음" : "당일 타격 기록 요약 없음")}</strong>
      {plateAppearances.length ? plateAppearances.map((appearance, index) => (
        <span className="diff-hover-game" key={`${appearance.opponentName ?? "opponent"}-${appearance.result ?? "result"}-${index}`}>
          vs. {appearance.opponentName || "—"}, {appearance.result || "결과 없음"}, <span className={diffDeltaClass(appearance.ratingDelta)}>{formatDiffDelta(appearance.ratingDelta, 2)}</span>
        </span>
      )) : <span className="diff-hover-game">세부 타석 기록이 없습니다.</span>}
    </div>,
    document.body
  );
}

function useDiffHover() {
  const anchorRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [position, setPosition] = useState(null);

  const updatePosition = useCallback(() => {
    if (anchorRef.current) setPosition(floatingDiffTooltipPosition(anchorRef.current.getBoundingClientRect()));
  }, []);

  useEffect(() => {
    if (!visible) return undefined;
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [visible, updatePosition]);

  const show = (event) => {
    anchorRef.current = event.currentTarget;
    setPosition(floatingDiffTooltipPosition(event.currentTarget.getBoundingClientRect()));
    setVisible(true);
  };
  const hide = () => setVisible(false);

  return { visible, position, show, hide };
}

function DiffPlayerCells({ player, role }) {
  if (!player) {
    return (
      <>
        <td className="diff-name-cell empty-cell" aria-label="출전 선수 없음" />
        <td className="diff-rating-cell empty-cell" aria-label="폼 없음" />
      </>
    );
  }

  return <DiffPlayerCellsWithTooltip player={player} role={role} />;
}

function DiffPlayerCellsWithTooltip({ player, role }) {
  const grayClass = player.gray ? " is-gray" : "";
  const href = playerPageHref(player);
  const tooltip = useDiffHover();

  return (
    <>
      <td
        className={`diff-name-cell${grayClass}`}
        onMouseEnter={tooltip.show}
        onMouseLeave={tooltip.hide}
        onFocus={tooltip.show}
        onBlur={tooltip.hide}
      >
        {href ? <a className="player-link" href={href}>{player.name}</a> : <span className="player-link player-link--unresolved">{player.name}</span>}
      </td>
      <td className={`diff-rating-cell ${ratingBand(player.rating)}`}
        onMouseEnter={tooltip.show} onMouseLeave={tooltip.hide} onFocus={tooltip.show} onBlur={tooltip.hide}>
        {href ? <a className="player-link diff-rating-value" href={href}>{formatRating(player.rating)}</a> : <span className="diff-rating-value">{formatRating(player.rating)}</span>}
        <span className={`diff-delta ${diffDeltaClass(player.ratingDelta)}`}>{formatDiffDelta(player.ratingDelta)}</span>
      </td>
      {tooltip.visible && tooltip.position ? <DiffHoverCard player={player} role={role} position={tooltip.position} /> : null}
    </>
  );
}

function CombinedDiffRatingTable({ sections }) {
  const orderedSections = [...(sections ?? [])].sort((a, b) => ratingSectionOrder(a) - ratingSectionOrder(b));
  const teamMap = new Map();

  orderedSections.forEach((section) => {
    sortedRatingTeams(section.teams).forEach((team) => {
      const key = ratingTeamKey(team.team);
      if (key && !teamMap.has(key)) teamMap.set(key, { key, label: team.team });
    });
  });

  const teams = [...teamMap.values()].sort((a, b) => {
    const orderDifference = teamOrderIndex(a.key) - teamOrderIndex(b.key);
    return orderDifference || String(a.label ?? "").localeCompare(String(b.label ?? ""), "ko");
  });
  const columnCount = teams.length * 4;

  if (!teams.length) return null;

  return (
    <MatrixScroller className="team-rating-matrix-scroller">
        <table className="rating-matrix diff-matrix" aria-label="경기일별 KPI 변동">
          <colgroup>
            {teams.map((team) => (
              <Fragment key={`${team.key}-diff-columns`}>
                <col className="name-column diff-name-column" />
                <col className="rating-column" />
                <col className="name-column diff-name-column" />
                <col className="rating-column" />
              </Fragment>
            ))}
          </colgroup>
          <tbody>
            {orderedSections.map((section) => {
              const sectionTeams = sortedRatingTeams(section.teams);
              const sectionTeamMap = new Map(sectionTeams.map((team) => [ratingTeamKey(team.team), team]));
              const rowTeams = teams.map((team) => sectionTeamMap.get(team.key) ?? { batters: [], pitchers: [] });
              const rowCount = Math.max(1, ...rowTeams.map((team) => Math.max(team.batters?.length || 0, team.pitchers?.length || 0)));
              const paletteClass = ratingSectionThemeClass(section.league);
              const lastActiveTeamIndex = teams.reduce((lastIndex, team, index) => sectionTeamMap.has(team.key) ? index : lastIndex, -1);
              const visibleTeams = teams.slice(0, lastActiveTeamIndex + 1);
              const trailingEmptySpan = (teams.length - lastActiveTeamIndex - 1) * 4;

              return (
                <Fragment key={`diff-section-${section.league}`}>
                  <tr className={`rating-section-row ${paletteClass}`}>
                    <th colSpan={columnCount} scope="rowgroup">
                      <span className="rating-section-label">{sectionDisplayName(section.league)}</span>
                    </th>
                  </tr>
                  <tr className={`team-row ${paletteClass}`}>
                    {visibleTeams.map((team, teamIndex) => sectionTeamMap.has(team.key)
                      ? <th key={`${section.league}-${team.key}-team`} className={teamIndex === lastActiveTeamIndex ? "active-group-boundary" : ""} colSpan="4" scope="colgroup">{team.label}</th>
                      : <th key={`${section.league}-${team.key}-team-empty`} className="empty-group-header" colSpan="4" scope="colgroup" aria-hidden="true" />)}
                    {trailingEmptySpan > 0 ? <th className="empty-group-header trailing-empty-group" colSpan={trailingEmptySpan} scope="colgroup" aria-hidden="true" /> : null}
                  </tr>
                  <tr className={`role-row ${paletteClass}`}>
                    {visibleTeams.map((team) => sectionTeamMap.has(team.key)
                      ? <Fragment key={`${section.league}-${team.key}-roles`}><th colSpan="2">타자</th><th colSpan="2">투수</th></Fragment>
                      : <th key={`${section.league}-${team.key}-roles-empty`} className="empty-group-header" colSpan="4" aria-hidden="true" />)}
                    {trailingEmptySpan > 0 ? <th className="empty-group-header trailing-empty-group" colSpan={trailingEmptySpan} aria-hidden="true" /> : null}
                  </tr>
                  <tr className={`field-row ${paletteClass}`}>
                    {visibleTeams.map((team) => sectionTeamMap.has(team.key)
                      ? <Fragment key={`${section.league}-${team.key}-fields`}><th>이름</th><th>폼</th><th>이름</th><th>폼</th></Fragment>
                      : <th key={`${section.league}-${team.key}-fields-empty`} className="empty-group-header" colSpan="4" aria-hidden="true" />)}
                    {trailingEmptySpan > 0 ? <th className="empty-group-header trailing-empty-group" colSpan={trailingEmptySpan} aria-hidden="true" /> : null}
                  </tr>
                  {Array.from({ length: rowCount }, (_, rowIndex) => (
                    <tr key={`${section.league}-diff-row-${rowIndex}`} className={paletteClass}>
                      {rowTeams.slice(0, lastActiveTeamIndex + 1).map((team, teamIndex) => sectionTeamMap.has(teams[teamIndex].key)
                        ? <Fragment key={`${section.league}-${teams[teamIndex].key}-${rowIndex}`}><DiffPlayerCells player={team.batters?.[rowIndex] ?? null} role="batter" /><DiffPlayerCells player={team.pitchers?.[rowIndex] ?? null} role="pitcher" /></Fragment>
                        : <td key={`${section.league}-${teams[teamIndex].key}-${rowIndex}-empty`} className="empty-group-cell" colSpan="4" aria-hidden="true" />)}
                      {trailingEmptySpan > 0 ? <td className="empty-group-cell trailing-empty-group" colSpan={trailingEmptySpan} aria-hidden="true" /> : null}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
    </MatrixScroller>
  );
}

function DiffMovementRankings({ players, monthly = false, expanded = false }) {
  const rankings = useMemo(() => {
    const tieBreak = (a, b) => String(a.name ?? "").localeCompare(String(b.name ?? ""), "ko")
      || String(a.playerId ?? "").localeCompare(String(b.playerId ?? ""));
    return [
      players.filter((player) => player.delta > 0).sort((a, b) => b.delta - a.delta || tieBreak(a, b)),
      players.filter((player) => player.delta < 0).sort((a, b) => a.delta - b.delta || tieBreak(a, b))
    ];
  }, [players]);

  return <div className="diff-movement-grid">
    {rankings.map((players, direction) => {
      const title = monthly
        ? `${direction === 0 ? "상승" : "하락"} 순위${expanded ? "" : " 상위 10명"}`
        : `폼 변동 ${direction === 0 ? "상승" : "하강"} 순위 Top 10`;
      const titleId = `diff-movement-${monthly ? "monthly-" : ""}${direction}`;
      return <section className="sheet-card diff-movement-card" key={direction} aria-labelledby={titleId}>
        <h2 id={titleId}>{title}</h2>
        <div className="other-table-scroll">
          <table className="other-table diff-movement-table" aria-label={title}>
            <thead><tr><th scope="col">순위</th><th scope="col">선수</th><th scope="col">구단</th><th scope="col">리그</th><th scope="col">역할</th><th scope="col">폼</th><th scope="col">변동</th></tr></thead>
            <tbody>{players.length ? (expanded ? players : players.slice(0, 10)).map((player, index) =>
              <tr key={`${player.playerId ?? player.name}-${player.role}-${player.league}-${player.team}`}>
                <td>{index + 1}</td><td><OtherPlayerLink player={player} /></td><td>{player.team}</td>
                <td>{sectionDisplayName(player.league)}</td><td>{player.role === "batter" ? "타자" : "투수"}</td>
                <td className={ratingBand(player.rating)}>{formatRating(player.rating)}</td>
                <td>{monthly
                  ? <span className={`diff-delta ${diffDeltaClass(player.delta)}`}>{Math.abs(player.delta) < 0.05
                    ? `${player.delta > 0 ? "+" : ""}${player.delta.toPrecision(1)}`
                    : formatDiffDelta(player.delta)}</span>
                  : <DailyDeltaWithTooltip value={player.delta} diff={player} role={player.role} />}</td>
              </tr>) : <tr><td colSpan="7" className="diff-movement-empty">{direction === 0 ? "상승" : "하락"}한 선수가 없습니다.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>;
    })}
  </div>;
}

function MonthlyDiffRankings() {
  const [period, setPeriod] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    let active = true;
    setError(false);
    fetchLeagueMonthlyMovements().then((result) => {
      if (active) setPeriod(result);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [attempt]);
  if (period && !period.endDate) return null;
  const players = period?.players;
  const canExpand = players && [1, -1].some((sign) => players.filter(({ delta }) => delta * sign > 0).length > 10);
  return <section className="monthly-diff-section" aria-labelledby="monthly-diff-title">
    <div className="sheet-card team-panel-header">
      <div><h3 id="monthly-diff-title">최근 30일 전체 선수 폼 변동</h3>
        <p>시즌의 마지막 기록일까지 1·2군 폼 변동을 합산합니다. 구단과 리그는 기간 내 마지막 기록 기준입니다.</p></div>
      {period && <p className="monthly-range"><time dateTime={period.startDate}>{period.startDate}</time> – <time dateTime={period.endDate}>{period.endDate}</time></p>}
    </div>
    {error ? <p className="sheet-card team-panel-note" role="alert">최근 30일 폼 변동을 불러오지 못했습니다. <button type="button" onClick={() => setAttempt(attempt + 1)}>다시 시도</button></p>
      : players ? <DiffMovementRankings players={players} monthly expanded={expanded} />
      : <p className="sheet-card team-panel-note" role="status">최근 30일 폼 변동을 불러오는 중입니다.</p>}
    {canExpand && <button type="button" className="team-more-games" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? "상위 10명만 보기" : "순위 전체 보기"}
    </button>}
  </section>;
}

function DiffPage() {
  const [view, setView] = useState("당일 변동");
  useEffect(() => {
    const media = matchMedia("(max-width: 700px)");
    const update = () => { if (media.matches) setView(v => v === "전체표" ? "당일 변동" : v); };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [dates, setDates] = useState([]);
  const [datesLoaded, setDatesLoaded] = useState(false);
  const [selectedDate, setSelectedDate] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const dayRequests = useRef(new Map());
  const loadDay = useCallback((date) => {
    if (!dayRequests.current.has(date)) {
      const request = fetchRatingDiff(date).catch((error) => {
        dayRequests.current.delete(date);
        throw error;
      });
      dayRequests.current.set(date, request);
    }
    return dayRequests.current.get(date);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchRatingDiffDates()
      .then((result) => {
        if (cancelled) return;
        const nextDates = (Array.isArray(result?.dates) ? result.dates : [])
          .filter((option) => Number(option.gameCount) > 0);
        setDates(nextDates);
        setDatesLoaded(true);
        const latest = nextDates.some((option) => option.date === result?.latest)
          ? result.latest
          : nextDates.map(({ date }) => date).sort().at(-1) ?? "";
        const requestedDate = new URLSearchParams(window.location.search).get("date");
        setSelectedDate(nextDates.some((option) => option.date === requestedDate) ? requestedDate : latest);
      })
      .catch((nextError) => { if (!cancelled) setError(nextError); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!selectedDate) return undefined;
    let cancelled = false;
    setData(null);
    loadDay(selectedDate)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((nextError) => { if (!cancelled) setError(nextError); });
    return () => { cancelled = true; };
  }, [selectedDate, loadDay]);

  const sections = data?.sections ?? [];
  const ordered = dates.map(d => d.date).sort();
  const index = ordered.indexOf(selectedDate);
  function changeDate(date) {
    const url = new URL(window.location.href);
    url.searchParams.set("date", date);
    window.history.replaceState(null, "", url);
    setSelectedDate(date);
  }
  const hasDailyTable = !error && sections.length > 0;
  const dailyPlayers = useMemo(() => (data?.sections ?? []).flatMap((section) => (section.teams ?? []).flatMap((team) =>
    [["batter", team.batters], ["pitcher", team.pitchers]].flatMap(([role, players]) => (players ?? []).map((player) => ({
      ...player, role, team: team.team, league: section.league, delta: toNumber(player.ratingDelta)
    }))))), [data]);
  const meta = data?.meta;
  return (
    <div className="page-shell">
      <PageHeader />
      <main className="page-content">
        <section className="sheet-card" aria-labelledby="diff-title">
          <div className="diff-toolbar">
            <h2 id="diff-title">오늘의 폼 변동</h2>
            <nav className="view-tabs diff-tabs">{["당일 변동", "최근 30일", "전체표"].map(label =>
              <button key={label} aria-pressed={view === label} onClick={() => setView(label)}>{label}</button>)}</nav>
            {view !== "최근 30일" && <div className="day-picker">
              <button aria-label="이전 경기일" disabled={index <= 0} onClick={() => changeDate(ordered[index - 1])}>‹</button>
              <label className="diff-date-control">
              <span>경기일</span>
              <select value={selectedDate} onChange={event => changeDate(event.target.value)} disabled={!dates.length}>
                {!dates.length ? <option value="">{datesLoaded ? "경기일 없음" : "날짜를 불러오는 중"}</option> : dates.map((option) => (
                  <option key={option.date} value={option.date}>
                    {formatDateWithWeekday(option.date)} · {option.gameCount}경기
                  </option>
                ))}
              </select>
              </label>
              <button aria-label="다음 경기일" disabled={index < 0 || index === ordered.length - 1} onClick={() => changeDate(ordered[index + 1])}>›</button>
            </div>}
          </div>
          {view !== "최근 30일" && (!hasDailyTable || view === "전체표") && <>
          <div className={hasDailyTable ? "rating-sections diff-full-table" : "rating-sections"} aria-busy={!data && !error && (!datesLoaded || dates.length > 0)}>
            {error ? <LoadError>변동표 API와 데이터베이스 연결을 확인해 주세요.</LoadError>
              : datesLoaded && !dates.length ? <EmptyDataState title="이 시즌의 경기 기록이 없습니다." />
              : data ? sections.length ? <CombinedDiffRatingTable sections={sections} /> : <EmptyDataState title="해당 날짜 출전 기록이 없습니다." />
              : <LoadingState>경기일별 KPI 변동을 불러오는 중입니다.</LoadingState>}
          </div>
          {hasDailyTable ? (
            <div className="legend team-rating-legend diff-legend" aria-label="변동표 안내">
              <span className="legend-item"><i className="legend-swatch band-high" />80 이상</span>
              <span className="legend-item"><i className="legend-swatch band-good" />65–79.9</span>
              <span className="legend-item"><i className="legend-swatch band-mid" />50–64.9</span>
              <span className="legend-item"><i className="legend-swatch band-low" />50 미만</span>
              <span className="legend-item"><span className="legend-name-sample">회색</span><span>출전수 적음</span></span>
              <span className="diff-legend-delta is-up">+ 상승</span>
              <span className="diff-legend-delta is-down">- 하락</span>
            </div>
          ) : null}
          </>}
        </section>
        {view === "당일 변동" && hasDailyTable ? <DiffMovementRankings players={dailyPlayers} /> : null}
        {view === "최근 30일" && <MonthlyDiffRankings />}
      </main>
      <SiteFooter status={meta?.date ? `${meta.date} 기준` : datesLoaded && !dates.length ? undefined : "기준일 확인 중"} />
    </div>
  );
}

const MOBILE_HOME_QUERY = "(max-width: 740px)";

function HomeTeamPicker({ teams }) {
  return <section className="home-team-picker" aria-labelledby="home-team-picker-title">
    <h2 id="home-team-picker-title">구단 선택</h2>
    <ul>{teams.map((team) => (
      <li key={team}>
        <a href={teamPageHref(team)}>
          <TeamEmblem team={team} />
          <span>{fullTeamName(team)}</span>
        </a>
      </li>
    ))}</ul>
  </section>;
}

function MobileLeaders({ data, error }) {
  const [daily, setDaily] = useState(null);
  useEffect(() => {
    let active = true;
    fetchRatingDiff().then(result => { if (active) setDaily(result); })
      .catch(() => { if (active) setDaily({ error: true }); });
    return () => { active = false; };
  }, []);
  const roster = comparisonRoster(data?.sections, ratingTeamKey).filter(p => !p.released && Number.isFinite(p.rating));
  const movers = comparisonRoster(daily?.sections, ratingTeamKey);
  function list(title, rows, delta = false) {
    return <section className="sheet-card"><h3>{title} TOP 5</h3>
      {rows.slice(0, 5).map((p, i) => <a key={p.playerId} href={playerPageHref(p)}>
        <small>{i + 1}</small><TeamEmblem team={p.team} /><span>{p.name}</span>
        {delta ? <b className={p.ratingDelta > 0 ? "gain" : "loss"}>{signed(p.ratingDelta)}</b>
          : <b className={ratingBand(p.rating)}>{formatRating(p.rating)}</b>}
      </a>)}
      {!rows.length && <p>기록 없음</p>}
    </section>;
  }
  return <>
    {daily?.error ? <p>변동 기록을 불러오지 못했습니다.</p> : daily?.meta?.date && <>
      <a className="leader-heading" href={pageHref("diff")}>최근 경기일 · {daily.meta.date} 〉</a>
      <div className="leader-grid">
        {list("상승", movers.filter(p => p.ratingDelta > 0).sort((a,b) => b.ratingDelta - a.ratingDelta), true)}
        {list("하락", movers.filter(p => p.ratingDelta < 0).sort((a,b) => a.ratingDelta - b.ratingDelta), true)}
      </div></>}
    {error ? <p>폼 순위를 불러오지 못했습니다.</p> : !data ? <LoadingState>순위 불러오는 중…</LoadingState>
      : roster.length > 0 && <>
        <a className="leader-heading" href={pageHref("other") + "#ranking-title"}>선수 폼 순위 〉</a>
        <div className="leader-grid">{["타자","투수"].map(role =>
          <Fragment key={role}>{list(role, roster.filter(p => p.role === role))}</Fragment>)}</div>
      </>}
  </>;
}

function HomePage() {
  const is2027 = selectedSeason() === "2027";
  const hasSeasonApi = !isSeasonAwaitingApi();
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE_HOME_QUERY).matches);
  const [standings, setStandings] = useState(null);
  const [standingsError, setStandingsError] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const viewport = window.matchMedia(MOBILE_HOME_QUERY);
    const update = () => setIsMobile(viewport.matches);
    viewport.addEventListener("change", update);
    update();
    return () => viewport.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!is2027) return;
    let cancelled = false;
    fetch2026FinalStandings()
      .then((rows) => { if (!cancelled) setStandings(rows); })
      .catch(() => { if (!cancelled) setStandingsError(true); });
    return () => { cancelled = true; };
  }, [is2027]);

  useEffect(() => {
    if (!hasSeasonApi) return;
    let cancelled = false;
    setError(null);
    fetchTeamRatings()
      .then((nextData) => { if (!cancelled) setData(nextData); })
      .catch((nextError) => { if (!cancelled) setError(nextError); });
    return () => { cancelled = true; };
  }, [hasSeasonApi]);

  const teamOrder = standings && new Map(standings.map(({ team, rank }) => [ratingTeamKey(team), rank]));
  const mobileTeams = standings ? standings.map(({ team }) => ratingTeamKey(team)) : TEAM_ORDER_2025;
  if (isMobile) return (
    <div className="page-shell">
      <PageHeader />
      <main className="page-content"><HomeTeamPicker teams={mobileTeams} />{hasSeasonApi && <MobileLeaders data={data} error={error} />}</main>
      <SiteFooter status={!hasSeasonApi ? "2027 시즌 준비 중" : undefined} />
    </div>
  );

  const sections = data?.sections ?? [];
  const showEmptySeasonTable = is2027 && standings && !sections.length && (!hasSeasonApi || data || error);
  const visibleSections = showEmptySeasonTable
    ? ["1군", "2군", "잔류군", "소속 말소"].map((league) => ({
        league, teams: standings.map(({ team }) => ({ team, batters: [], pitchers: [] }))
      }))
    : sections;
  const isUnavailable = Boolean(error) || Boolean(data && !sections.length);
  return (
    <div className="page-shell">
      <PageHeader />
      <main className="page-content">
        <section className="sheet-card" aria-label="구단별 폼">
          {visibleSections.length > 0 && !standingsError && (!is2027 || standings) ? (
            <div className="legend team-rating-legend" aria-label="폼 색상 기준">
              <span className="legend-item"><i className="legend-swatch band-high" />80 이상</span>
              <span className="legend-item"><i className="legend-swatch band-good" />65–79.9</span>
              <span className="legend-item"><i className="legend-swatch band-mid" />50–64.9</span>
              <span className="legend-item"><i className="legend-swatch band-low" />50 미만</span>
              {is2027 ? <span className="legend-item"><i className="legend-status-mark">+</i>부상·재활 명단</span> : null}
              <span className="legend-item"><span className="asian-games-legend-mark" aria-hidden="true">✵</span><span>아시안 게임 출전</span></span>
              <span className="legend-item"><span className="legend-name-sample is-foreign-player">빨강</span><span>외국인 선수 · 자유선발</span></span>
              <span className="legend-item"><span className="legend-name-sample is-asia-quota">파랑</span><span>아시아쿼터 선수</span></span>
              <span className="legend-item"><span className="legend-name-sample">회색</span><span>출전수 적음</span></span>
            </div>
          ) : null}
          <div className="rating-sections">
            {standingsError ? <LoadError>2026년 최종 순위를 불러오지 못했습니다.</LoadError>
              : is2027 && !standings ? <LoadingState>2026년 최종 순위를 불러오는 중입니다.</LoadingState>
              : showEmptySeasonTable ? <CombinedTeamRatingTable sections={visibleSections} teamOrder={teamOrder} />
              : isUnavailable ? <EmptyDataState>백엔드 API가 연결되면 이 영역에 구단별 표가 표시됩니다.</EmptyDataState>
              : data ? <CombinedTeamRatingTable sections={sections} teamOrder={teamOrder} archived={!is2027} />
              : <LoadingState>전체 선수 데이터를 불러오는 중입니다.</LoadingState>}
          </div>
        </section>
      </main>
      <SiteFooter status={data?.meta?.modelVersion === OPENING_PREVIEW_MODEL ? "2026 시즌 종료 상태를 이어받은 임시 데이터"
        : data?.meta?.asOf ? `${data.meta.asOf} 기준` : is2027 && (!hasSeasonApi || isUnavailable) ? "2027 시즌 준비 중" : isUnavailable ? "API 연결 필요" : "기준일 확인 중"} />
    </div>
  );
}

function TeamRosterTable({ players, title, archived }) {
  if (!players.length) return <p className="team-panel-note">{title} 기록이 없습니다.</p>;
  return <table className="team-roster-table">
    <caption>{title} <span>{players.length}명</span></caption>
    <thead><tr><th scope="col">선수</th><th scope="col">폼</th></tr></thead>
    <tbody>{[...players].sort(ratingOrder).map((player) => (
      <tr key={player.playerId ?? player.name}>
        <PlayerLink player={player} showMedicalStatus={!archived} />
        <PlayerRating player={player} />
      </tr>
    ))}</tbody>
  </table>;
}

function TeamGameMover({ player, label }) {
  if (!player) return null;
  const href = playerPageHref(player);
  return <span className="team-game-mover">
    <span>{label}</span>
    {href ? <a href={href}>{player.name}</a> : player.name}
    <Delta value={player.delta} />
  </span>;
}

function TeamGames({ games, team }) {
  const [limit, setLimit] = useState(6);
  return <section className="sheet-card team-games" aria-labelledby="team-games-title">
    <div className="team-panel-header">
      <div><h3 id="team-games-title">경기별 폼 변동</h3><p>1군 경기에서 폼이 가장 많이 오른 선수와 떨어진 선수</p></div>
    </div>
    {!games.length ? <p className="team-panel-note">표시할 경기 기록이 없습니다.</p> :
      <ul className="team-game-list">{games.slice(0, limit).map((game) => {
        const isHome = game.home === team;
        const opponent = isHome ? game.away : game.home;
        const runs = isHome ? game.homeRuns : game.awayRuns;
        const allowed = isHome ? game.awayRuns : game.homeRuns;
        const result = runs == null || allowed == null ? null : runs === allowed ? "무" : runs > allowed ? "승" : "패";
        const leaders = game.movements[isHome ? game.homeCode : game.awayCode];
        return <li key={game.id}>
          <div className="team-game-topline">
            <time dateTime={game.date}>{formatDateWithWeekday(game.date)}</time>
            {game.postseason && <span>{game.stage}</span>}
            <a className="team-page-link" href={pageHref("diff", new URLSearchParams({ date: game.date }).toString())}>당일 기록</a>
          </div>
          <div className="team-game-match">
            {result && <span className={`team-game-result ${result === "승" ? "is-win" : result === "패" ? "is-loss" : ""}`}>{result}</span>}
            <strong>{opponent}전</strong>
            <span className="team-game-location">{isHome ? "홈" : "원정"}</span>
            {result ? <strong className="team-game-score" aria-label={`${team} ${runs}점, ${opponent} ${allowed}점`}>{runs} : {allowed}</strong> : <span className="team-game-location team-game-score">점수 미수록</span>}
          </div>
          <div className="team-game-movers">
            <TeamGameMover player={leaders?.up} label="상승" />
            <TeamGameMover player={leaders?.down} label="하락" />
          </div>
        </li>;
      })}</ul>}
    {limit < games.length && <button className="team-more-games" type="button" onClick={() => setLimit(limit + 12)}>
      더 보기 <span>{limit}/{games.length}</span>
    </button>}
  </section>;
}

function TeamPage() {
  const season = selectedSeason();
  const archived = season === "2026";
  const requestedTeam = ratingTeamKey(new URLSearchParams(window.location.search).get("team"));
  const team = Object.hasOwn(TEAM_FULL_NAMES, requestedTeam) ? requestedTeam : "삼성";
  const [ratings, setRatings] = useState(null);
  const [archive, setArchive] = useState(null);
  const [previousStandings, setPreviousStandings] = useState(null);
  const [rosterError, setRosterError] = useState(false);
  const [archiveError, setArchiveError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    document.title = `${fullTeamName(team)} | 오늘의 폼`;
    fetchTeamRatings()
      .then((data) => { if (!cancelled) setRatings(data); })
      .catch(() => { if (!cancelled) setRosterError(true); });
    if (archived) fetchTeamArchive2026()
      .then((data) => { if (!cancelled) setArchive(data); })
      .catch(() => { if (!cancelled) setArchiveError(true); });
    else fetch2026FinalStandings()
      .then((rows) => { if (!cancelled) setPreviousStandings(rows); })
      .catch(() => { /* Keep the club selector usable if standings cannot load. */ });
    return () => { cancelled = true; };
  }, [archived, team]);

  const standings = archive?.standings;
  const clubOrder = (standings?.teams ?? previousStandings)?.map(({ team }) => ratingTeamKey(team)) ?? TEAM_ORDER_2025;
  const rank = standings?.teams?.find((row) => ratingTeamKey(row.team) === team)?.rank;
  const teamStats = useMemo(() => buildOtherStats(ratings, standings, null, { archived }).teams,
    [ratings, standings, archived]);
  const strength = teamStats.find((row) => row.team === team);
  const sections = ratings?.sections ?? [];
  const roster = (archived ? archiveRosterSections(sections) : [...sections]).sort((a, b) => ratingSectionOrder(a) - ratingSectionOrder(b))
    .map((section) => ({
      label: sectionDisplayName(section.league),
      club: section.teams?.find((entry) => ratingTeamKey(entry.team) === team)
    }))
    .filter(({ club }) => club && (club.batters?.length || club.pitchers?.length));
  const games = (archive?.games ?? []).map((game) => ({
    ...game, homeCode: game.home, awayCode: game.away,
    home: ratingTeamKey(game.home), away: ratingTeamKey(game.away),
    postseason: /^(?:WC|준PO|PO|KS)\d/.test(game.stage)
  })).filter((game) => game.home === team || game.away === team);
  const metrics = [
    [archived ? "시즌 최종 순위" : "시즌 순위", rank == null ? "—" : `${rank}위`],
    ...[
      ["팀 전력", "teamStrength"],
      ["타자 전력", "batterStrength"],
      ["투수 전력", "pitcherStrength"]
    ].map(([label, key]) => [label, formatRating(strength?.[key]), rankTeamsByMetric(teamStats, key).get(team)])
  ];

  return <div className="page-shell">
    <PageHeader />
    <main className="page-content team-page-content" style={{ "--club-color": TEAM_COLORS[team] }}>
      <div className="team-page-toolbar">
        <a className="team-page-link" href={homeHref()}>← 오늘의 폼</a>
        <label>구단
          <select value={team} onChange={(event) => window.location.assign(teamPageHref(event.target.value))}>
            {clubOrder.map((key) => <option key={key} value={key}>{fullTeamName(key)}</option>)}
          </select>
        </label>
      </div>
      <section className="sheet-card team-overview" aria-labelledby="team-title">
        <div className="team-overview-heading">
          <TeamEmblem team={team} />
          <div><p>{season} 시즌</p><h2 id="team-title">{fullTeamName(team)}</h2></div>
        </div>
        <dl className="team-metrics">{metrics.map(([label, value, strengthRank]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}{strengthRank != null && <span className="team-strength-rank"> ({strengthRank}위)</span>}</dd>
          </div>
        ))}</dl>
        {archived && <p className="team-overview-note">시즌 종료 시점 소속 선수 중 타자·투수 각 상위 9명의 폼으로 전력을 집계합니다.</p>}
        {ratings?.meta?.modelVersion === OPENING_PREVIEW_MODEL && <p className="team-overview-note">2026 시즌 종료 시점의 소속과 폼을 이어받은 임시 데이터입니다.</p>}
      </section>
      <TeamMonthlyMovements key={`${season}-${team}`} team={team} season={season} playerHref={playerPageHref} ratingBand={ratingBand} />
      <div className="team-page-grid">
        <section className="sheet-card team-roster" aria-labelledby="team-roster-title">
          <div className="team-panel-header"><h3 id="team-roster-title">{archived ? "시즌 종료 선수단" : "선수단"}</h3></div>
          {rosterError ? <LoadError>선수단을 불러오지 못했습니다.</LoadError> :
            !ratings ? <LoadingState>선수단을 불러오는 중입니다.</LoadingState> :
            !roster.length ? <p className="team-panel-note">{archived ? "표시할 선수단 기록이 없습니다." : "시즌 선수단 데이터가 준비 중입니다."}</p> :
            roster.map(({ label, club }) => <details className="team-roster-group" key={label} open={label !== "소속 말소"}>
              <summary>{label}<span>{(club.batters?.length ?? 0) + (club.pitchers?.length ?? 0)}명</span></summary>
              <div className="team-roster-grid">
                <TeamRosterTable players={club.batters ?? []} title="타자" archived={archived} />
                <TeamRosterTable players={club.pitchers ?? []} title="투수" archived={archived} />
              </div>
            </details>)}
        </section>
        {archiveError ? <section className="sheet-card"><LoadError>경기 기록을 불러오지 못했습니다.</LoadError></section> :
          archived && !archive ? <section className="sheet-card"><LoadingState>경기 기록을 불러오는 중입니다.</LoadingState></section> :
          <TeamGames games={games} team={team} />}
      </div>
    </main>
    <SiteFooter status={ratings?.meta?.asOf ? `${ratings.meta.asOf} 기준` : undefined} />
  </div>;
}

function AboutEffects({ effects }) {
  if (!effects || typeof effects !== "object") return null;
  const parks = (Array.isArray(effects.parks) ? effects.parks : []).slice().sort((a, b) => a.points - b.points);
  const fatigue = effects.fatigue ?? {};
  const fatigueInnings = Array.from({ length: fatigue.innings ?? 0 }, (_, index) => ({
    inning: index + 1,
    points: fatigue.coefficient * Math.pow(index * fatigue.battersPerInning, fatigue.exponent)
  }));

  return (
    <div className="about-effects">
      <div className="about-effect-highlights">
        <div className="about-effect-highlight">
          <h4>좌우 상성</h4>
          <strong>{effects.hand?.value}</strong>
          <p>{effects.hand?.detail}</p>
        </div>
        <div className="about-effect-highlight">
          <h4>투수 피로</h4>
          <p>{fatigue.detail}</p>
          <table className="about-fatigue-table" aria-label="이닝 시작 시점별 예상 투수 피로 감점">
            <thead><tr><th scope="col">이닝 시작</th><th scope="col">예상 감점</th></tr></thead>
            <tbody>
              {fatigueInnings.map(({ inning, points }) => (
                <tr key={inning}>
                  <th scope="row">{inning}회</th>
                  <td>{inning === 1 ? "0점" : `−${points.toFixed(2)}점`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="about-park-effects">
        <div className="about-park-heading">
          <h4>구장 효과</h4>
          <span>1군 · 기준 구장 대비 · +는 타자 유리</span>
        </div>
        <div className="about-park-grid">
          {parks.map((park) => (
            <div className="about-park" key={park.name}>
              <span>{park.name}</span>
              <strong className={park.points > 0 ? "effect-batter" : park.points < 0 ? "effect-pitcher" : ""}>
                {park.points > 0 ? `+${park.points.toFixed(1)}` : park.points < 0 ? `−${Math.abs(park.points).toFixed(1)}` : "≈0.0"}점
              </strong>
            </div>
          ))}
        </div>
        <p className="about-park-detail">구장의 생김새에 따라서 타자/투수의 유불리가 발생합니다. 선수 능력은 구장 효과에 영향을 받습니다.</p>
      </div>
      <div className="about-context-effect">
        <strong>주자·아웃 상황</strong>
        <p>일정한 점수를 더하는 대신 예측에서 선수 간 능력 차이에 주는 비중을 바꿉니다.</p>
      </div>
      <p className="about-effects-footnote">※ 위 값은 회귀 분석을 통해 최적의 값을 찾아서 반영된 결과입니다.</p>
    </div>
  );
}

function AboutPage() {
  const model = selectedRatingModel();
  const about = { ...(aboutContent && typeof aboutContent === "object" ? aboutContent : {}) };
  about.paragraphs = [`폼은 다음 타석을 예측하기 위한 선수의 현재 능력 추정치입니다. ${model} 모델의 계산 방식을 설명합니다.`];
  if (modelEffects[model]) {
    const native = modelEffects[model];
    about.effects = {
      hand: { value: `${(2 * native.hand).toFixed(2)}점`, detail: `반대손 상대가 같은손 상대보다 타자에게 유리합니다. 손 중립 기준으로는 반대손 +${native.hand.toFixed(2)}점, 같은손 −${native.hand.toFixed(2)}점입니다.` },
      fatigue: { ...about.effects.fatigue, coefficient: native.fatigueCoefficient, exponent: native.fatigueExponent },
      parks: native.parks.map((park) => ({ ...park, points: Number(park.points.toFixed(1)) }))
    };
    about.modelSections = about.modelSections.map((section) => ({ ...section }));
    about.modelSections[1] = { ...about.modelSections[1], body: `${about.modelSections[1].body} 수치는 ${native.asOf}의 ${model} 표시 눈금 기준입니다.` };
  }

  return (
    <div className="page-shell">
      <PageHeader />
      <main className="page-content about-page-content">
        <section className="sheet-card about-card" aria-labelledby="about-title">
          <div className="sheet-card-header">
            <div>
              <p className="kicker">ABOUT</p>
              <h2 id="about-title">{about.title || "오늘의 폼"}</h2>
              <p className="sheet-description">{about.summary || "사이트 소개"}</p>
            </div>
          </div>
          <div className="about-copy">
            {(Array.isArray(about.paragraphs) ? about.paragraphs : []).map((paragraph, index) => (
              <p key={`${paragraph}-${index}`}>{paragraph}</p>
            ))}
          </div>
          <section className="about-model" aria-label="폼 계산 방식">
            {(Array.isArray(about.modelSections) ? about.modelSections : []).map((section) => (
              <section className="about-model-section" key={section.title}>
                <h3>{section.title}</h3>
                <div className="about-model-body">
                  {(Array.isArray(section.paragraphs) ? section.paragraphs : [section.body]).filter(Boolean).map((paragraph, index) => (
                    <p key={`${section.title}-${index}`}>{paragraph}</p>
                  ))}
                  {section.showEffects ? <AboutEffects effects={about.effects} /> : null}
                </div>
              </section>
            ))}
          </section>
          <section className="about-limitations" aria-labelledby="model-limitations-title">
            <p className="kicker">MODEL LIMITATIONS</p>
            <h3 id="model-limitations-title">현재 계산의 한계</h3>
            <p className="about-limitations-intro">{about.limitations?.intro}</p>
            <ul>
              {(Array.isArray(about.limitations?.items) ? about.limitations.items : []).map((item) => (
                <li key={item.title}>
                  <strong>{item.title}</strong>
                  <span>{item.detail}</span>
                </li>
              ))}
            </ul>
          </section>
          <div className="about-rules" aria-labelledby="roster-classification-title">
            <p className="kicker">ROSTER CLASSIFICATION</p>
            <h3 id="roster-classification-title">선수군 이동 분류 규칙</h3>
            <ol>
              <li><strong>1군</strong> 공식 1군 등록 명단에 포함된 선수</li>
              <li><strong>2군</strong> 1군 명단에는 없고, 부상·재활 상태가 아니며 최근 30일 이내 경기에 출전한 선수</li>
              <li><strong>잔류군</strong> 부상·재활 중이거나 최근 경기 기록이 30일을 초과한 선수</li>
              <li><strong>소속 말소</strong> 현재 팀 소속으로 계속 뛰기 어려운 것으로 판단되는 선수</li>
            </ol>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

function PlayerPhoto({ player }) {
  return player.imageUrl ? (
    <div className="player-photo"><img src={player.imageUrl} alt={`${player.displayName} 선수 이미지`} /></div>
  ) : (
    <div className="player-photo" aria-label="선수 이미지 준비 중"><span>선수 이미지<br />준비 중</span></div>
  );
}

function relationPlayerId(value) {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (!value || typeof value !== "object") return null;
  return relationPlayerId(value.playerId ?? value.id ?? value.player_id);
}

function relatedPlayerIdForRole(player, targetRole) {
  const roleKeys = targetRole === "pitcher"
    ? ["pitcher", "투수", "pitcherPlayerId", "pitcher_player_id"]
    : ["batter", "타자", "batterPlayerId", "batter_player_id"];
  const sources = [
    player?.roleLinks,
    player?.relatedPlayerIds,
    player?.alternatePlayerIds,
    player?.relatedPlayers,
    player?.profile?.roleLinks
  ];

  for (const source of sources) {
    if (Array.isArray(source)) {
      const relation = source.find((candidate) => roleKeys.includes(String(candidate?.role ?? candidate?.type ?? "").trim().toLowerCase()));
      const id = relationPlayerId(relation);
      if (id) return id;
      continue;
    }
    if (!source || typeof source !== "object") continue;
    for (const roleKey of roleKeys) {
      const id = relationPlayerId(source[roleKey]);
      if (id) return id;
    }
  }

  if (player?.alternateRole && roleKeys.includes(String(player.alternateRole).trim().toLowerCase())) {
    return relationPlayerId(player.alternatePlayerId);
  }
  return relationPlayerId(player?.[targetRole === "pitcher" ? "pitcherPlayerId" : "batterPlayerId"])
    ?? relationPlayerId(player?.[targetRole === "pitcher" ? "pitcher_player_id" : "batter_player_id"]);
}

const OTHER_TEAM_COLUMNS = [
  ["leagueRank", "순위"], ["team", "팀명"], ["teamStrength", "팀 전력"],
  ["batterStrength", "타자 전력"], ["pitcherStrength", "투수 전력"]
];

function rankTone(rank) {
  if (rank === 1) return "rank-first";
  if (rank >= 2 && rank <= 5) return "rank-upper";
  if (rank >= 6 && rank <= 9) return "rank-lower";
  if (rank === 10) return "rank-last";
  return "";
}

function formatStrengthWithRank(value, rank) {
  return rank == null ? formatRating(value) : <>{formatRating(value)} <span className="strength-rank">({rank}위)</span></>;
}

function OtherPlayerLink({ player }) {
  if (!player) return <span className="other-empty">—</span>;
  const href = playerPageHref(player);
  return href ? <a href={href}>{player.name}</a> : <span>{player.name}</span>;
}

function OtherDeltaWithTooltip({ player, role }) {
  return <DailyDeltaWithTooltip value={player?.latestDateDelta} diff={player?.latestDateDiff} role={role} />;
}

function DailyDeltaWithTooltip({ value, diff, role }) {
  const tooltip = useDiffHover();
  if (!diff) return <Delta value={value} />;

  return <span className="other-delta-hover" tabIndex={0}
    onMouseEnter={tooltip.show} onMouseLeave={tooltip.hide} onFocus={tooltip.show} onBlur={tooltip.hide}>
    <Delta value={value} />
    {tooltip.visible && tooltip.position ? <DiffHoverCard player={diff} role={role} position={tooltip.position} /> : null}
  </span>;
}

function LineupTeam({ side, pools }) {
  const [selection, setSelection] = useState({ team: "", batters: [], pitcher: "" });
  const [search, setSearch] = useState("");
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const draggedIndex = useRef(null);
  const dropIndex = useRef(null);
  const pool = pools.find((entry) => entry.team === selection.team);
  const batters = pool?.batters ?? [];
  const pitchers = pool?.pitchers ?? [];
  const batterById = new Map(batters.map((player) => [player.playerId, player]));
  const pitcherById = new Map(pitchers.map((player) => [player.playerId, player]));
  const selectedBatters = selection.batters.map((id) => batterById.get(id));
  const selectedPitcher = pitcherById.get(selection.pitcher);
  const weightedRating = selection.batters.length === 9 && selection.pitcher
    ? lineupWeightedRating(selectedBatters.map((player) => player?.rating), selectedPitcher?.rating)
    : null;
  const filteredBatters = batters.filter((player) => player.name.includes(search.trim()));

  const toggleBatter = (playerId) => setSelection((current) => ({
    ...current,
    batters: current.batters.includes(playerId)
      ? current.batters.filter((id) => id !== playerId)
      : current.batters.length < 9 ? [...current.batters, playerId] : current.batters
  }));
  const moveBatter = (fromIndex, toIndex) => setSelection((current) => ({
    ...current,
    batters: moveLineupBatter(current.batters, fromIndex, toIndex)
  }));
  const finishDrag = (event, shouldMove) => {
    if (draggedIndex.current == null) return;
    if (shouldMove && dropIndex.current != null) moveBatter(draggedIndex.current, dropIndex.current);
    draggedIndex.current = null;
    dropIndex.current = null;
    setDragOverIndex(null);
    event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const dragBatter = (event) => {
    if (draggedIndex.current == null) return;
    const rows = event.currentTarget.closest(".lineup-list")?.querySelectorAll(".lineup-order-row") ?? [];
    const targetIndex = [...rows].findIndex((row) => {
      const bounds = row.getBoundingClientRect();
      return event.clientY >= bounds.top && event.clientY < bounds.bottom;
    });
    if (targetIndex < 0 || targetIndex >= selection.batters.length) return;
    dropIndex.current = targetIndex;
    setDragOverIndex(targetIndex);
  };
  const optionLabel = (player) => `${player.name}${player.league === "1군" ? "" : ` · ${player.league}`}`;

  return <div className="lineup-team">
    <div className="lineup-team-heading">
      <label htmlFor={`lineup-team-${side}`}>{side === 1 ? "왼쪽 팀" : "오른쪽 팀"}</label>
      <select id={`lineup-team-${side}`} value={selection.team} onChange={(event) => {
        const nextPool = pools.find((entry) => entry.team === event.target.value);
        const available = new Set((nextPool?.batters ?? []).map((player) => player.playerId));
        const recentBatters = [...(nextPool?.latestLineup?.batters ?? [])]
          .sort((a, b) => a.battingOrder - b.battingOrder)
          .map((entry) => entry.playerId).filter((id) => available.has(id));
        setSelection({ team: event.target.value, batters: [...new Set(recentBatters)].slice(0, 9), pitcher: "" });
        setSearch("");
      }}>
        <option value="">구단 선택</option>
        {pools.map((entry) => <option key={entry.team} value={entry.team}>{entry.team}</option>)}
      </select>
    </div>
    <div className="lineup-score" aria-live="polite">
      <span>라인업 가중평균</span>
      <strong className={weightedRating == null ? "" : ratingBand(weightedRating)}>{weightedRating == null ? "—" : formatRating(weightedRating)}</strong>
    </div>
    <div className="lineup-picker">
      <label htmlFor={`lineup-search-${side}`}>타자 선택 <span>{selection.batters.length}/9</span></label>
      <input id={`lineup-search-${side}`} type="search" placeholder="선수 이름 검색" value={search} disabled={!pool} onChange={(event) => setSearch(event.target.value)} />
      <div className="lineup-picker-options" aria-label={`${side === 1 ? "왼쪽" : "오른쪽"} 팀 타자 목록`}>
        {filteredBatters.map((player) => {
          const checked = selection.batters.includes(player.playerId);
          return <label className={checked ? "lineup-picker-option is-selected" : "lineup-picker-option"} key={player.playerId}>
            <input type="checkbox" checked={checked} disabled={!checked && selection.batters.length >= 9} onChange={() => toggleBatter(player.playerId)} />
            <span>{player.name}</span>{player.league !== "1군" && <small>{player.league}</small>}
          </label>;
        })}
        {pool && !filteredBatters.length && <p className="lineup-picker-empty">검색 결과가 없습니다.</p>}
      </div>
    </div>
    <div className="lineup-list" aria-label={`${side === 1 ? "왼쪽" : "오른쪽"} 팀 타순`}>
      <p className="lineup-order-hint">선택한 타자를 드래그하거나 화살표로 타순을 바꿀 수 있습니다.</p>
      {Array.from({ length: 9 }, (_, index) => {
        const player = selectedBatters[index];
        return <div className={`lineup-order-row${player ? " is-filled" : ""}${dragOverIndex === index ? " is-drag-over" : ""}`} key={player?.playerId ?? `empty-${index}`}>
          <span className="lineup-order-number">{index + 1}</span>
          <span className="lineup-order-name">{player ? <><span className="lineup-drag-handle" aria-hidden="true"
            onPointerDown={(event) => { if (event.button !== 0) return; draggedIndex.current = index; dropIndex.current = index; event.currentTarget.setPointerCapture(event.pointerId); event.preventDefault(); }}
            onPointerMove={dragBatter}
            onPointerUp={(event) => finishDrag(event, true)}
            onPointerCancel={(event) => finishDrag(event, false)}>⠿</span> {player.name}</> : "선수 미선택"}</span>
          <span className={player ? ratingBand(player.rating) : ""}>{player ? formatRating(player.rating) : "—"}</span>
          {player && <span className="lineup-order-actions">
            <button type="button" disabled={index === 0} aria-label={`${player.name} 타순 올리기`} onClick={() => moveBatter(index, index - 1)}>▲</button>
            <button type="button" disabled={index === selection.batters.length - 1} aria-label={`${player.name} 타순 내리기`} onClick={() => moveBatter(index, index + 1)}>▼</button>
          </span>}
        </div>;
      })}
      <div className="lineup-row lineup-pitcher-row">
        <label htmlFor={`lineup-${side}-pitcher`}>선발투수</label>
        <select id={`lineup-${side}-pitcher`} value={selection.pitcher} disabled={!pool} onChange={(event) => setSelection((current) => ({ ...current, pitcher: event.target.value }))}>
          <option value="">선수 선택</option>
          {pitchers.map((player) => <option key={player.playerId} value={player.playerId}>{optionLabel(player)}</option>)}
        </select>
        <span className={selectedPitcher ? ratingBand(selectedPitcher.rating) : ""}>{selectedPitcher ? formatRating(selectedPitcher.rating) : "—"}</span>
      </div>
    </div>
    <p className="lineup-progress">타자 {selection.batters.length}/9명 · 선발투수 {selection.pitcher ? "선택됨" : "미선택"}{pool?.latestLineup?.date ? ` · ${formatDateWithWeekday(pool.latestLineup.date)} 선발 타순` : ""}</p>
  </div>;
}

function InternationalPlayerName({ player }) {
  const [position, setPosition] = useState(null);
  const released = ["소속 말소", "말소", "released"].includes(player.rosterSection);
  const label = released ? `계약해지: ${player.releaseDate ?? "날짜 미확인"}` : undefined;

  function showTooltip(event) {
    if (!released) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    setPosition({ left: Math.max(8, Math.min(bounds.left, window.innerWidth - 170)), top: bounds.top });
  }

  return <span className={`international-player-name${released ? " is-released" : ""}`}
      onMouseEnter={showTooltip} onMouseLeave={() => setPosition(null)}
      onFocus={showTooltip} onBlur={() => setPosition(null)}
      onKeyDown={event => { if (event.key === "Escape") setPosition(null); }}>
    <a className="player-link" href={playerPageHref(player)} aria-description={label}>{player.name}</a>
    {released && <span className="release-status-mark" aria-hidden="true">×</span>}
    {position && createPortal(
      <span className="release-status-tooltip" style={position} aria-hidden="true">{label}</span>,
      document.body,
    )}
  </span>;
}

function InternationalPlayersTable({ title, players, showRole = false }) {
  return (
    <div className="other-table-scroll">
      <table className="other-table international-player-table">
        <caption>{title}</caption>
        <thead><tr>
          <th scope="col">순위</th><th scope="col">이름</th><th scope="col">소속팀</th>
          {showRole ? <th scope="col">역할</th> : null}
          <th scope="col">현재폼</th><th scope="col">최고폼</th>
        </tr></thead>
        <tbody>
          {players.map((player, index) => (
            <tr key={player.playerId}>
              <td>{index + 1}</td>
              <th scope="row"><InternationalPlayerName player={player} /></th>
              <td>{ratingTeamKey(player.team)}</td>
              {showRole ? <td>{player.role === "pitcher" ? "투수" : "타자"}</td> : null}
              <td className={ratingBand(player.rating)}>{formatRating(player.rating)}</td>
              <td className={ratingBand(player.peakRating)}>{formatRating(player.peakRating)}</td>
            </tr>
          ))}
          {!players.length ? <tr><td colSpan={showRole ? 6 : 5}>표시할 선수가 없습니다.</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}

const salaryNumber = new Intl.NumberFormat("ko-KR");
const salaryValueNumber = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SALARY_PREVIEW_COUNT = 10;
const SALARY_CONTRACT_FILTERS = [
  ["foreign-player", "외국인 선수"],
  ["asia-quota", "아시아쿼터"]
];
function SalaryRankingTable({ title, players, expanded, bySalary }) {
  return <div className="other-table-scroll">
    <table className="other-table salary-value-table">
      <caption>{title}</caption>
      <thead><tr>
        <th scope="col">순위</th><th scope="col">선수</th><th scope="col">폼</th>
        <th scope="col" aria-sort={bySalary ? "descending" : undefined}>연봉</th>
        {!bySalary && <th scope="col" aria-sort="descending" aria-label="가성비 · 1억원당">가성비</th>}
      </tr></thead>
      <tbody>
        {players.slice(0, expanded ? players.length : SALARY_PREVIEW_COUNT).map((player, index) => {
          const contractType = internationalContractType(player);
          return <tr key={player.playerId}>
            <td>{index + 1}</td>
            <th scope="row" className={contractType ? `is-${contractType}` : undefined}>
              <span className="salary-player-label">
                <InternationalPlayerName player={player} />
                <small>{ratingTeamKey(player.team)}</small>
              </span>
            </th>
            <td className={ratingBand(player.rating)}>{formatRating(player.rating)}</td>
            <td>{player.salaryConverted && "약 "}{salaryNumber.format(Math.round(player.salaryKrw / 10_000))}만원</td>
            {!bySalary && <td>{salaryValueNumber.format(player.value)}</td>}
          </tr>;
        })}
        {!players.length && <tr><td colSpan={bySalary ? 4 : 5}>표시할 선수가 없습니다.</td></tr>}
      </tbody>
    </table>
  </div>;
}

function SalaryRanking({ id, title, ranking, bySalary = false }) {
  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState(false);
  const ranked = ranking?.ranked ?? [];
  const teams = [...new Set(ranked.map((player) => ratingTeamKey(player.team)).filter(Boolean))]
    .sort((a, b) => teamOrderIndex(a) - teamOrderIndex(b) || a.localeCompare(b, "ko"));
  const filters = [["", "전체"], ...SALARY_CONTRACT_FILTERS, ...teams.map((team) => [team, team])];
  const contractFilter = SALARY_CONTRACT_FILTERS.some(([key]) => key === filter);
  const players = filter ? ranked.filter((player) => (
    contractFilter ? internationalContractType(player) === filter : ratingTeamKey(player.team) === filter
  )) : ranked;
  const batters = players.filter((player) => player.role === "batter");
  const pitchers = players.filter((player) => player.role === "pitcher");

  return <section className="sheet-card other-card" aria-labelledby={id}>
    <div className="sheet-card-header"><h2 id={id}>{title}</h2></div>
    {!ranking ? <p className="lineup-description">이 시즌의 연봉 자료는 아직 없습니다.</p> : <>
      <div className="salary-value-notes">
        <p>{bySalary ? `폼 ${SALARY_VALUE_BASE} 이하 · 연봉 높은 순` : `폼 ${SALARY_VALUE_BASE}을 대체선수 기준으로 잡았습니다.`}</p>
        <div className="salary-value-legend">
          <span className="legend-name-sample is-foreign-player">외국인 선수</span>
          <span className="legend-name-sample is-asia-quota">아시아쿼터</span>
        </div>
      </div>
      <div className="salary-value-filters" role="group" aria-label={`${title} 필터`}>
        {filters.map(([key, label]) =>
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => {
            setFilter(key);
            setExpanded(false);
          }}>{label}</button>
        )}
      </div>
      <div className="salary-value-grid">
        <SalaryRankingTable title="타자" players={batters} expanded={expanded} bySalary={bySalary} />
        <SalaryRankingTable title="투수" players={pitchers} expanded={expanded} bySalary={bySalary} />
      </div>
      {Math.max(batters.length, pitchers.length) > SALARY_PREVIEW_COUNT && <div className="other-more-row">
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
          {expanded ? "접기 · 부문별 상위 10명" : `더보기 · 전체 ${players.length}명`}
        </button>
      </div>}
    </>}
  </section>;
}

function LineupComparison({ pools, asOf }) {
  return <section className="sheet-card other-card" aria-labelledby="lineup-title">
    <div className="sheet-card-header"><div><p className="kicker">LINEUP COMPARISON</p><h2 id="lineup-title">라인업 폼 비교</h2></div></div>
    <p className="lineup-description">구단을 선택하면 가장 최근 1군 경기의 선발 타순을 불러옵니다. 타자와 타순을 조정한 뒤 선발투수를 고르세요. 모두 선택하면 (타자 폼 합계 + 선발투수 폼 × 6) ÷ 15로 계산합니다.{asOf ? ` · ${asOf} 폼 기준` : ""}</p>
    <div className="lineup-grid"><LineupTeam side={1} pools={pools} /><LineupTeam side={2} pools={pools} /></div>
  </section>;
}

const OTHER_SECTIONS = [
  ["팀", [["other-team-title", "팀 통계"], ["lineup-title", "라인업 폼 비교"]]],
  ["선수", [["ranking-title", "전체 선수 폼 순위"], ["international-players-title", "외국인 선수 폼 순위"]]],
  ["연봉", [["salary-value-title", "폼 가성비"], ["high-salary-low-form-title", "아쉬운 선수들"]]]
];

function OtherPage() {
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState(null);
  const [sort, setSort] = useState({ key: "leagueRank", direction: 1 });
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchOtherStats()
      .then((result) => { if (!cancelled) setPayload(result); })
      .catch((reason) => { if (!cancelled) setError(reason); });
    return () => { cancelled = true; };
  }, []);

  const archived = selectedSeason() === "2026";
  const [hash, setHash] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    const sync = () => setHash(window.location.hash.slice(1));
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const sections = OTHER_SECTIONS.map(([group, links]) => [group, links.filter(([id]) => !archived || id !== "lineup-title")]);
  const active = sections.some(([, links]) => links.some(([id]) => id === hash)) ? hash : "other-team-title";
  const stats = useMemo(() => payload ? buildOtherStats(payload.ratings, payload.standings, payload.latestDiff, {
    archived, archiveRatings: payload.archiveRatings, salaries: payload.salaries, exchangeRates: payload.exchangeRates
  }) : null, [payload, archived]);
  const lineupPools = useMemo(() => payload && !archived ? buildLineupPools(payload.ratings) : [], [payload, archived]);
  const strengthRanks = useMemo(() => stats ? Object.fromEntries(
    ["teamStrength", "batterStrength", "pitcherStrength"].map((key) => [key, rankTeamsByMetric(stats.teams, key)])
  ) : {}, [stats]);
  const teams = useMemo(() => [...(stats?.teams ?? [])].sort((a, b) => {
    const av = a[sort.key];
    const bv = b[sort.key];
    if (av == null) return bv == null ? 0 : 1;
    if (bv == null) return -1;
    return (typeof av === "string" ? av.localeCompare(bv, "ko") : av - bv) * sort.direction
      || a.team.localeCompare(b.team, "ko");
  }), [stats, sort]);
  const changeSort = (key) => setSort((current) => ({
    key,
    direction: current.key === key ? -current.direction : key === "leagueRank" ? 1 : -1
  }));
  const count = expanded ? 50 : 10;

  return (
    <div className="page-shell">
      <PageHeader />
      <main className="page-content other-page-content">
        <div className="other-page-heading">
          <h2>순위·통계</h2>
          <span>{selectedSeason()} 시즌</span>
        </div>
        <div className="other-workspace">
          <nav className="stats-menu" aria-label="통계 선택">
            {sections.map(([group, links]) => <div key={group}>
              <strong>{group}</strong>
              {links.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={active === id ? "page" : undefined}
                onClick={(event) => {
                  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  if (window.location.hash !== `#${id}`) window.history.pushState(null, "", `#${id}`);
                  setHash(id);
                }}>{label}</a>)}
            </div>)}
          </nav>
          <div className="stats-panel">
        {error ? <section className="sheet-card"><LoadError>통계 데이터를 불러오지 못했습니다. API와 순위 데이터를 확인해 주세요.</LoadError></section> : !stats ? <section className="sheet-card"><LoadingState>기타 통계를 불러오는 중입니다.</LoadingState></section> : <>
          {active === "other-team-title" && <section className="sheet-card other-card" aria-labelledby="other-team-title">
            <div className="sheet-card-header"><div><p className="kicker">CLUB STRENGTH</p><h2 id="other-team-title">팀 통계</h2></div></div>
            <div className="other-table-scroll"><table className="other-table other-team-table"><thead><tr>
              {OTHER_TEAM_COLUMNS.map(([key, label]) => key === "team" ? (
                <th key={key} scope="col">{label}</th>
              ) : (
                <th key={key} scope="col" aria-sort={sort.key === key ? sort.direction === 1 ? "ascending" : "descending" : "none"}>
                  <button type="button" onClick={() => changeSort(key)}>
                    {label}<span className="sort-indicator" aria-hidden="true">{sort.key === key ? sort.direction === 1 ? "▲" : "▼" : "↕"}</span>
                  </button>
                </th>
              ))}
            </tr></thead><tbody>{teams.map((team) => (
              <tr key={team.team}>
                <td className={rankTone(team.leagueRank)}>{team.leagueRank == null ? "—" : `${team.leagueRank}위`}</td>
                <th scope="row"><TeamLink team={team.team} showEmblem /></th>
                <td className={rankTone(strengthRanks.teamStrength?.get(team.team))}>{formatStrengthWithRank(team.teamStrength, strengthRanks.teamStrength?.get(team.team))}</td>
                <td className={rankTone(strengthRanks.batterStrength?.get(team.team))}>{formatStrengthWithRank(team.batterStrength, strengthRanks.batterStrength?.get(team.team))}</td>
                <td className={rankTone(strengthRanks.pitcherStrength?.get(team.team))}>{formatStrengthWithRank(team.pitcherStrength, strengthRanks.pitcherStrength?.get(team.team))}</td>
              </tr>
            ))}</tbody></table></div>
          </section>}
          {active === "international-players-title" && <section className="sheet-card other-card" aria-labelledby="international-players-title">
            <div className="sheet-card-header"><h2 id="international-players-title">외국인 선수 폼 순위</h2></div>
            <div className="international-player-grid">
              <InternationalPlayersTable title="외국인 투수" players={stats.foreignPitchers} />
              <InternationalPlayersTable title="외국인 타자" players={stats.foreignBatters} />
              <InternationalPlayersTable title="아시아쿼터" players={stats.asiaQuota} showRole />
            </div>
          </section>}
          {active === "salary-value-title" && <SalaryRanking key="salary-value-title" id="salary-value-title" title="폼 가성비" ranking={stats.salaryValue} />}
          {active === "high-salary-low-form-title" && <SalaryRanking key="high-salary-low-form-title" id="high-salary-low-form-title" title="아쉬운 선수들" ranking={stats.highSalaryLowForm} bySalary />}
          {active === "ranking-title" && <section className="sheet-card other-card" aria-labelledby="ranking-title">
            <div className="sheet-card-header"><div><p className="kicker">PLAYER RANKINGS</p><h2 id="ranking-title">전체 선수 폼 순위</h2></div></div>
            <div className="salary-value-grid">{[["batter", "타자", stats.batters], ["pitcher", "투수", stats.pitchers]].map(([role, label, players]) =>
              <div key={role} className="other-table-scroll"><table className="other-table form-rank-table">
                <caption>{label}</caption>
                <thead><tr>{["순위", "선수", "소속팀", "폼", "변동량"].map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
                <tbody>{players.slice(0, count).map((player, index) => <tr key={player.playerId ?? index}>
                  <td>{index + 1}</td><th scope="row"><OtherPlayerLink player={player} /></th><td>{player.team}</td>
                  <td className={ratingBand(player.rating)}>{formatRating(player.rating)}</td><td><OtherDeltaWithTooltip player={player} role={role} /></td>
                </tr>)}</tbody>
              </table></div>
            )}</div>
            <div className="other-more-row"><button type="button" onClick={() => setExpanded((value) => !value)}>{expanded ? "접기 · 상위 10명" : "더보기 · 상위 50명"}</button></div>
          </section>}
          {active === "lineup-title" && <LineupComparison pools={lineupPools} asOf={payload?.ratings?.meta?.asOf} />}
        </>}
          </div>
        </div>
      </main>
      <SiteFooter status={payload?.ratings?.meta?.asOf ? `${payload.ratings.meta.asOf} 폼 기준` : undefined} />
    </div>
  );
}

function kboOfficialPlayerId(player) {
  const candidate = String(
    player?.kboPlayerId
      ?? player?.officialPlayerId
      ?? player?.profile?.kboPlayerId
      ?? player?.playerId
      ?? ""
  ).trim();
  const match = candidate.match(/^(?:player:kbo:)?(\d+)(?::(?:batter|pitcher))?$/i);
  return match?.[1] ?? null;
}

function officialKboRecordUrls(player) {
  const playerId = kboOfficialPlayerId(player);
  if (!playerId) return null;

  const query = new URLSearchParams({ playerId }).toString();
  const userAgent = navigator.userAgent.toLowerCase();
  const isPhone = /iphone|android/.test(userAgent) && userAgent.includes("mobile");
  const isTablet = /ipad/.test(userAgent)
    || (userAgent.includes("macintosh") && navigator.maxTouchPoints > 1);
  if (isPhone && !isTablet) {
    const rolePath = isPitcherPlayer(player) ? "Pitcher" : "Hitter";
    return [`https://m.koreabaseball.com/Kbo/Player/${rolePath}.aspx?${query}`];
  }

  const paths = isPitcherPlayer(player)
    ? [
        "/Record/Player/PitcherDetail/Basic.aspx",
        "/Futures/Player/PitcherDetail.aspx"
      ]
    : [
        "/Record/Player/HitterDetail/Basic.aspx",
        "/Futures/Player/HitterDetail.aspx"
      ];

  return paths.map((path) => `https://www.koreabaseball.com${path}?${query}`);
}

function opponentPlayerIdForAppearance(appearance) {
  const opponent = appearance?.opponentPlayer;
  const nestedOpponent = opponent && typeof opponent === "object" ? opponent : null;
  return relationPlayerId(
    appearance?.opponentPlayerId
      ?? appearance?.opponent_player_id
      ?? nestedOpponent
  );
}

function opponentPlayerNameForAppearance(appearance) {
  const opponent = appearance?.opponentPlayer;
  if (opponent && typeof opponent === "object") {
    return opponent.displayName ?? opponent.name ?? opponent.nameKo ?? opponent.name_ko ?? appearance?.opponentPlayerName ?? null;
  }
  return appearance?.opponentPlayerName ?? opponent ?? null;
}

function PlayerRoleLinks({ player }) {
  const currentRole = isPitcherPlayer(player) ? "pitcher" : "batter";
  const targetRole = currentRole === "pitcher" ? "batter" : "pitcher";
  const targetPlayerId = relatedPlayerIdForRole(player, targetRole);
  if (!targetPlayerId) return null;

  return (
    <a
      className="related-role-record-link"
      href={playerPageHref({ playerId: targetPlayerId })}
      aria-label={`${roleLabel(targetRole)} 기록 보기`}
    >
      {roleLabel(targetRole)} 기록 보기 <span aria-hidden="true">→</span>
    </a>
  );
}

function OfficialKboRecordLinks({ player }) {
  const urls = officialKboRecordUrls(player);
  if (!urls) return null;
  const role = isPitcherPlayer(player) ? "투수" : "타자";

  return (
    <nav className="official-record-links" aria-label="KBO 공식 선수 기록">
      {urls.map((url, index) => {
        const league = index === 0 ? "1군" : "2군";
        return (
          <a
            key={league}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`KBO 공식 ${league} ${role} 기록, 새 탭에서 열기`}
          >
            {league} <span aria-hidden="true">↗</span>
          </a>
        );
      })}
    </nav>
  );
}

function PlayerProfile({ player, ratings }) {
  const profile = player.profile ?? {};
  const latest = ratings[ratings.length - 1] ?? null;
  const affiliation = currentAffiliationLabel(player);
  const showAffiliation = selectedSeason() === "2027" || affiliation === "소속 말소";
  const physicalInfo = [
    profileHandednessLabel(profile),
    profileMeasurement(profile.heightCm, "cm"),
    profileMeasurement(profile.weightKg, "kg")
  ].filter(Boolean).join(" · ");
  const items = [
    ["역할·포지션", rolePositionLabel(player)],
    ["소속 구단", showAffiliation ? `${fullTeamName(profile.team)} · ${affiliation}` : fullTeamName(profile.team)],
    ["생년월일", profile.birthDate],
    ["투타·신체", physicalInfo]
  ];

  return (
    <>
      <section className="player-card" aria-labelledby="player-title">
        <PlayerPhoto player={player} />
        <div className="player-summary">
          <div className="player-summary-main">
            <div className="player-summary-head">
              <div className="player-heading">
                <p className="kicker">PLAYER PROFILE</p>
                <h2 id="player-title">
                  {player.displayName}
                  {profile.uniformNumber ? <span className="uniform-number">#{profile.uniformNumber}</span> : null}
                </h2>
              </div>
              <div className="player-profile-links" role="group" aria-label="다른 역할 및 KBO 공식 기록">
                <PlayerRoleLinks player={player} />
                <OfficialKboRecordLinks player={player} />
              </div>
            </div>
            <div className="profile-grid" aria-label="선수 기본 정보">
              {items.map(([label, value]) => (
                <div className="profile-item" key={label}>
                  <div className="profile-label">{label}</div>
                  <div className="profile-value">{value || "—"}</div>
                </div>
              ))}
            </div>
          </div>
          <div className={`current-rating ${ratingBand(latest?.rating)}`}>
            <span className="current-rating-label">{latest?.modelVersion === OPENING_PREVIEW_MODEL ? "시즌 시작 폼" : "오늘의 폼"}</span>
            <strong className="current-rating-value">{formatRating(latest?.rating)}</strong>
          </div>
        </div>
      </section>
    </>
  );
}

function PlayerTechnicalInfo({ player }) {
  const profile = player.profile ?? {};
  const items = [
    ["player_id", player.playerId],
    ["person_id", player.personId],
    ["KBO ID", profile.kboId]
  ];

  return (
    <details className="technical-details">
      <summary>
        <span>기술 정보 및 식별자</span>
        <span className="technical-summary-note">개발·검증용 정보</span>
      </summary>
      <div className="technical-grid">
        {items.map(([label, value]) => (
          <div className="technical-item" key={label}>
            <div className="profile-label">{label}</div>
            <div className="technical-value">{value || "—"}</div>
          </div>
        ))}
      </div>
    </details>
  );
}

function sortRatings(player) {
  return (player.ratingSnapshots ?? [])
    .map((snapshot) => ({ ...snapshot, rating: toNumber(snapshot.rating) }))
    .filter((snapshot) => snapshot.rating !== null && snapshot.date)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

const CHART_MODES = [
  ["game", "경기별"],
  ["plateAppearance", "타석별"]
];

function sortAppearances(player) {
  return (player?.plateAppearances ?? [])
    .map((appearance, index) => ({ ...appearance, sourceIndex: index }))
    .sort((a, b) => {
      const dateOrder = String(a.date ?? "").localeCompare(String(b.date ?? ""));
      if (dateOrder) return dateOrder;
      const gameOrder = String(a.gameId ?? "").localeCompare(String(b.gameId ?? ""));
      if (gameOrder) return gameOrder;
      const plateOrder = (toNumber(a.plateAppearanceNumber) ?? Number.MAX_SAFE_INTEGER) - (toNumber(b.plateAppearanceNumber) ?? Number.MAX_SAFE_INTEGER);
      return plateOrder || String(a.paId ?? a.sourceIndex).localeCompare(String(b.paId ?? b.sourceIndex));
    });
}

function gameTeamsFromId(gameId) {
  const value = String(gameId ?? "");
  const match = value.match(/^\d{8}([A-Za-z]{2})([A-Za-z]{2})/);
  if (!match) return null;
  return { away: match[1], home: match[2] };
}

function gameHomeAway(gameId, playerTeam, opponentTeam) {
  const teams = gameTeamsFromId(gameId);
  if (!teams) return null;
  const home = canonicalTeamLabel(teams.home);
  const away = canonicalTeamLabel(teams.away);
  const opponentLabel = canonicalTeamLabel(opponentTeam);
  if (opponentLabel && opponentLabel === away && opponentLabel !== home) return "홈";
  if (opponentLabel && opponentLabel === home && opponentLabel !== away) return "원정";
  const playerLabel = canonicalTeamLabel(playerTeam);
  if (playerLabel && playerLabel === home) return "홈";
  if (playerLabel && playerLabel === away) return "원정";
  return null;
}

function gameOpponentDisplayName(value, league) {
  const raw = String(value ?? "").trim();
  const normalized = raw.toLowerCase();
  const isKiwoomAffiliate = canonicalTeamLabel(raw) === "키움" || normalized === "고양 히어로즈";
  if (gameLeagueLabel(league) === "2군" && isKiwoomAffiliate) return "고양 히어로즈";
  return fullTeamName(raw);
}

function gameOpponentName(appearance, playerTeam) {
  const teams = gameTeamsFromId(appearance?.gameId);
  const playerLabel = canonicalTeamLabel(playerTeam);
  const parsedOpponent = teams
    ? (playerLabel === canonicalTeamLabel(teams.home) ? teams.away : playerLabel === canonicalTeamLabel(teams.away) ? teams.home : null)
    : null;
  return gameOpponentDisplayName(appearance?.opponent || parsedOpponent, appearance?.league);
}

function gameContextText(entry, player) {
  const opponentValue = entry.opponentDisplay || gameOpponentName(entry, player?.profile?.team);
  const opponent = opponentValue ? gameOpponentDisplayName(opponentValue, entry.league) : "구단 미상";
  const homeAway = entry.homeAway || gameHomeAway(entry.gameId, null, entry.opponent);
  return { opponent, homeAway };
}

function appearanceRating(appearance) {
  return toNumber(appearance.ratingAfter) ?? toNumber(appearance.ratingBefore);
}

function appearanceDelta(appearance) {
  const explicit = toNumber(appearance.ratingDelta ?? appearance.ratingEffect?.ratingDelta);
  if (explicit !== null) return explicit;
  const before = toNumber(appearance.ratingBefore);
  const after = toNumber(appearance.ratingAfter);
  return before !== null && after !== null ? after - before : null;
}

function summarizeBattingPerformance(appearances) {
  const counts = { plateAppearances: appearances.length, atBats: 0, hits: 0, homeRuns: 0, walks: 0, strikeouts: 0 };

  appearances.forEach((appearance) => {
    const result = normalizePlateAppearanceResult(appearance.result);
    if (!result) return;
    if (/고의사구|볼넷|walk|bb/i.test(result)) {
      counts.walks += 1;
      return;
    }
    if (/사구|몸에맞는공|hbp/i.test(result)) return;
    if (/희생|번트|방해/i.test(result)) return;

    counts.atBats += 1;
    if (/안타|홈런|루타|single|double|triple|home.?run/i.test(result)) counts.hits += 1;
    if (/홈런|home.?run/i.test(result)) counts.homeRuns += 1;
    if (/삼진|낫아웃|strike.?out/i.test(result)) counts.strikeouts += 1;
  });

  return counts;
}

function numericField(record, keys) {
  for (const key of keys) {
    const value = toNumber(record?.[key]);
    if (value !== null) return value;
  }
  return null;
}

function sumNumericFields(records, keys) {
  const values = records.map((record) => numericField(record, keys)).filter((value) => value !== null);
  return values.length ? values.reduce((total, value) => total + value, 0) : null;
}

function inningsValueToOuts(value) {
  const number = toNumber(value);
  if (number === null) return null;
  const text = String(value).trim();
  const match = text.match(/^(\d+)\.(\d)$/);
  if (match && Number(match[2]) <= 2) return Number(match[1]) * 3 + Number(match[2]);
  return number * 3;
}

function formatInnings(outs) {
  const number = toNumber(outs);
  if (number === null) return "—";
  const wholeOuts = Math.round(number);
  return `${Math.floor(wholeOuts / 3)}.${wholeOuts % 3}`;
}

function summarizePitchingPerformance(appearances, gameStat = null) {
  if (gameStat) {
    const statOuts = numericField(gameStat, ["outs", "pitchingOuts", "inningOuts"]);
    return {
      kind: "pitching",
      innings: gameStat.innings ?? (statOuts === null ? null : formatInnings(statOuts)),
      hitsAllowed: numericField(gameStat, ["hitsAllowed", "hits_allowed", "pitchingHits"]),
      homeRunsAllowed: numericField(gameStat, ["homeRunsAllowed", "hrAllowed", "pitchingHomeRuns"]),
      walks: numericField(gameStat, ["walks", "walksHitByPitch", "bbHbp", "bb_hbp"]),
      strikeouts: numericField(gameStat, ["strikeouts", "so", "strikeOuts"]),
      runs: numericField(gameStat, ["runs", "r"]),
      earnedRuns: numericField(gameStat, ["earnedRuns", "er"]),
      battersFaced: numericField(gameStat, ["battersFaced", "bf"])
    };
  }

  const outs = sumNumericFields(appearances, ["outs", "pitchingOuts", "inningOuts"])
    ?? (appearances
      .map((appearance) => numericField(appearance, ["inningsPitched", "ip", "ipText", "innings", "inning"]))
      .filter((value) => value !== null)
      .map(inningsValueToOuts)
      .filter((value) => value !== null)
      .reduce((total, value) => total + value, 0) || null);

  return {
    innings: outs === null ? null : formatInnings(outs),
    hitsAllowed: sumNumericFields(appearances, ["hitsAllowed", "hits_allowed", "pitchingHits"]),
    homeRunsAllowed: sumNumericFields(appearances, ["homeRunsAllowed", "hrAllowed", "pitchingHomeRuns"]),
    walks: sumNumericFields(appearances, ["walks", "basesOnBalls", "bb"]),
    strikeouts: sumNumericFields(appearances, ["strikeouts", "so", "strikeOuts"])
  };
}

function summarizeGamePerformance(appearances, player) {
  return isPitcherPlayer(player)
    ? { kind: "pitching", ...summarizePitchingPerformance(appearances) }
    : { kind: "batting", ...summarizeBattingPerformance(appearances) };
}

function performanceSummaryText(performance) {
  if (!performance) return "기록 없음";
  if (performance.kind === "pitching") {
    if ([performance.innings, performance.hitsAllowed, performance.homeRunsAllowed, performance.walks, performance.strikeouts].every((value) => value === null || value === undefined)) return "투구 기록 없음";
    return `${performance.innings ?? "—"}이닝 · ${performance.hitsAllowed ?? "—"}피안타 · ${performance.homeRunsAllowed ?? "—"}피홈런 · ${performance.walks ?? "—"}볼넷 · ${performance.strikeouts ?? "—"}삼진`;
  }

  const parts = [`타석 ${performance.plateAppearances}회`];
  if (performance.atBats) parts.push(`타수 ${performance.atBats}`);
  if (performance.hits) parts.push(`안타 ${performance.hits}`);
  if (performance.homeRuns) parts.push(`홈런 ${performance.homeRuns}`);
  if (performance.walks) parts.push(`볼넷 ${performance.walks}`);
  if (performance.strikeouts) parts.push(`삼진 ${performance.strikeouts}`);
  return parts.join(" · ");
}

function summarizeAppearances(appearances) {
  return performanceSummaryText({ kind: "batting", ...summarizeBattingPerformance(appearances) });
}

function buildGameEntries(ratings, appearances, player) {
  const ratingByDate = new Map(ratings.map((snapshot) => [String(snapshot.date), snapshot.rating]));
  const groups = new Map();
  const pitchingStats = isPitcherPlayer(player) ? (player?.pitchingGameStats ?? []) : [];
  const pitchingStatsByGame = new Map();

  pitchingStats.forEach((stat) => {
    const key = `${stat.date ?? "unknown"}::${stat.gameId ?? "unknown"}`;
    pitchingStatsByGame.set(key, stat);
  });

  appearances.forEach((appearance) => {
    const groupKey = `${appearance.date ?? "unknown"}::${appearance.gameId ?? `game-${appearance.sourceIndex}`}`;
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(appearance);
  });

  pitchingStats.forEach((stat) => {
    const groupKey = `${stat.date ?? "unknown"}::${stat.gameId ?? "unknown"}`;
    if (!groups.has(groupKey)) groups.set(groupKey, []);
  });

  return [...groups.entries()].map(([groupKey, group], index) => {
    const stat = pitchingStatsByGame.get(groupKey) ?? null;
    const first = group[0] ?? stat;
    const last = group[group.length - 1] ?? stat;
    const firstBefore = toNumber(first?.ratingBefore);
    const lastAfter = toNumber(last?.ratingAfter);
    const rating = appearanceRating(last) ?? ratingByDate.get(String(first?.date));
    const delta = group.reduce((total, appearance) => {
      const value = appearanceDelta(appearance);
      return value === null ? total : total + value;
    }, 0);
    const resultValues = group.map((appearance) => normalizePlateAppearanceResult(appearance.result)).filter(Boolean);
    const performance = isPitcherPlayer(player) && stat
      ? summarizePitchingPerformance(group, stat)
      : summarizeGamePerformance(group, player);
    const league = stat?.league || first?.league || null;
    const opponentValue = stat?.opponent || first?.opponent || gameOpponentName(first, player?.profile?.team);
    const opponentDisplay = gameOpponentDisplayName(opponentValue, league);

    return {
      key: `game-${first?.date}-${first?.gameId ?? index}`,
      granularity: "game",
      granularityLabel: "경기별",
      date: first?.date,
      league,
      rating,
      ratingBefore: firstBefore,
      ratingAfter: lastAfter,
      ratingDelta: delta || (firstBefore !== null && lastAfter !== null ? lastAfter - firstBefore : null),
      gameId: first?.gameId,
      opponent: stat?.opponent || first?.opponent,
      opponentDisplay,
      homeAway: gameHomeAway(first?.gameId, stat?.team, stat?.opponent || first?.opponent),
      appearances: group,
      paCount: stat?.battersFaced ?? group.length,
      results: resultValues,
      performance,
      summary: performanceSummaryText(performance),
      modelVersion: last?.modelVersion ?? last?.ratingEffect?.modelVersion,
      statSource: stat?.statSource,
      completeness: stat?.completeness
    };
  });
}

function buildPlateAppearanceEntries(ratings, appearances, player) {
  const ratingByDate = new Map(ratings.map((snapshot) => [String(snapshot.date), snapshot.rating]));
  return appearances.map((appearance, index) => ({
    key: `pa-${appearance.paId ?? index}`,
    granularity: "plateAppearance",
    granularityLabel: "타석별",
    date: appearance.date,
    league: appearance.league || null,
    rating: appearanceRating(appearance) ?? ratingByDate.get(String(appearance.date)),
    ratingBefore: toNumber(appearance.ratingBefore),
    ratingAfter: toNumber(appearance.ratingAfter),
    ratingDelta: appearanceDelta(appearance),
    gameId: appearance.gameId,
    opponent: appearance.opponent,
    opponentDisplay: gameOpponentName(appearance, player?.profile?.team),
    homeAway: gameHomeAway(appearance.gameId, null, appearance.opponent),
    result: normalizePlateAppearanceResult(appearance.result),
    plateAppearanceNumber: appearance.plateAppearanceNumber,
    paId: appearance.paId,
    appearances: [appearance],
    paCount: 1,
    summary: appearance.result || "결과 기록 없음",
    modelVersion: appearance.modelVersion ?? appearance.ratingEffect?.modelVersion
  })).filter((entry) => entry.rating !== null && entry.rating !== undefined);
}

function buildChartEntries(mode, ratings, player) {
  const appearances = sortAppearances(player);
  if (mode === "plateAppearance") return buildPlateAppearanceEntries(ratings, appearances, player);
  return buildGameEntries(ratings, appearances, player)
    .filter((entry) => entry.rating !== null && entry.rating !== undefined)
    .sort((a, b) => String(a.date ?? "").localeCompare(String(b.date ?? "")) || String(a.gameId ?? "").localeCompare(String(b.gameId ?? "")));
}

function chartEntrySummary(entry) {
  if (entry.granularity === "game") {
    const opponentName = entry.opponentDisplay ? gameOpponentDisplayName(entry.opponentDisplay, entry.league) : "";
    const opponent = opponentName ? `상대 ${opponentName}${entry.homeAway ? ` · ${entry.homeAway}` : ""} · ` : "";
    return `${opponent}${entry.summary}`;
  }
  const opponentName = entry.opponentDisplay ? gameOpponentDisplayName(entry.opponentDisplay, entry.league) : "";
  const opponent = opponentName ? `상대 ${opponentName}${entry.homeAway ? ` · ${entry.homeAway}` : ""} · ` : "";
  return `${opponent}${entry.result || "결과 기록 없음"}`;
}

function isSameRating(value, target) {
  const first = toNumber(value);
  const second = toNumber(target);
  return first !== null && second !== null && Math.abs(first - second) < 0.000001;
}

function maximumEntryLabel(entry) {
  if (!entry) return "";
  const detail = entry.granularity === "plateAppearance"
    ? ` · ${entry.plateAppearanceNumber ? `${entry.plateAppearanceNumber}번째 타석` : "타석"}`
    : "";
  return `최대 ${formatDate(entry.date)}${detail} · ${formatRating(entry.rating)}`;
}

function escapeChartHtml(value) {
  return String(value ?? "—").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

function chartDeltaHtml(value, precision = 1) {
  const number = toNumber(value);
  if (number === null || number === 0) return "—";
  const color = number > 0 ? "#236bb5" : "#c23535";
  return `<span style="color:${color};font-weight:700">${formatDiffDelta(number, precision)}</span>`;
}

function chartTooltipHtml(entry, delta) {
  if (!entry) return "";
  const opponentName = entry.opponentDisplay ? gameOpponentDisplayName(entry.opponentDisplay, entry.league) : "상대 정보 없음";
  const gameContext = `${opponentName}${entry.homeAway ? ` · ${entry.homeAway}` : ""}`;
  const lines = entry.granularity === "game"
    ? [
        `vs. ${gameContext}`,
        entry.performance?.kind === "pitching"
          ? `${entry.performance.battersFaced ?? entry.paCount ?? 0}타자 상대`
          : `${entry.paCount ?? 0}타석`,
        `성적 ${entry.summary || "기록 없음"}`,
        ...(entry.results?.length ? [`결과 ${entry.results.slice(0, 6).join(" · ")}${entry.results.length > 6 ? " · …" : ""}`] : []),
        `폼 변화 ${chartDeltaHtml(delta)}`
      ]
    : [
        `vs. ${gameContext}`,
        `${entry.plateAppearanceNumber ? `${entry.plateAppearanceNumber}번째 타석` : "타석 번호 없음"}`,
        `결과 ${entry.result || "—"}`,
        `폼 변화 ${chartDeltaHtml(delta, 2)}`
      ];

  return `<div class="echarts-tooltip-content">
    <span class="echarts-tooltip-kicker">${escapeChartHtml(entry.granularityLabel)}</span>
    <strong>${escapeChartHtml(formatDate(entry.date))} · 폼 ${escapeChartHtml(formatRating(entry.rating))}</strong>
    <div class="echarts-tooltip-lines">${lines.map((line) => `<span>${line.includes("폼 변화") ? line : escapeChartHtml(line)}</span>`).join("")}</div>
  </div>`;
}

function chartInitialTooltipHtml(initial) {
  const rating = toNumber(initial?.rating) ?? 50;
  const lines = initialRatingLines(initial);
  return `<div class="echarts-tooltip-content">
    <span class="echarts-tooltip-kicker">초기값</span>
    <strong>폼 ${escapeChartHtml(formatRating(rating))}</strong>
    <div class="echarts-tooltip-lines">${lines.map((line) => `<span>${escapeChartHtml(line)}</span>`).join("")}</div>
  </div>`;
}

function chartDateFromAxisValue(value) {
  const date = new Date(Number(value));
  if (!Number.isFinite(date.getTime())) return String(value ?? "");
  return formatShortDate(date.toISOString().slice(0, 10));
}

function ratingLeaguePalette(league) {
  const normalized = gameLeagueLabel(league);
  if (normalized === "1군") {
    return { key: "major", label: "1군", fill: "#3c82bf", border: "#245a88", line: "#2f6f9f" };
  }
  if (normalized === "2군") {
    return { key: "minor", label: "2군", fill: "#a66b3f", border: "#704324", line: "#8b5e3c" };
  }
  return { key: "unknown", label: "기타", fill: "#8a9299", border: "#626970", line: "#737b82" };
}

function ratingYAxisOption(scale) {
  return {
    type: "value",
    min: scale.min,
    max: scale.max,
    interval: scale.interval,
    axisLine: { show: false },
    axisTick: { show: false, customValues: scale.labels },
    axisLabel: {
      color: "#727980",
      fontSize: 11,
      customValues: scale.labels,
      formatter: (value) => {
        const number = Number(value);
        if (!Number.isFinite(number)) return "";
        const tick = Math.round(number / scale.interval) * scale.interval;
        return Math.abs(number - tick) < 0.000001 ? String(Number(tick.toFixed(2))) : "";
      }
    },
    splitLine: { lineStyle: { color: "#e1e4e7", width: 1 } }
  };
}

function RatingChart({ ratings, player }) {
  const [viewMode, setViewMode] = useState("game");
  const [showAllGames, setShowAllGames] = useState(true);
  const [selectedDate, setSelectedDate] = useState(null);
  const entries = useMemo(() => buildChartEntries(viewMode, ratings, player), [viewMode, ratings, player]);
  const initialRating = toNumber(player?.initialRating?.rating) ?? 50;
  const selectedAppearances = useMemo(() => selectedDate
    ? sortAppearances(player).filter((appearance) => appearance.date === selectedDate)
    : [], [player, selectedDate]);
  const selectedAppearanceRatings = selectedAppearances
    .map((appearance) => toNumber(appearance.ratingAfter) ?? toNumber(appearance.ratingBefore))
    .filter((value) => value !== null);
  const selectedMaximumRating = selectedAppearanceRatings.length ? Math.max(...selectedAppearanceRatings) : null;
  const chartRef = useRef(null);
  const chartInstanceRef = useRef(null);
  const chartOptionRef = useRef({});
  const chartAxisUpdaterRef = useRef(null);

  const isZoomable = viewMode === "game";
  const timelineInfo = useMemo(() => {
    const dayMilliseconds = 24 * 60 * 60 * 1000;
    const times = entries.map((entry) => Date.parse(`${entry.date}T00:00:00`));
    const validTimes = times.filter(Number.isFinite);
    const useTimeScale = isZoomable && validTimes.length === entries.length && validTimes.length > 1;
    const earliest = validTimes.length ? Math.min(...validTimes) : 0;
    const latest = validTimes.length ? Math.max(...validTimes) : 0;
    const baselineTime = earliest - dayMilliseconds;
    const recentStartTime = Math.max(earliest, latest - 30 * dayMilliseconds);
    const recentStartIndexCandidate = times.findIndex((time) => Number.isFinite(time) && time >= recentStartTime);
    const recentStartIndex = recentStartIndexCandidate >= 0
      ? recentStartIndexCandidate
      : Math.max(0, entries.length - Math.min(entries.length, 30));

    // Place the initial rating one appearance before the first record.
    const plateAppearanceBaselineGap = 1;
    const plateAppearanceXValues = entries.map((_, index) => index + plateAppearanceBaselineGap);
    const plateAppearanceMaxValue = plateAppearanceBaselineGap + entries.length;
    const recentPlateAppearanceStartValue = entries.length > 100
      ? plateAppearanceBaselineGap + entries.length - 100
      : 0;
    const fullRange = useTimeScale
      ? latest - baselineTime
      : entries.length;
    const minimumZoomSpan = useTimeScale
      ? Math.min(30 * dayMilliseconds, Math.max(fullRange, 1))
      : isZoomable
        ? Math.min(30, Math.max(fullRange, 1))
        : Math.min(100, Math.max(entries.length, 1));

    return {
      times,
      useTimeScale,
      earliest,
      latest,
      baselineTime,
      recentStartTime,
      recentStartIndex,
      plateAppearanceXValues,
      plateAppearanceBaselineGap,
      plateAppearanceMaxValue,
      recentPlateAppearanceStartValue,
      minimumZoomSpan
    };
  }, [entries, isZoomable]);

  const values = entries.map((entry) => entry.rating);
  const axisScale = useMemo(() => ratingAxisScale([initialRating, ...entries.map((entry) => entry.rating)]), [entries, initialRating]);
  const axisMin = axisScale.min;
  const axisMax = axisScale.max;
  const maximumRating = entries.length ? Math.max(...values) : null;
  const maximumIndex = entries.reduce((lastIndex, entry, index) => (isSameRating(entry.rating, maximumRating) ? index : lastIndex), -1);
  const maximumEntry = maximumIndex >= 0 ? entries[maximumIndex] : null;

  const chartOption = useMemo(() => {
    if (!entries.length) return {};

    const xValues = timelineInfo.useTimeScale
      ? timelineInfo.times
      : isZoomable
        ? entries.map((_, index) => index + 1)
        : timelineInfo.plateAppearanceXValues;
    const baselineX = timelineInfo.useTimeScale ? timelineInfo.baselineTime : 0;
    const chartData = entries.map((entry, index) => {
      const maximum = isSameRating(entry.rating, maximumRating);
      const palette = ratingLeaguePalette(entry.league);
      return {
        value: [xValues[index], entry.rating],
        entryIndex: index,
        itemStyle: {
          color: palette.fill,
          borderColor: palette.border,
          borderWidth: maximum ? 2.8 : 1.6
        }
      };
    });
    const initialPalette = ratingLeaguePalette(entries[0].league);
    const lineSeries = [{
      type: "line",
      name: "시작 폼",
      data: [{ value: [baselineX, initialRating], isBaseline: true }, [xValues[0], entries[0].rating]],
      showSymbol: true,
      symbol: "circle",
      symbolSize: (_, params) => params.dataIndex === 0 ? 8 : 0,
      silent: false,
      emphasis: { disabled: true },
      itemStyle: { color: initialPalette.fill, borderColor: initialPalette.border, borderWidth: 1.6 },
      lineStyle: { color: initialPalette.line, width: 2.5 },
      z: 3
    }];
    if (entries.length > 1) {
      const addLeagueRun = (startEdge, endPoint, palette, runIndex) => {
        const data = [];
        for (let index = startEdge - 1; index <= endPoint; index += 1) {
          data.push([xValues[index], entries[index].rating]);
        }
        lineSeries.push({
          type: "line",
          name: `${palette.label} 폼 구간 ${runIndex + 1}`,
          data,
          showSymbol: false,
          connectNulls: false,
          smooth: false,
          silent: true,
          tooltip: { show: false },
          lineStyle: { color: palette.line, width: 2.5 },
          z: 3
        });
      };
      let runStartEdge = 1;
      let runPalette = ratingLeaguePalette(entries[1].league);
      let runIndex = 0;
      for (let edgeIndex = 2; edgeIndex < entries.length; edgeIndex += 1) {
        const nextPalette = ratingLeaguePalette(entries[edgeIndex].league);
        if (nextPalette.key !== runPalette.key) {
          addLeagueRun(runStartEdge, edgeIndex - 1, runPalette, runIndex);
          runStartEdge = edgeIndex;
          runPalette = nextPalette;
          runIndex += 1;
        }
      }
      addLeagueRun(runStartEdge, entries.length - 1, runPalette, runIndex);
    }

    const startValue = showAllGames
      ? (isZoomable ? (timelineInfo.useTimeScale ? timelineInfo.baselineTime : 0) : 0)
      : (isZoomable
        ? (timelineInfo.useTimeScale ? timelineInfo.recentStartTime : timelineInfo.recentStartIndex + 1)
        : timelineInfo.recentPlateAppearanceStartValue);
    const endValue = isZoomable
      ? (timelineInfo.useTimeScale ? timelineInfo.latest : entries.length)
      : timelineInfo.plateAppearanceMaxValue;
    const deltaForIndex = (index) => {
      const entry = entries[index];
      const prior = index > 0 ? entries[index - 1] : null;
      return entry?.ratingDelta ?? (entry && prior ? entry.rating - prior.rating : null);
    };

    return {
      animation: false,
      // containLabel already reserves the space needed by the current axis labels.
      grid: { top: 14, bottom: 42, containLabel: true },
      media: [
        { query: { maxWidth: 680 }, option: { grid: { left: 4, right: 12, bottom: 32 } } },
        { option: { grid: { left: 38, right: 16, bottom: 42 } } }
      ],
      tooltip: {
        trigger: "axis",
        axisPointer: {
          type: "line",
          snap: true,
          lineStyle: { color: "#b28a59", type: "dashed", width: 1.5 }
        },
        confine: true,
        renderMode: "html",
        className: "echarts-chart-tooltip",
        backgroundColor: "rgba(255, 255, 255, 0.98)",
        borderColor: "#b28a59",
        borderWidth: 1,
        padding: [10, 11],
        textStyle: { color: "#2f3133", fontFamily: "Arial, Noto Sans KR, Malgun Gothic, sans-serif", fontSize: 11 },
        formatter: (params) => {
          const items = Array.isArray(params) ? params : [params];
          if (items.some((candidate) => candidate?.data?.isBaseline)) {
            return chartInitialTooltipHtml(player?.initialRating);
          }
          const item = items.find((candidate) => candidate?.seriesName === "폼" && candidate?.data?.entryIndex !== undefined)
            ?? items.find((candidate) => candidate?.data?.entryIndex !== undefined)
            ?? items[0];
          const index = Number(item?.data?.entryIndex);
          return Number.isInteger(index) && entries[index]
            ? chartTooltipHtml(entries[index], deltaForIndex(index))
            : "";
        }
      },
      xAxis: {
        type: timelineInfo.useTimeScale ? "time" : isZoomable ? "category" : "value",
        boundaryGap: false,
        min: isZoomable ? undefined : 0,
        max: isZoomable ? undefined : timelineInfo.plateAppearanceMaxValue,
        data: timelineInfo.useTimeScale || !isZoomable ? undefined : ["시작", ...entries.map((entry) => entry.date)],
        axisLine: { lineStyle: { color: "#c9ced2" } },
        axisTick: { alignWithLabel: true, lineStyle: { color: "#c9ced2" } },
        axisLabel: {
          color: "#727980",
          fontSize: 10,
          hideOverlap: true,
          formatter: timelineInfo.useTimeScale
            ? chartDateFromAxisValue
            : isZoomable
              ? (value) => value === "시작" ? value : formatShortDate(value)
              : (value) => {
                  const numericValue = Number(value);
                  if (!Number.isFinite(numericValue) || !entries.length) return "";
                  if (numericValue === 0) return "시작";
                  if (numericValue < timelineInfo.plateAppearanceBaselineGap) return "";
                  const entryIndex = Math.min(entries.length - 1, Math.max(0, Math.floor(numericValue - timelineInfo.plateAppearanceBaselineGap)));
                  return formatShortDate(entries[entryIndex]?.date);
                }
        },
        splitLine: { show: false }
      },
      yAxis: ratingYAxisOption(axisScale),
      dataZoom: entries.length > 1 ? [
        {
          type: "inside",
          xAxisIndex: [0],
          filterMode: "none",
          startValue,
          endValue,
          minValueSpan: timelineInfo.minimumZoomSpan,
          zoomOnMouseWheel: false,
          moveOnMouseMove: false,
          moveOnMouseWheel: false,
          preventDefaultMouseMove: false
        },
        {
          type: "slider",
          xAxisIndex: [0],
          filterMode: "none",
          startValue,
          endValue,
          minValueSpan: timelineInfo.minimumZoomSpan,
          height: 12,
          bottom: 8,
          showDetail: false,
          showDataShadow: false,
          brushSelect: false,
          borderColor: "#c9ced2",
          backgroundColor: "#f3f4f5",
          fillerColor: "#d8c09c",
          handleSize: "90%",
          handleStyle: { color: "#8b623d", borderColor: "#6f4c2f", borderWidth: 1 },
          moveHandleSize: 0
        }
      ] : [],
      series: [...lineSeries, {
        type: "line",
        name: "폼",
        data: chartData,
        showSymbol: true,
        symbol: "circle",
        symbolSize: 8,
        cursor: "pointer",
        connectNulls: false,
        smooth: false,
        lineStyle: { color: "rgba(0, 0, 0, 0)", opacity: 0, width: 0 },
        // Hover emphasis on the points blurred the separate league-colored line series.
        // Keep the axis tooltip, but do not visually alter the chart on point hover.
        emphasis: { disabled: true },
        z: 4,
        markArea: {
          silent: true,
          label: { show: false },
          data: ratingBandAreas(axisMin, axisMax)
        },
        markLine: maximumEntry ? {
          silent: true,
          symbol: ["none", "none"],
          lineStyle: { color: "#a77a25", type: "dashed", width: 1.5 },
          label: {
            show: true,
            position: "insideEndTop",
            color: "#765619",
            fontSize: 10,
            fontWeight: "bold",
            backgroundColor: "rgba(255, 255, 255, 0.84)",
            padding: [2, 4],
            formatter: maximumEntryLabel(maximumEntry)
          },
          data: [{ yAxis: maximumRating }]
        } : undefined
      }]
    };
  }, [axisMax, axisMin, axisScale, entries, initialRating, isZoomable, maximumRating, player?.initialRating, showAllGames, timelineInfo]);

  useEffect(() => {
    const element = chartRef.current;
    if (!element || !entries.length) return undefined;

    let disposed = false;
    let chart = null;
    let cleanupChart = () => {};

    import("./echarts.js")
      .then(({ default: echarts }) => {
        if (disposed) return;

        // ECharts 6.1.0 has a Canvas dirty-rect repaint regression when an
        // axis tooltip pointer moves over a line chart. Keep the axis pointer
        // and disable only the faulty partial-repaint optimization so hover
        // cannot leave white artifacts over the graph.
        chart = echarts.init(element, null, { renderer: "canvas", useDirtyRect: false });
        chartInstanceRef.current = chart;
        chart.setOption(chartOptionRef.current, true);
        const chartPoints = [
          { x: timelineInfo.useTimeScale ? timelineInfo.baselineTime : 0, rating: initialRating },
          ...entries.map((entry, index) => ({
            x: timelineInfo.useTimeScale ? timelineInfo.times[index]
              : isZoomable ? index + 1 : timelineInfo.plateAppearanceXValues[index],
            rating: entry.rating
          }))
        ];
        const fitVisibleYAxis = () => {
          const currentOption = chart.getOption();
          const zoom = currentOption.dataZoom?.[0];
          const start = Number(zoom?.startValue);
          const end = Number(zoom?.endValue);
          const hasRange = zoom?.startValue != null && zoom?.endValue != null
            && Number.isFinite(start) && Number.isFinite(end);
          const visibleRatings = hasRange
            ? visibleLineRatings(chartPoints, start, end)
            : [];
          const scale = ratingAxisScale(visibleRatings.length ? visibleRatings : chartPoints.map((point) => point.rating));
          const currentAxis = currentOption.yAxis?.[0];
          if (Math.abs(Number(currentAxis?.min) - scale.min) < 0.000001
            && Math.abs(Number(currentAxis?.max) - scale.max) < 0.000001
            && Number(currentAxis?.interval) === scale.interval) return;
          chart.setOption({ yAxis: ratingYAxisOption(scale) }, { silent: true });
        };
        chartAxisUpdaterRef.current = fitVisibleYAxis;
        chart.on("datazoom", fitVisibleYAxis);
        fitVisibleYAxis();
        chart.getZr().on("click", (event) => {
          const grid = chart.getModel().getComponent("grid")?.coordinateSystem?.getRect();
          if (!grid || event.offsetX < grid.x || event.offsetX > grid.x + grid.width) return;
          if (event.offsetY < grid.y || event.offsetY > grid.y + grid.height + 28) return;

          const axisValue = chart.convertFromPixel({ xAxisIndex: 0 }, event.offsetX);
          if (timelineInfo.useTimeScale) {
            if (Number(axisValue) < (timelineInfo.baselineTime + timelineInfo.times[0]) / 2) return;
            const nearest = entries.reduce((best, entry) => {
              const distance = Math.abs(Date.parse(`${entry.date}T00:00:00`) - Number(axisValue));
              return distance < best.distance ? { date: entry.date, distance } : best;
            }, { date: null, distance: Number.POSITIVE_INFINITY });
            if (nearest.date) setSelectedDate(nearest.date);
          } else {
            if (!isZoomable && Number(axisValue) < timelineInfo.plateAppearanceBaselineGap / 2) return;
            const index = entries.findIndex((entry) => entry.date === axisValue);
            const nearestIndex = index >= 0 ? index : isZoomable
              ? Math.round(Number(axisValue)) - 1
              : Math.round(Number(axisValue) - timelineInfo.plateAppearanceBaselineGap);
            if (entries[nearestIndex]?.date) setSelectedDate(entries[nearestIndex].date);
          }
        });

        const resize = () => chart.resize();
        let observer = null;
        if (typeof ResizeObserver === "function") {
          observer = new ResizeObserver(resize);
          observer.observe(element);
        } else {
          window.addEventListener("resize", resize);
        }

        cleanupChart = () => {
          observer?.disconnect();
          if (!observer) window.removeEventListener("resize", resize);
          chart.off("datazoom", fitVisibleYAxis);
          chart.dispose();
          if (chartInstanceRef.current === chart) chartInstanceRef.current = null;
          if (chartAxisUpdaterRef.current === fitVisibleYAxis) chartAxisUpdaterRef.current = null;
        };
      })
      .catch((error) => {
        if (!disposed) console.error("Failed to load the rating chart.", error);
      });

    return () => {
      disposed = true;
      cleanupChart();
    };
  }, [entries, initialRating, isZoomable, timelineInfo, viewMode]);

  useEffect(() => {
    chartOptionRef.current = chartOption;
    const chart = chartInstanceRef.current;
    if (chart) {
      chart.setOption(chartOption, true);
      chartAxisUpdaterRef.current?.();
    }
  }, [chartOption]);

  return (
    <>
      <div className="detail-card-header rating-chart-header">
        <div className="rating-chart-title-group">
          <h3 id="rating-chart-title">폼 변화</h3>
          <div className="chart-league-legend" aria-label="그래프 색상 구분">
            <span><i className="chart-league-dot is-major" />1군</span>
            <span><i className="chart-league-dot is-minor" />2군</span>
          </div>
        </div>
        <div className="chart-toolbar">
          <div className="chart-mode-control" role="group" aria-label="폼 표시 단위">
            {CHART_MODES.map(([mode, label]) => (
              <button className={viewMode === mode ? "is-active" : ""} key={mode} type="button" onClick={() => setViewMode(mode)}>{label}</button>
            ))}
          </div>
          <div className="chart-zoom-control" role="group" aria-label="표시 기간">
            <button className={!showAllGames ? "is-active" : ""} type="button" onClick={() => setShowAllGames(false)}>{isZoomable ? "최근 1개월" : "최근 100타석"}</button>
            <button className={showAllGames ? "is-active" : ""} type="button" onClick={() => setShowAllGames(true)}>전체</button>
          </div>
        </div>
      </div>
      <div className="chart-shell">
      {entries.length ? (
        <div className="chart-scroller">
          <div className="chart-stage">
            <div
              className="rating-chart"
              ref={chartRef}
              role="img"
              aria-label={`${CHART_MODES.find(([mode]) => mode === viewMode)?.[1] ?? "경기별"} 폼 변화 그래프`}
            />
          </div>
        </div>
      ) : (
        <LoadingState>{CHART_MODES.find(([mode]) => mode === viewMode)?.[1] ?? "선택한"} 기록이 없습니다.</LoadingState>
      )}
      </div>
      <p className="chart-selection-hint">그래프에서 날짜를 클릭하면 해당 날짜의 타석 기록을 볼 수 있습니다.</p>
      {selectedDate && (
        <div className="chart-date-appearances">
          <div className="chart-date-appearances-header">
            <h4>{formatDate(selectedDate)} {isPitcherPlayer(player) ? "상대 타석" : "타석"} 기록 <span>{selectedAppearances.length}건</span></h4>
            <button type="button" onClick={() => setSelectedDate(null)} aria-label="선택한 날짜 닫기">닫기</button>
          </div>
          <PlateAppearanceTable appearances={selectedAppearances} maximumRating={selectedMaximumRating} player={player} />
        </div>
      )}
    </>
  );
}

function performanceColumns(player) {
  return isPitcherPlayer(player)
    ? [
        ["이닝", "innings"],
        ["피안타", "hitsAllowed"],
        ["피홈런", "homeRunsAllowed"],
        ["볼넷", "walks"],
        ["삼진", "strikeouts"]
      ]
    : [
        ["타석", "plateAppearances"],
        ["타수", "atBats"],
        ["안타", "hits"],
        ["홈런", "homeRuns"],
        ["볼넷", "walks"],
        ["삼진", "strikeouts"]
      ];
}

function formatPerformanceValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "string") return value;
  const number = toNumber(value);
  return number === null ? "—" : Number.isInteger(number) ? String(number) : number.toFixed(1);
}

function GameContextCell({ entry, player }) {
  if (!entry?.gameId && !entry?.opponent) return <span>—</span>;
  const context = gameContextText(entry, player);
  return (
    <span className="game-context">
      <strong>vs. {context.opponent}</strong>
      {context.homeAway && <span>{context.homeAway}</span>}
    </span>
  );
}

function PlayerRecordDisclosure({ title, note, children, preview, hasMore = false, className = "" }) {
  const [isOpen, setIsOpen] = useState(false);
  const hasPreview = preview !== undefined;
  const classes = ["detail-card", "detail-disclosure", className].filter(Boolean).join(" ");

  if (hasPreview) {
    return (
      <section className={`${classes} detail-record-preview`}>
        <div className="detail-disclosure-summary is-static">
          <span className="detail-disclosure-title" role="heading" aria-level="3">{title}</span>
          <span className="detail-disclosure-note">{note}</span>
        </div>
        <div className="detail-disclosure-body">{isOpen ? children : preview}</div>
        {hasMore ? (
          <div className="detail-disclosure-actions">
            <button type="button" onClick={() => setIsOpen((current) => !current)}>
              {isOpen ? "최근 10개만 보기" : "전체 보기"}
            </button>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <details
      className={classes}
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
    >
      <summary className="detail-disclosure-summary">
        <span className="detail-disclosure-title" role="heading" aria-level="3">{title}</span>
        <span className="detail-disclosure-note">{note}</span>
      </summary>
      {isOpen ? <div className="detail-disclosure-body">{children}</div> : null}
    </details>
  );
}

function RatingHistoryTable({ rows, maximumRating, columns, isPitcher, player }) {
  return (
    <div className="data-table-scroller">
      <table className="detail-table">
        <thead>
          <tr>
            <th scope="col" rowSpan="2">날짜</th>
            <th scope="col" rowSpan="2">리그</th>
            <th scope="col" rowSpan="2">경기</th>
            <th scope="col" rowSpan="2">폼</th>
            <th scope="col" rowSpan="2">변화</th>
            <th scope="col" colSpan={columns.length}>{isPitcher ? "투구 성적" : "타격 성적"}</th>
          </tr>
          <tr>{columns.map(([label]) => <th scope="col" key={label}>{label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length ? rows.map((row) => {
            const isMaximum = isSameRating(row.rating, maximumRating);
            return (
              <tr className={isMaximum ? "rating-history-max-row" : ""} key={row.key}>
                <td>{formatDate(row.date)}</td>
                <td className={recordLeagueCellClassName(row.league)}><span className="record-league">{gameLeagueLabel(row.league)}</span></td>
                <td><GameContextCell entry={row} player={player} /></td>
                <td className={`${ratingBand(row.rating)}${isMaximum ? " rating-history-max-rating" : ""}`}>{formatRating(row.rating)}</td>
                <td><Delta value={row.ratingDelta} /></td>
                {columns.map(([, key]) => <td key={key}>{formatPerformanceValue(row.performance?.[key])}</td>)}
              </tr>
            );
          }) : <tr><td colSpan={columns.length + 5}>표시할 경기 기록이 없습니다.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function RatingHistory({ ratings, player }) {
  const gameEntries = useMemo(() => buildGameEntries(ratings, sortAppearances(player), player), [ratings, player]);
  const rows = gameEntries.length
    ? gameEntries.slice().reverse()
    : ratings.filter((snapshot) => snapshot.modelVersion !== OPENING_PREVIEW_MODEL).map((snapshot, index, snapshots) => ({
      key: `snapshot-${snapshot.date}-${index}`,
      date: snapshot.date,
      league: snapshot.league || null,
      gameId: null,
      rating: snapshot.rating,
      ratingDelta: toNumber(snapshot.ratingDelta) ?? (index > 0 ? snapshot.rating - snapshots[index - 1].rating : null),
      summary: "경기별 원자료 없음",
      modelVersion: snapshot.modelVersion,
      performance: null
    })).reverse();
  const rowRatings = rows.map((row) => toNumber(row.rating)).filter((value) => value !== null);
  const maximumRating = rowRatings.length ? Math.max(...rowRatings) : null;
  const columns = performanceColumns(player);
  const isPitcher = isPitcherPlayer(player);
  const note = rows.length > 10 ? `최근 10개 표시 · 전체 ${rows.length}경기` : rows.length ? `${rows.length}경기` : "기록 없음";
  const tableProps = { maximumRating, columns, isPitcher, player };

  return (
    <PlayerRecordDisclosure
      title="경기 기록"
      note={note}
      preview={<RatingHistoryTable {...tableProps} rows={rows.slice(0, 10)} />}
      hasMore={rows.length > 10}
    >
      <RatingHistoryTable {...tableProps} rows={rows} />
    </PlayerRecordDisclosure>
  );
}

function PlateAppearanceTable({ appearances, maximumRating, player }) {
  const displayAppearances = appearances.map((appearance) => ({
    ...appearance,
    result: normalizePlateAppearanceResult(appearance.result)
  }));

  return (
    <div className="data-table-scroller">
      <table className="detail-table">
        <thead><tr><th scope="col">날짜</th><th scope="col">리그</th><th scope="col">경기</th><th scope="col">상대 선수</th><th scope="col">타순</th><th scope="col">타석 번호</th><th scope="col">결과</th><th scope="col">폼 전후</th><th scope="col">변화</th></tr></thead>
        <tbody>
          {displayAppearances.length ? displayAppearances.map((appearance) => {
            const before = toNumber(appearance.ratingBefore);
            const after = toNumber(appearance.ratingAfter);
            const ratingValue = after ?? before;
            const isMaximum = isSameRating(ratingValue, maximumRating);
            const effect = appearance.ratingEffect?.ratingDelta ?? appearance.ratingDelta ?? (before !== null && after !== null ? after - before : null);
            return (
              <tr className={isMaximum ? "rating-history-max-row" : ""} key={appearance.paId}>
                <td>{formatDate(appearance.date)}</td>
                <td className={recordLeagueCellClassName(appearance.league)}><span className="record-league">{gameLeagueLabel(appearance.league)}</span></td>
                <td><GameContextCell entry={appearance} player={player} /></td>
                <OpponentPlayerCell appearance={appearance} />
                <td>{appearance.battingOrder || "—"}번</td>
                <td>{appearance.plateAppearanceNumber || "—"}</td>
                <td>{appearance.result || "—"}</td>
                <td className={`${ratingBand(ratingValue)}${isMaximum ? " rating-history-max-rating" : ""}`}>{before !== null && after !== null ? `${formatRating(before)} → ${formatRating(after)}` : "—"}</td>
                <td><Delta value={effect} precision={2} /></td>
              </tr>
            );
          }) : <tr><td colSpan="9">표시할 타석 기록이 없습니다.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function OpponentPlayerCell({ appearance }) {
  const name = opponentPlayerNameForAppearance(appearance);
  const playerId = opponentPlayerIdForAppearance(appearance);
  const href = playerId ? playerPageHref({ playerId }) : null;

  return (
    <td>
      {name ? (href ? <a className="player-link opponent-player-link" href={href}>{name}</a> : name) : "—"}
    </td>
  );
}

function PlateAppearances({ player }) {
  const appearances = [...(player.plateAppearances ?? [])].sort((a, b) => {
    const dateOrder = String(b.date ?? "").localeCompare(String(a.date ?? ""));
    if (dateOrder) return dateOrder;

    const gameOrder = String(b.gameId ?? "").localeCompare(String(a.gameId ?? ""));
    if (gameOrder) return gameOrder;

    const plateA = toNumber(a.plateAppearanceNumber) ?? 0;
    const plateB = toNumber(b.plateAppearanceNumber) ?? 0;
    return plateB - plateA || String(b.paId ?? "").localeCompare(String(a.paId ?? ""));
  });
  const appearanceRatings = appearances.map((appearance) => toNumber(appearance.ratingAfter) ?? toNumber(appearance.ratingBefore)).filter((value) => value !== null);
  const maximumRating = appearanceRatings.length ? Math.max(...appearanceRatings) : null;
  const title = isPitcherPlayer(player) ? "상대 타석 기록" : "타석 기록";
  const note = appearances.length > 10 ? `최근 10개 표시 · 전체 ${appearances.length}건` : appearances.length ? `${appearances.length}건` : "기록 없음";
  return (
    <PlayerRecordDisclosure
      title={title}
      note={note}
      preview={<PlateAppearanceTable appearances={appearances.slice(0, 10)} maximumRating={maximumRating} player={player} />}
      hasMore={appearances.length > 10}
    >
      <PlateAppearanceTable appearances={appearances} maximumRating={maximumRating} player={player} />
    </PlayerRecordDisclosure>
  );
}

function PlayerRatingChart({ ratings, player }) {
  return (
    <section className="detail-card rating-chart-card" aria-labelledby="rating-chart-title">
      <RatingChart ratings={ratings} player={player} />
    </section>
  );
}

const ROSTER_EVENT_LABELS = {
  call_up: "1군 등록",
  demotion: "1군 말소",
  registration: "등록",
  reinstatement: "복귀 등록",
  return: "복귀",
  return_from_rehab: "재활 복귀",
  injury_list: "부상자 명단",
  rehab_list: "치료·재활 명단",
  foreign_player_rehab: "외국인 재활 명단",
  trade: "이적",
  leave: "말소·이동",
  military_hold: "군 보류"
};

function rosterEventsFor(player) {
  const events = player?.rosterEvents ?? player?.rosterHistory ?? player?.registrationHistory ?? [];
  if (!Array.isArray(events)) return [];
  return events.slice().sort((a, b) => {
    const dateOrder = String(b.eventDate ?? b.date ?? "").localeCompare(String(a.eventDate ?? a.date ?? ""));
    if (dateOrder) return dateOrder;
    return String(b.eventId ?? b.id ?? "").localeCompare(String(a.eventId ?? a.id ?? ""));
  });
}

function rosterEventLabel(event) {
  const normalized = String(event?.eventTypeNormalized ?? event?.eventType ?? event?.type ?? "")
    .trim()
    .toLowerCase();
  return ROSTER_EVENT_LABELS[normalized]
    ?? event?.eventTypeRaw
    ?? event?.eventType
    ?? event?.type
    ?? "상태 변경";
}

function rosterComparisonKey(value) {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, "");
}

function rosterTeamLabel(value) {
  const raw = String(value ?? "").trim().replace(/^team:/i, "");
  return raw ? fullTeamName(raw) : null;
}

function rosterLeagueLabel(value) {
  const normalized = rosterComparisonKey(value);
  if (!normalized) return null;
  if (["major", "1군", "kbo", "kbo리그"].includes(normalized)) return "1군";
  if (["futures", "2군", "퓨처스리그", "퓨쳐스리그"].includes(normalized)) return "2군";
  if (["residual", "잔류군"].includes(normalized)) return "잔류군";
  if (["released", "말소", "소속말소"].includes(normalized)) return "말소";
  return String(value ?? "").trim() || null;
}

function rosterLeagueTransition(fromValue, toValue) {
  const from = rosterLeagueLabel(fromValue);
  const to = rosterLeagueLabel(toValue);
  if (!to) return null;
  if (!from) return `None → ${to}`;
  if (rosterComparisonKey(from) === rosterComparisonKey(to)) return null;
  return `${from} → ${to}`;
}

function rosterTransition(fromValue, toValue, formatter) {
  const from = formatter(fromValue);
  const to = formatter(toValue);
  if (!from || !to || rosterComparisonKey(from) === rosterComparisonKey(to)) return null;
  return `${from} → ${to}`;
}

function rosterEventMovement(event) {
  const teamMovement = rosterTransition(
    event?.fromTeamName ?? event?.fromTeamCode ?? event?.fromTeamId ?? event?.from_team_id,
    event?.toTeamName ?? event?.toTeamCode ?? event?.toTeamId ?? event?.to_team_id,
    rosterTeamLabel
  );
  const leagueMovement = rosterLeagueTransition(event?.fromLeague, event?.toLeague);
  return [teamMovement, leagueMovement].filter(Boolean).join(" · ") || "—";
}

function isOfficialRosterEvent(event) {
  const origin = String(event?.eventOrigin ?? event?.origin ?? "").trim().toLowerCase();
  if (origin) return origin === "official";
  return event?.confirmed === true || event?.confirmed === 1 || event?.confirmed === "1";
}

function RosterHistory({ player }) {
  const events = rosterEventsFor(player);
  const currentMedicalStatus = medicalStatusText(player);
  const hasRosterEventData = [player?.rosterEvents, player?.rosterHistory, player?.registrationHistory]
    .some((value) => Array.isArray(value));
  const note = events.length ? `${events.length}건` : hasRosterEventData ? "이력 없음" : "기록 연결 대기";

  return (
    <section className="detail-card detail-disclosure roster-history-disclosure" aria-labelledby="roster-history-title">
      <div className="detail-disclosure-summary is-static roster-history-summary">
        <span className="detail-disclosure-title" id="roster-history-title">등록·말소·부상 기록</span>
        <span className="detail-disclosure-note">{note}</span>
      </div>
      <div className="detail-disclosure-body">
      {events.length ? (
        <div className="data-table-scroller">
          <table className="detail-table roster-history-table">
            <thead>
              <tr>
                <th scope="col">날짜</th>
                <th scope="col">구분</th>
                <th scope="col">이동 정보</th>
                <th scope="col">메모</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event, index) => (
                <tr
                  className={`roster-event-row ${isOfficialRosterEvent(event) ? "roster-event-row--official" : "roster-event-row--estimated"}`}
                  key={event.eventId ?? event.id ?? `${event.eventDate ?? event.date ?? "event"}-${index}`}
                >
                  <td>{formatDate(event.eventDate ?? event.date)}</td>
                  <td>{rosterEventLabel(event)}</td>
                  <td>{rosterEventMovement(event)}</td>
                  <td>{event.note ?? event.noteRaw ?? event.medicalNote ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="record-empty">
          {currentMedicalStatus
            ? `현재 상태: ${currentMedicalStatus}`
            : hasRosterEventData
              ? "등록·말소·부상 이력이 없습니다."
              : "등록·말소·부상 이력은 백엔드 API의 rosterEvents 연결 후 표시됩니다."}
        </p>
      )}
      </div>
    </section>
  );
}

function signed(value) {
  return Number.isFinite(value) ? (value > 0 ? "+" : "") + value.toFixed(1) : "—";
}

function PlayerMetrics({ ratings }) {
  const latest = ratings.at(-1);
  if (!latest || latest.modelVersion === OPENING_PREVIEW_MODEL) return null;
  const season = ratings.filter(r => r.modelVersion !== OPENING_PREVIEW_MODEL);
  const values = season.map(r => r.rating);
  const cutoff = Date.parse(latest.date) - 30 * 86400000;
  const base = ratings.findLast(r => Date.parse(r.date) <= cutoff);
  return <dl className="metrics">
    <div><dt>시즌 첫 기록</dt><dd>{formatRating(values[0])}</dd></div>
    <div><dt>시즌 최고</dt><dd>{formatRating(Math.max(...values))}</dd></div>
    <div><dt>시즌 최저</dt><dd>{formatRating(Math.min(...values))}</dd></div>
    <div title="마지막 기록일과 30일 전의 폼 차이"><dt>최근 30일</dt><dd>{signed(latest.rating - base?.rating)}</dd></div>
  </dl>;
}

function OpponentSummary({ ratings, player }) {
  const groups = new Map();
  for (const game of buildGameEntries(ratings, sortAppearances(player), player)) {
    if (!game.opponentDisplay || game.opponentDisplay === "—") continue;
    const label = game.opponentDisplay;
    const row = groups.get(label) ?? { games: 0, delta: 0, complete: true };
    row.games++;
    const delta = game.ratingDelta ?? (game.appearances.length && game.appearances.every(a => appearanceDelta(a) !== null) ? 0 : null);
    if (Number.isFinite(delta)) row.delta += delta;
    else row.complete = false;
    groups.set(label, row);
  }
  if (!groups.size) return null;
  return <PlayerRecordDisclosure title="상대 구단별 기록" note="경기 수 · 폼 변동 합계">
    <table className="other-table"><thead><tr><th>상대</th><th>경기</th><th>폼 변동</th></tr></thead>
      <tbody>{[...groups].sort((a,b) => b[1].games - a[1].games).map(([name, row]) =>
        <tr key={name}><th>{name}</th><td>{row.games}</td><td>{row.complete ? signed(row.delta) : "—"}</td></tr>)}</tbody>
    </table></PlayerRecordDisclosure>;
}

function PlayerPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const playerId = new URLSearchParams(window.location.search).get("player_id") || DEFAULT_PLAYER_ID;

  useEffect(() => {
    let cancelled = false;
    fetchPlayerDetail(playerId)
      .then((nextData) => { if (!cancelled) setData(nextData); })
      .catch((nextError) => { if (!cancelled) setError(nextError); });
    return () => { cancelled = true; };
  }, [playerId]);

  const player = data?.player;
  useEffect(() => {
    document.title = player?.displayName ? `${player.displayName}의 폼` : "오늘의 폼";
    return () => { document.title = "오늘의 폼"; };
  }, [player?.displayName]);
  const ratings = player ? sortRatings(player) : [];
  return (
    <div className="page-shell">
      <PageHeader />
      <main className="page-content player-page-content">
        {error ? <LoadError>data/player_detail.json 파일과 데이터 접근 경로를 확인해 주세요.</LoadError> : player ? (
          <>
            <PlayerProfile player={player} ratings={ratings} />
            <PlayerMetrics ratings={ratings} />
            <PlayerRatingChart ratings={ratings} player={player} />
            <RatingHistory ratings={ratings} player={player} />
            <OpponentSummary ratings={ratings} player={player} />
            <RosterHistory player={player} />
            <PlateAppearances player={player} />
          </>
        ) : data ? <EmptyDataState title="이 시즌의 선수 기록이 없습니다." /> : <LoadingState>선수 데이터를 불러오는 중입니다.</LoadingState>}
      </main>
      <SiteFooter />
    </div>
  );
}

function App() {
  if (isPagePath("player")) return <PlayerPage />;
  if (isPagePath("team")) return <TeamPage />;
  if (isPagePath("diff")) return <DiffPage />;
  if (isPagePath("compare")) return (
    <div className="page-shell">
      <PageHeader />
      <PlayerComparison teamKey={ratingTeamKey} playerHref={playerPageHref} />
      <SiteFooter />
    </div>
  );
  if (isPagePath("fa")) return selectedSeason() === "2026" ? (
    <div className="page-shell">
      <PageHeader />
      <FreeAgentPage TeamEmblem={TeamEmblem} playerHref={playerPageHref} ratingBand={ratingBand} />
      <SiteFooter />
    </div>
  ) : <HomePage />;
  if (isPagePath("other")) return <OtherPage />;
  if (isPagePath("about")) return <AboutPage />;
  return <HomePage />;
}

createRoot(document.getElementById("root")).render(<App />);
