import { score, formatSalary, formatAnnualContract, valueScore } from "./contractMetrics";
import { contractReports } from "./content/stove2027";
import { currentSection, StoveHeading, StoveSection } from "./StoveLeague";
import { Fragment, useEffect, useState } from "react";
import { fetchPlayerRatingHistories, fetchTeamRatings } from "./data";
import { contractsCheckedOn, fa2027Contracts } from "./content/fa2027Contracts";
import "./freeAgentPage.css";

const APPROVAL_URL = "https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=12243";
const RULES_URL = "https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=7923";
const SALARY_URL = "https://www.namu.moe/w/KBO%20%EB%A6%AC%EA%B7%B8/%EC%97%AD%EB%8C%80%20FA/2027";

// 2027 FA approval list. Salary is the 2026 annual salary in units of 10,000 won.
const players = [
  ["구자욱", "삼성", "외야수", "A", 50000, 62404, 1993],
  ["원태인", "삼성", "투수", "A", 100000, 69446, 2000],
  ["배정대", "KT", "외야수", "A", 26000, 64166, 1995],
  ["김민혁", "KT", "외야수", "A", 29000, 64004, 1995],
  ["홍창기", "LG", "외야수", "A", 52000, 66108, 1993],
  ["박상원", "한화", "투수", "A", 26300, 67703, 1994],
  ["오윤석", "KT", "내야수", "B", 13500, 64504, 1992],
  ["김민수", "KT", "투수", "B", 20000, 65048, 1992],
  ["한승혁", "KT", "투수", "B", 30000, 61666, 1993],
  ["김태군", "KIA", "포수", "B", 60000, 78122, 1989],
  ["박동원", "LG", "포수", "B", 50000, 79365, 1990],
  ["정수빈", "두산", "외야수", "B", 60000, 79231, 1990],
  ["박치국", "두산", "투수", "B", 18700, 67266, 1998],
  ["최지훈", "SSG", "외야수", "B", 37000, 50854, 1997],
  ["권희동", "NC", "외야수", "B", 25000, 63963, 1990],
  ["최재훈", "한화", "포수", "B", 40000, 78288, 1989],
  ["전병우", "삼성", "내야수", "C", 9000, 65586, 1992],
  ["김상수", "KT", "내야수", "C", 40000, 79402, 1990],
  ["김호령", "KIA", "외야수", "C", 25000, 65653, 1992],
  ["양의지", "두산", "포수", "C", 420000, 76232, 1987],
  ["문승원", "SSG", "투수", "C", 80000, 62869, 1989],
  ["오태곤", "SSG", "내야수", "C", 50000, 60558, 1991]
].map(([name, team, position, grade, salary, kboId, birthYear]) => ({
  name, team, position, grade, salary, birthYear, report: contractReports[kboId], contract: fa2027Contracts[kboId],
  playerId: `player:kbo:${kboId}:${position === "투수" ? "pitcher" : "batter"}`
}));

// Keep each request below the comparison API's player limit.
const historyBatches = [players.slice(0, 8), players.slice(8, 16), players.slice(16)];

const rules = [
  ["A", "구단 1~3위 및 리그 1~30위", "연봉 200% + 보호선수 20명 외 1명 또는 연봉 300%"],
  ["B", "구단 4~10위 및 리그 31~60위", "연봉 100% + 보호선수 25명 외 1명 또는 연봉 200%"],
  ["C", "구단 11위 이하 및 리그 61위 이하", "연봉 150%, 보상선수 없음"]
];

function byContractThenForm(a, b) {
  if (a.contract && b.contract) {
    return a.contract.date.localeCompare(b.contract.date) || a.name.localeCompare(b.name, "ko");
  }
  if (a.contract || b.contract) return a.contract ? -1 : 1;
  return (b.final ?? -Infinity) - (a.final ?? -Infinity) || a.name.localeCompare(b.name, "ko");
}

function ContractDate({ contract }) {
  return <a href={contract.source} aria-label={`${contract.date} ${contract.team} 공식 발표`}>
    <time dateTime={contract.date}>{contract.date.slice(5).replace("-", "/")}</time>
  </a>;
}

const columns = ["선수", "포지션", "등급", "종료 폼", "최고 폼", "기존 연봉", "기존 가성비", "계약일", "총액", "연평균", "증감", "새 가성비"];

function difference(amount) {
  return (amount > 0 ? "+" : "") + Number((amount / 10000).toFixed(2)) + "억";
}

export default function FreeAgentPage(props) {
  const { TeamEmblem, playerHref, ratingBand } = props;
  const [section, setSection] = useState(currentSection);
  useEffect(() => {
    const sync = () => setSection(currentSection());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [sort, setSort] = useState(null);
  function changeSort(index) {
    setSort(current => ({ index, direction: current?.index === index ? -current.direction : index <= 2 || index === 7 ? 1 : -1 }));
  }
  const [ratings, setRatings] = useState(null);
  const [peaks, setPeaks] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetchTeamRatings("2026").then(({ sections }) => {
      if (!active) return;
      const entries = sections.flatMap(({ teams }) => teams.flatMap(({ batters, pitchers }) => [...batters, ...pitchers]));
      setRatings(new Map(entries.map((player) => [player.playerId, player])));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  const needPeaks = section === "fa" && !peaks;
  useEffect(() => {
    if (!needPeaks) return;
    let active = true;
    Promise.allSettled(historyBatches.map((batch) => fetchPlayerRatingHistories(batch.map(({ playerId }) => playerId)))).then((results) => {
      if (!active) return;
      if (results.some((result) => result.status === "rejected")) setFailed(true);
      const histories = results.flatMap((result) => result.status === "fulfilled" ? result.value.histories : []);
      setPeaks(new Map(histories.map(({ playerId, points }) => {
        const scores = points.map(({ rating }) => rating).filter(Number.isFinite);
        return [playerId, scores.length ? Math.max(...scores) : null];
      })));
    });
    return () => { active = false; };
  }, [needPeaks]);

  if (section !== "fa") return <main className="page-content fa-page">
    <StoveHeading section={section} />
    <StoveSection {...props} section={section} ratings={ratings} failed={failed} />
  </main>;

  const rows = players.map(player => {
    const { name, position, grade, salary, contract, playerId } = player;
    const record = ratings?.get(playerId);
    const final = record?.rating;
    const peak = record?.peakRating ?? peaks?.get(playerId);
    const annualSalary = contract && contract.contractTotal / contract.years;
    const value = cost => cost && Number.isFinite(final) ? (final - 50) / cost : null;
    const delta = contract && annualSalary - salary;
    return { ...player, record, final, peak, annualSalary, delta,
      keys: [name, position, grade, final, peak, salary, value(salary), contract?.date,
        contract?.contractTotal, annualSalary, delta, value(annualSalary)] };
  }).sort((a, b) => {
    if (!sort || Boolean(a.contract) !== Boolean(b.contract)) return byContractThenForm(a, b);
    const x = a.keys[sort.index], y = b.keys[sort.index];
    if (x == null || y == null) return x == null && y == null ? byContractThenForm(a,b) : x == null ? 1 : -1;
    return (typeof x === "string" ? x.localeCompare(y, "ko") : x - y) * sort.direction || byContractThenForm(a,b);
  });
  const signedCount = rows.filter(p => p.contract).length;
  const reports = rows.filter(p => !p.contract && p.report);
  const moves = rows.filter(p => p.contract && p.team !== p.contract.team).length;

  return (
    <main className="page-content fa-page">
      <StoveHeading section={section} />
      <div className="fa-heading fa-summary">
        <dl className="metrics">{[["FA 승인", players.length], ["공식 확인", signedCount], ["확인 전", players.length - signedCount], ["이적 확정", moves]].map(([label,count]) =>
          <div key={label}><dt>{label}</dt><dd>{count}명</dd></div>)}</dl>
        {reports.length > 0 && <p>계약 보도 · 공식 원문 확인 전　{reports.map(p =>
          <a className="stove-report" key={p.playerId} href={p.report}>{p.name}</a>)}</p>}
        <p>{sort ? <button onClick={() => setSort(null)}>기본 정렬 복원</button> : "계약 발표일순 · 확인 전 선수는 종료 폼순"} <span className="fa-check-date">FA 자료 {contractsCheckedOn}</span></p>
        <div className="fa-mobile-sort">계약 정보 정렬 {columns.slice(7).map((label,i) =>
          <button key={label} onClick={() => changeSort(i+7)}>{label}{sort?.index === i+7 && (sort.direction > 0 ? "↑" : "↓")}</button>)}</div>
      </div>
      <section className="sheet-card" aria-label="FA 승인 선수 목록">
        <table className="fa-table">
          <thead><tr>{columns.map((label,i) =>
            <th key={label} scope="col" className={i >= 7 ? "fa-contract-cell" : ""}
              aria-sort={sort?.index === i ? sort.direction > 0 ? "ascending" : "descending" : undefined}>
              <button onClick={() => changeSort(i)}>{label}{sort?.index === i && (sort.direction > 0 ? "↑" : "↓")}</button>
            </th>)}</tr></thead>
          {[rows.slice(0, signedCount), rows.slice(signedCount)].map((group, index) => <tbody key={index}>
            <tr className="fa-group-heading"><th colSpan={columns.length} scope="rowgroup">{index === 0 ? "계약 발표" : "공식 확인 전"} <span>{group.length}명</span></th></tr>
            {group.map((player) => {
            const { record, final, peak, contract, annualSalary, delta } = player;
            return (
              <Fragment key={player.playerId}>
              <tr className="fa-player-row">
                <th scope="row">
                  <a href={playerHref(player)}>{player.name}</a>
                  <small>{contract && player.team !== contract.team ? <>
                    <TeamEmblem team={player.team} />{player.team} → <TeamEmblem team={contract.team} />{contract.team}</> : player.team}</small>
                  {!contract && player.report && <small>원문 대기</small>}
                </th>
                <td>{player.position}
                  {record?.pitcherUsage?.isStarter && <small aria-label="선발투수">[선]</small>}
                  {record?.pitcherUsage?.isCloser && <small aria-label="마무리투수">[마]</small>}
                </td>
                <td><span className={`fa-grade fa-grade-${player.grade}`}>{player.grade}</span><small>{2026 - player.birthYear}세</small></td>
                <td className={Number.isFinite(final) ? ratingBand(final) : ""}>{score(final)}</td>
                <td className={Number.isFinite(peak) ? ratingBand(peak) : ""}>{score(peak)}</td>
                <td>{formatSalary(player.salary)}</td>
                <td>{valueScore(final, player.salary)}</td>
                <td className="fa-contract-cell fa-contract-start">{contract ? <ContractDate contract={contract} /> : "—"}</td>
                <td className="fa-contract-cell">{contract ? formatSalary(contract.contractTotal) : "—"}</td>
                <td className="fa-contract-cell">{contract ? <>{formatAnnualContract(annualSalary)}<small>{contract.term}</small></> : "—"}</td>
                <td className="fa-contract-cell">{contract ? difference(delta) : "—"}</td>
                <td className="fa-contract-cell">{contract ? valueScore(final, annualSalary) : "—"}</td>
              </tr>
              {contract && <tr className="fa-mobile-contract">
                <td colSpan={columns.length}>
                  <div>
                    <span>계약일 <ContractDate contract={contract} /></span>
                    <span>총액 {formatSalary(contract.contractTotal)}</span>
                    <span>연평균 <strong>{formatAnnualContract(annualSalary)}</strong> ({contract.term})</span>
                    <span>증감 {difference(delta)}</span>
                    <span>새 가성비 <strong>{valueScore(final, annualSalary)}</strong></span>
                  </div>
                </td>
              </tr>}
              </Fragment>
            );
          })}</tbody>)}
        </table>
          {failed ? <p role="status">일부 폼 기록을 불러오지 못했습니다.</p> : (!ratings || !peaks) && <p role="status">2026 시즌 폼을 불러오는 중입니다.</p>}
        <details className="fa-notes"><summary>ⓘ 연평균·증감·가성비 계산 기준</summary>
          <p>가성비 = (2026 시즌 종료 폼 − 50) ÷ 연봉(억 원). 최고 폼은 출전일 종료 폼 중 최고값입니다.</p>
          <p>증감은 연평균에서 기존 연봉을 뺀 값입니다. 연평균은 발표 총액(계약금·옵션 포함) ÷ 계약연수입니다. 선택 연도도 포함합니다. 표시는 유효숫자 두 자리 아래를 버리고, 가성비는 버리기 전 금액으로 계산합니다. 나이는 2026년 말 기준입니다.</p>
          <p><a href={APPROVAL_URL}>KBO 승인 명단</a> · <a href={SALARY_URL}>2026년 연봉 자료</a></p>
        </details>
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
    </main>
  );
}
