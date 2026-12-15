import { score, formatSalary, formatAnnualContract, valueScore } from "./contractMetrics";
import salaries from "./content/player-salaries-2026.json";
import { transactions, foreignTeams, roundup, stoveDate } from "./content/stove2027";

const tabs = [
  ["fa", "FA"], ["multi", "비FA 다년계약"], ["free", "자유계약 영입"],
  ["trade", "트레이드"], ["compensation", "보상선수"], ["foreign", "외국인·AQ"]
];

export function currentSection() {
  return tabs.find(([id]) => window.location.hash === "#" + id)?.[0] ?? "fa";
}

export function StoveHeading({ section }) {
  return <div className="fa-heading">
    <h2>2027 스토브리그</h2>
    <nav className="stove-nav" aria-label="스토브리그 분류">
      {tabs.map(([id, label]) => <a key={id} href={"#" + id}
        aria-current={id === section ? "page" : undefined}>{label}</a>)}
    </nav>
  </div>;
}

function ForeignNames({ entries = [], aq }) {
  const names = aq ? [...entries, aq] : entries;
  return names.length ? names.map(([name, amount, years]) =>
    <div key={name}>{aq?.[0] === name && <b>AQ</b>}{name} <span>{years && years + "년 "}{amount}만</span></div>) : "—";
}

function ForeignTable({ TeamEmblem }) {
  return <table className="fa-table stove-foreign" aria-label="구단별 외국인 선수 계약">
    <thead><tr><th>구단</th><th>영입</th><th>재계약</th><th>결별</th></tr></thead>
    <tbody>{foreignTeams.map(({ team, signed = [], renewed = [], aq, newAq, out }) =>
      <tr key={team}>
        <th scope="row"><TeamEmblem team={team} /> {team}<small>{signed.length + renewed.length + Number(!!aq)} / 4명</small></th>
        <td><ForeignNames entries={signed} aq={newAq && aq} /></td>
        <td><ForeignNames entries={renewed} aq={!newAq && aq} /></td>
        <td>{out?.map(name => <div key={name}>{name}</div>) ?? "—"}</td>
      </tr>)}</tbody>
  </table>;
}

export function StoveSection({ section, ratings, failed, TeamEmblem, playerHref, pageHref, ratingBand }) {
  const foreign = section === "foreign";
  const contracts = section === "multi" || section === "free";
  return <section className="sheet-card stove-section" aria-label={tabs.find(([id]) => id === section)[1]}>
    <div className="stove-caption">
      <strong>{foreign ? "계약 총액 · 미국 달러" : "2026 시즌 종료 기준"}</strong>
      <span>{stoveDate} 기준</span>
    </div>
    {foreign ? <ForeignTable TeamEmblem={TeamEmblem} /> :
      <table className="fa-table stove-deals">
        <thead><tr><th>선수</th><th>구단</th><th>종료 폼</th><th>기존 연봉<small>가성비</small></th>
          {contracts && <><th>연평균<small>기간 · 총액</small></th><th>새 가성비</th></>}
        </tr></thead>
        {transactions[section].map(({ date, title, players, preset, source }) =>
          <tbody key={title + date}>
            <tr className="fa-group-heading"><th scope="rowgroup" colSpan={contracts ? 6 : 4}>
              {date ?? "발표 전"}　{source ? <a href={source}>{title}</a> : title}
              {preset && <a className="stove-compare" href={pageHref("compare", "preset=" + preset)}>추이 비교 →</a>}
            </th></tr>
            {players.map(p => {
              const final = ratings?.get(p.playerId)?.rating;
              const salary = salaries[p.playerId]?.amount / 10000;
              const annual = p.contract && p.contract.contractTotal / p.contract.years;
              return <tr key={p.playerId}>
                <th scope="row"><a href={playerHref(p)}>{p.name}</a><small>{p.position}</small></th>
                <td>{p.from !== p.to && <small>{p.from} →</small>}{p.to}</td>
                <td className={Number.isFinite(final) ? ratingBand(final) : ""}>{score(final)}</td>
                <td>{salary ? formatSalary(salary) : "—"}<small>{salary ? valueScore(final, salary) : "—"}</small></td>
                {contracts && <><td className="fa-contract-cell-alt">{annual ? <>{formatAnnualContract(annual)}
                  <small>{p.contract.years}년 · {formatSalary(p.contract.contractTotal)}</small></> : "비공개"}</td>
                  <td className="fa-contract-cell-alt">{annual ? valueScore(final, annual) : "—"}</td></>}
              </tr>;
            })}
          </tbody>)}
      </table>}
    <div className="fa-notes">
      {!foreign && !ratings && <p role="status">{failed ? "폼 기록을 불러오지 못했습니다." : "폼을 불러오는 중입니다."}</p>}
      {foreign ? <p>AQ는 아시아쿼터입니다. 별도 표기가 없으면 1년 계약이며, 계약이 정해지지 않은 선수는 결별에서 제외합니다.</p>
        : <p>가성비 = (종료 폼 − 50) ÷ 연봉(억 원). {contracts && "새 가성비는 계약금과 옵션을 포함한 최대 총액을 계약연수로 나눈 값으로 계산합니다."}</p>}
      <p><a href={roundup}>스토브리그 영입 현황과 관련 기사</a></p>
    </div>
  </section>;
}
