import { useEffect, useState } from "react";
import { fetchPlayerRatingHistories, fetchTeamRatings } from "./data";
import { contractsCheckedOn } from "./content/fa2027Contracts";
import { faApplicants, roundup, stoveDate } from "./content/stove2027";
import salaries from "./content/player-salaries-2026.json";
import { buildMarket, historyBatches, legacyFilters } from "./stoveLeagueModel";
import { ContractTable, PendingTable, TradeTable, ForeignTable } from "./StoveLeague";
import "./freeAgentPage.css";

const APPROVAL_URL = "https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=12243";
const RULES_URL = "https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=7923";
const SALARY_URL = "https://www.namu.moe/w/KBO%20%EB%A6%AC%EA%B7%B8/%EC%97%AD%EB%8C%80%20FA/2027";

const rules = [
  ["A", "구단 1~3위 및 리그 1~30위", "연봉 200% + 보호선수 20명 외 1명 또는 연봉 300%"],
  ["B", "구단 4~10위 및 리그 31~60위", "연봉 100% + 보호선수 25명 외 1명 또는 연봉 200%"],
  ["C", "구단 11위 이하 및 리그 61위 이하", "연봉 150%, 보상선수 없음"]
];

function useSeasonRatings() {
  const [ratings, setRatings] = useState(new Map());
  const [notice, setNotice] = useState("2026 시즌 폼을 불러오는 중입니다.");
  useEffect(() => {
    let active = true;
    async function load() {
      const { sections } = await fetchTeamRatings("2026");
      if (!active) return;
      const entries = new Map();
      for (const { teams } of sections) {
        for (const { batters, pitchers } of teams) {
          for (const p of [...batters, ...pitchers]) {
            if (!entries.has(p.playerId)) entries.set(p.playerId, p);
          }
        }
      }
      setRatings(entries);
      const batches = historyBatches(entries);
      if (batches.length) {
        const results = await Promise.allSettled(batches.map(ids => fetchPlayerRatingHistories(ids)));
        if (!active) return;
        const updated = new Map(entries);
        for (const result of results) {
          if (result.status !== "fulfilled") continue;
          for (const { playerId, points } of result.value.histories) {
            const values = points.map(p => p.rating).filter(Number.isFinite);
            if (values.length) updated.set(playerId, { ...entries.get(playerId), peakRating: Math.max(...values) });
          }
        }
        setRatings(updated);
        if (results.some(r => r.status === "rejected")) {
          setNotice("일부 최고 폼을 불러오지 못했습니다.");
          return;
        }
      }
      setNotice("");
    }
    load().catch(() => { if (active) setNotice("일부 폼 기록을 불러오지 못했습니다."); });
    return () => { active = false; };
  }, []);
  return { ratings, notice };
}

function MarketNotes() {
  return <>
    <section className="sheet-card fa-rules" id="calculation" aria-labelledby="calculation-title">
      <h3 id="calculation-title">폼과 계약 금액 계산 기준</h3>
      <p>종료 폼은 2026 시즌 종료 시점의 점수이며, 최고 폼은 출전일 종료 점수 중 최고값입니다. 나이는 2026년 말 기준입니다.</p>
      <p>가성비 = (종료 폼 − 50) ÷ 연봉(억 원). 새 가성비에는 계약금과 옵션을 포함한 발표 최대 총액을 계약연수로 나눈 연평균을 사용합니다. 선택 연도도 포함합니다.</p>
      <p>국내 계약의 증감은 연평균에서 기존 연봉을 뺀 값입니다. 연평균 표시는 유효숫자 두 자리 아래를 버리고, 계산과 정렬에는 버리기 전 금액을 씁니다. 보상금은 계약 총액에 합산하지 않습니다.</p>
      <p><a href={APPROVAL_URL}>KBO 승인 명단</a> · <a href={SALARY_URL}>2026년 연봉 자료</a> · <a href={roundup}>영입 소식 모음</a> · FA 계약 자료 {contractsCheckedOn}</p>
    </section>
    <section className="sheet-card fa-rules" aria-labelledby="fa-rules-title">
      <h3 id="fa-rules-title">FA 등급과 타 구단 영입 보상</h3>
      <p>신규 FA의 등급은 기존 FA 계약 선수를 제외하고 최근 3년간 평균 연봉과 옵션을 합산한 순위로 정합니다. 보상 비율은 직전 시즌 연봉 기준이며, 선택지가 있으면 원소속 구단이 고릅니다.</p>
      <dl>{rules.map(([grade, condition, compensation]) => (
        <div key={grade}>
          <dt><span className={`fa-grade fa-grade-${grade}`}>{grade}</span> {condition}</dt>
          <dd>{compensation}</dd>
        </div>
      ))}</dl>
      <p>만 35세 이상 신규 FA와 세 번째 이상 FA는 C등급 보상을 적용합니다. 두 번째 FA는 B등급 보상이 기본이며, 첫 FA가 C등급이면 C등급 보상을 유지합니다.</p>
      <p>2027 FA는 구단당 다른 구단 FA를 최대 3명까지 영입할 수 있습니다.</p>
      <p><a href={RULES_URL}>KBO 등급별 보상 안내</a></p>
    </section>
  </>;
}

export default function FreeAgentPage(ui) {
  const { ratings, notice } = useSeasonRatings();
  const { signed, pending, exchanges, foreign } = buildMarket(ratings, salaries);
  const [filter, setFilter] = useState(() => legacyFilters[window.location.hash] ?? "전체");
  const reports = pending.filter(p => p.report);
  const unsigned = pending.filter(p => !p.report);
  const faCount = faApplicants.length - pending.length;
  const checkedOn = [stoveDate, contractsCheckedOn].sort().at(-1);

  // Old category links still open the corresponding rows. Native anchors handle the four sections.
  useEffect(() => {
    let frame;
    function navigate() {
      const hash = window.location.hash;
      const legacy = legacyFilters[hash];
      if (legacy || hash === "#compensation" || hash === "#contracts") setFilter(legacy ?? "전체");
      const id = legacy ? "contracts" : hash.slice(1);
      cancelAnimationFrame(frame);
      if (id) frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    }
    navigate();
    window.addEventListener("hashchange", navigate);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("hashchange", navigate); };
  }, []);

  function applyFilter(kind) {
    setFilter(kind);
    const hash = Object.keys(legacyFilters).find(key => legacyFilters[key] === kind) ?? "#contracts";
    window.history.replaceState(window.history.state, "", hash);
  }

  return <main className="page-content fa-page">
    <header className="stove-heading">
      <div>
        <h2>2027 스토브리그</h2>
        <p>{checkedOn.replaceAll("-", ".")} 기준 · FA 승인 {faApplicants.length}명 중 계약 확인 {faCount}명(이적 {signed.filter(p => p.isTransfer).length}명{signed.some(p => p.signAndTrade) && ", 사인 앤 트레이드 포함"})
          {reports.length > 0 && ` · 공식 확인 대기 ${reports.length}명`}
        </p>
      </div>
      <nav className="stove-nav" aria-label="스토브리그 바로가기">
        <a href="#contracts">국내 계약 <b>{signed.length}</b></a>
        <a href="#pending">미계약 FA <b>{unsigned.length}</b></a>
        <a href="#trade">트레이드 <b>{exchanges.length}</b></a>
        <a href="#foreign">외국인·AQ <b>{foreign.reduce((n, f) => n + f.count, 0)}</b></a>
      </nav>
    </header>
    {notice && <p className="stove-notice" role="status">{notice}</p>}
    <ContractTable rows={signed} filter={filter} onFilter={applyFilter} ui={ui} />
    <PendingTable rows={unsigned} reports={reports} ui={ui} />
    <TradeTable trades={exchanges} ui={ui} />
    <ForeignTable groups={foreign} ui={ui} />
    <MarketNotes />
  </main>;
}
