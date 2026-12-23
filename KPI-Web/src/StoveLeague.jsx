import { useState } from "react";
import { score, formatSalary, formatAnnualContract, valueScore } from "./contractMetrics";
import { contractOrder, filters, foreignSlots, formOrder, sortRows } from "./stoveLeagueModel";

const identity = [["name", "선수"], ["age", "나이"], ["position", "포지션"]];
const performance = [["final", "종료 폼"], ["peak", "최고 폼"], ["salary", "기존 연봉"], ["value", "기존 가성비"]];
const terms = [["years", "기간"], ["total", "총액"], ["annual", "연평균"], ["delta", "증감"], ["newValue", "새 가성비"]];
const contracts = [["date", "발표일"], ["category", "구분"], ...identity, ["to", "구단"], ...performance, ...terms];
const pending = [...identity, ["from", "구단"], ["grade", "등급"], ...performance];
const tradeColumns = [["date", "발표일"], ...identity, ["from", "이전 구단"], ["to", "영입 구단"], ...performance, ["compare", "추이"]];
const foreignColumns = [["team", "구단"], ["name", "선수"], ["position", "포지션"], ["status", "구분"],
  ...performance.slice(0, 2), ["previous", "기존 총액"], ["years", "기간"], ["total", "새 총액"], ["annual", "연평균"], ["delta", "증감"]];
const textKeys = new Set(["name", "position", "date", "category", "to", "from", "grade"]);

function useSort(initial) {
  const [order, setOrder] = useState(initial);
  function change(key) {
    setOrder(current => ({
      key, direction: key === current.key ? -current.direction : textKeys.has(key) ? 1 : -1
    }));
  }
  return { order, change, reset: () => setOrder(initial), changed: initial.key !== order.key || initial.direction !== order.direction };
}

function TableHead({ columns, sort }) {
  return <thead><tr>{columns.map(([key, label]) => {
    const active = sort?.order.key === key;
    return <th key={key} scope="col" className={"col-" + key}
      aria-sort={active ? (sort.order.direction === 1 ? "ascending" : "descending") : undefined}>
      {sort ? <button type="button" onClick={() => sort.change(key)}>{label}
        {active && <span aria-hidden="true">{sort.order.direction === 1 ? "↑" : "↓"}</span>}
      </button> : label}
    </th>;
  })}</tr></thead>;
}

function SortControls({ columns, sort, label }) {
  return <div className="stove-sort">
    <select aria-label={label + " 정렬"} value={sort.order.key} onChange={e => sort.change(e.target.value)}>
      {columns.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
    </select>
    <button type="button" className="stove-direction" aria-label="정렬 방향 변경" onClick={() => sort.change(sort.order.key)}>
      {sort.order.direction === 1 ? "↑" : "↓"}
    </button>
    {sort.changed && <button type="button" onClick={sort.reset}>기본 정렬</button>}
  </div>;
}

function DateLink({ date, source }) {
  return <a className="stove-date" href={source} title="발표 자료 보기">
    <time dateTime={date}>{date.slice(5).replace("-", "/")}</time>
  </a>;
}

function Team({ team, ui: { TeamLink } }) {
  return <TeamLink team={team} showEmblem className="stove-team" />;
}

function Transfer({ row, ui }) {
  return <span className="stove-route">
    {row.from !== row.to && <><Team team={row.from} ui={ui} /><span className="stove-arrow">→</span></>}
    <Team team={row.to} ui={ui} />
  </span>;
}

function PlayerName({ row, ui, showAQ = true }) {
  return <>
    {row.playerId ? <a href={ui.playerHref(row)}>{row.name}</a> : row.name}
    {showAQ && row.aq && <span className="stove-aq" title="아시아쿼터">AQ</span>}
  </>;
}

function Player({ row, ui, foreign = false }) {
  const role = row.position + (row.usage?.isStarter ? " [선]" : "") + (row.usage?.isCloser ? " [마]" : "");
  return <>
    <th scope="row" className="col-name">
      <PlayerName row={row} ui={ui} />
      {row.report && <a className="stove-report" href={row.report}>계약 보도</a>}
      <small className="stove-compact">{role}{!foreign && " " + row.age + "세"}</small>
    </th>
    {!foreign && <td className="col-age">{row.age}세</td>}
    <td className="col-position">{role}</td>
  </>;
}

function FormCells({ row, ui: { ratingBand } }) {
  return <>{["final", "peak"].map(key =>
    <td key={key} className={"col-" + key + " " + ratingBand(row[key])}>{score(row[key])}</td>)}</>;
}

function Performance({ row, ui }) {
  return <>
    <FormCells row={row} ui={ui} />
    <td className="col-salary">{formatSalary(row.salary)}</td>
    <td className="col-value">{valueScore(row.final, row.salary)}</td>
  </>;
}

function Kind({ row }) {
  if (row.kind === "FA") return <>FA <span className={"fa-grade fa-grade-" + row.grade}>{row.grade}</span></>;
  if (row.kind === "비FA 다년계약") return <span title={row.kind}>비FA 다년</span>;
  return <span title={row.reason}>자유계약{row.reason === "옵트아웃" && <small>옵트아웃</small>}</span>;
}

function difference(value, unit) {
  if (value == null) return "—";
  return (value > 0 ? "+" : "") + Number(value.toFixed(2)) + unit;
}

function Terms({ row, compact = false }) {
  if (!row.annual) {
    const label = row.kind !== "FA" ? "계약 조건 비공개"
      : row.source?.endsWith("/Player/Trade.aspx") ? "KBO 공시일 기준 · 계약 조건 확인 중"
      : "계약 조건 확인 중";
    return compact ? label : <td colSpan={terms.length} className="stove-payment">{label}</td>;
  }
  const total = formatSalary(row.total);
  const annual = formatAnnualContract(row.annual);
  const delta = difference(row.delta == null ? null : row.delta / 10000, "억");
  const value = valueScore(row.final, row.annual);
  if (compact) return <>
    <span>{row.term} {total}</span><span>연평균 <b>{annual}</b></span><span>증감 {delta}</span><span>새 가성비 <b>{value}</b></span>
  </>;
  return <>
    <td className="col-years">{row.term}</td>
    <td className="col-total">{total}</td>
    <td className="col-annual">{annual}</td>
    <td className="col-delta">{delta}</td>
    <td className="col-newValue">{value}</td>
  </>;
}

function AwardRow({ parent, ui }) {
  const { date, source, player, cash } = parent.award;
  const note = <><ui.TeamLink team={parent.from} /> 수령 · 보상금 {formatSalary(cash)}</>;
  return <>
    <tr className="stove-award">
      <td className="col-date"><DateLink date={date} source={source} /></td>
      <td className="col-category">FA 보상<small className="stove-compact"><DateLink date={date} source={source} /></small></td>
      {player ? <>
        <Player row={player} ui={ui} />
        <td className="col-to"><Transfer row={player} ui={ui} /></td>
        <Performance row={player} ui={ui} />
        <td className="stove-payment" colSpan={terms.length}>{note}</td>
      </> : <td className="stove-cash" colSpan={contracts.length - 2}>현금 보상 · {note}</td>}
    </tr>
    {player && <tr className="stove-subline"><td colSpan={contracts.length}>{note}</td></tr>}
  </>;
}

export function ContractTable({ rows, filter, onFilter, ui }) {
  const sort = useSort(contractOrder);
  const visible = sortRows(filter === "전체" ? rows : rows.filter(r => r.kind === filter), sort.order, contractOrder);
  const firstAward = visible.find(r => r.award);
  return <section className="stove-section" id="contracts" aria-labelledby="contracts-title">
    <header className="stove-bar">
      <h3 id="contracts-title">국내 선수 계약</h3>
      <div className="stove-filters" role="group" aria-label="계약 구분">
        {filters.map(kind => <button key={kind} type="button" aria-pressed={filter === kind} onClick={() => onFilter(kind)}>
          {kind} <b>{kind === "전체" ? rows.length : rows.filter(r => r.kind === kind).length}</b>
        </button>)}
      </div>
      <SortControls columns={contracts} sort={sort} label="국내 계약" />
    </header>
    <table className="stove-table stove-contracts" aria-labelledby="contracts-title">
      <TableHead columns={contracts} sort={sort} />
      {visible.map(row => <tbody key={row.playerId} id={row === firstAward ? "compensation" : undefined} className={row.award ? "stove-linked" : undefined}>
        <tr>
          <td className="col-date"><DateLink date={row.date} source={row.source} /></td>
          <td className="col-category"><Kind row={row} /><small className="stove-compact"><DateLink date={row.date} source={row.source} /></small></td>
          <Player row={row} ui={ui} />
          <td className="col-to"><Transfer row={row} ui={ui} />
            {row.isTransfer && !row.award && <small className="stove-wait">
              {row.signAndTrade ? <a href="#trade">사인 앤 트레이드</a> : "보상 미정"}
            </small>}
          </td>
          <Performance row={row} ui={ui} />
          <Terms row={row} />
        </tr>
        <tr className="stove-subline"><td colSpan={contracts.length}><div><Terms row={row} compact /></div></td></tr>
        {row.award && <AwardRow parent={row} ui={ui} />}
      </tbody>)}
      {!visible.length && <tbody><tr><td colSpan={contracts.length}>해당 계약이 없습니다.</td></tr></tbody>}
    </table>
  </section>;
}

export function PendingTable({ rows, reports, ui }) {
  const sort = useSort(formOrder);
  function renderPlayer(row) {
    return <tr key={row.playerId}>
      <Player row={row} ui={ui} />
      <td className="col-from"><Team team={row.from} ui={ui} /></td>
      <td className="col-grade"><span className={"fa-grade fa-grade-" + row.grade}>{row.grade}</span></td>
      <Performance row={row} ui={ui} />
    </tr>;
  }
  return <section className="stove-section" id="pending" aria-labelledby="pending-title">
    <header className="stove-bar">
      <h3 id="pending-title">미계약 FA <small>{rows.length}명</small></h3>
      <SortControls columns={pending} sort={sort} label="미계약 FA" />
    </header>
    <table className="stove-table" aria-labelledby="pending-title">
      <TableHead columns={pending} sort={sort} />
      <tbody>{sortRows(rows, sort.order, formOrder).map(renderPlayer)}</tbody>
      {reports.length > 0 && <tbody className="stove-reports">
        <tr><th scope="rowgroup" colSpan={pending.length}>계약 보도 · 공식 원문 확인 대기 {reports.length}명</th></tr>
        {sortRows(reports, sort.order, formOrder).map(renderPlayer)}
      </tbody>}
    </table>
  </section>;
}

export function TradeTable({ trades, ui }) {
  return <section className="stove-section" id="trade" aria-labelledby="trade-title">
    <header className="stove-bar"><h3 id="trade-title">트레이드 <small>{trades.length}건</small></h3></header>
    <table className="stove-table stove-trades" aria-labelledby="trade-title">
      <TableHead columns={tradeColumns} />
      {trades.map(trade => <tbody key={trade.preset}>
        {trade.players.map((p, i) => <tr key={p.playerId}>
          {i === 0 && <td className="col-date" rowSpan={trade.players.length}><DateLink date={trade.date} source={trade.source} /></td>}
          <Player row={p} ui={ui} />
          <td className="col-from"><Team team={p.from} ui={ui} /></td>
          <td className="col-to"><Team team={p.to} ui={ui} /></td>
          <Performance row={p} ui={ui} />
          {i === 0 && <td className="col-compare" rowSpan={trade.players.length}>
            <a href={ui.pageHref("compare", "preset=" + trade.preset)}>비교 ↗</a>
          </td>}
        </tr>)}
        {trade.extras && <tr><td className="stove-cash" colSpan={tradeColumns.length}>{trade.extras}</td></tr>}
      </tbody>)}
    </table>
  </section>;
}

const slotLabels = ["외국인 1", "외국인 2", "외국인 3", "AQ"];

function slotRole(player) {
  return player.position === "투수" ? "투수" : "타자";
}

function ForeignSlots({ groups, ui }) {
  return <table className="stove-table stove-slots" aria-label="구단별 외국인·AQ 계약 현황">
    <thead><tr>
      <th scope="col">구단</th>
      {slotLabels.map(label => <th key={label} scope="col">{label}</th>)}
      <th scope="col">결별</th>
    </tr></thead>
    <tbody>{groups.map(({ team, count, players }) => {
      const { slots, departed } = foreignSlots(players);
      return <tr key={team}>
        <th scope="row"><Team team={team} ui={ui} /><small>{count} / 4명</small></th>
        {slots.map((p, i) => p ? <td key={slotLabels[i]} data-status={p.status}>
          <strong><PlayerName row={p} ui={ui} showAQ={false} /></strong>
          <small><span className={p.status === "영입" ? "stove-new" : "stove-renew"}>{slotRole(p)} · {p.status}</span>{" "}
            {p.years > 1 && p.years + "년 "}{p.total}</small>
        </td> : <td key={slotLabels[i]} aria-label={slotLabels[i] + " 빈자리"} />)}
        <td>{departed.map(p => <span key={p.name} className="stove-departed">
          <PlayerName row={p} ui={ui} /> <span className="stove-role">{slotRole(p)}</span>
        </span>)}</td>
      </tr>;
    })}</tbody>
  </table>;
}

export function ForeignTable({ groups, ui }) {
  const [detail, setDetail] = useState(false);
  return <section className="stove-section" id="foreign" aria-labelledby="foreign-title">
    <header className="stove-bar"><h3 id="foreign-title">외국인·AQ</h3>
      <div className="stove-filters" role="group" aria-label="외국인 계약 보기">
        <button type="button" aria-pressed={!detail} onClick={() => setDetail(false)}>슬롯 현황</button>
        <button type="button" aria-pressed={detail} onClick={() => setDetail(true)}>계약 상세</button>
      </div>
      <span>AQ는 아시아쿼터 · 단위 만 달러</span>
    </header>
    {detail ? <ForeignDetails groups={groups} ui={ui} /> : <ForeignSlots groups={groups} ui={ui} />}
  </section>;
}

function ForeignDetails({ groups, ui }) {
  return <>
    <table className="stove-table stove-foreign" aria-labelledby="foreign-title">
      <TableHead columns={foreignColumns} />
      {groups.map(({ team, count, players }) => <tbody key={team}>
        {players.map((p, i) => <tr key={p.name} className={p.status === "결별" ? "stove-departure" : undefined}>
          {i === 0 && <th className="col-team" scope="rowgroup" rowSpan={players.length}>
            <Team team={team} ui={ui} /><small>{count} / 4명</small>
          </th>}
          <Player row={p} ui={ui} foreign />
          <td className={"col-status" + (p.status === "결별" ? " stove-out" : "")}>{p.status}</td>
          <FormCells row={p} ui={ui} />
          <td className="col-previous">{p.previous ?? "—"}{p.partial && <sup title="시즌 중 합류">*</sup>}</td>
          <td className="col-years">{p.years ? p.years + "년" : "—"}</td>
          <td className="col-total">{p.total ?? "—"}{p.years > 1 && <small className="stove-compact">{p.years}년 · 연 {p.annual}</small>}</td>
          <td className="col-annual">{p.annual ?? "—"}</td>
          <td className="col-delta">{difference(p.delta, "")}</td>
        </tr>)}
      </tbody>)}
    </table>
    <p className="stove-note">* 시즌 중 합류한 선수는 단기·연장 계약을 포함한 해당 시즌 발표액입니다. 증감은 새 연평균에서 기존 총액을 뺀 값입니다. 결별 선수는 구단별 계약 인원에서 제외합니다.</p>
  </>;
}
