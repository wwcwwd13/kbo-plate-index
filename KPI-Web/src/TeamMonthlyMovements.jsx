import { useEffect, useState } from "react";
import { fetchTeamMonthlyMovements } from "./data";
import { monthlyRankingView, monthlyRosterLabel } from "./teamMonthlyFilters";
import "./teamMonthlyMovements.css";

const INITIAL_ROWS = 5;

function MonthlyFilter({ title, name, selected, options, onSelect }) {
  return <fieldset className="monthly-filter-group">
    <legend>{title}</legend>
    <div className="monthly-filter-options">
      {options.map(({ value, label, count }) => <label key={value}>
        <input type="radio" name={name} value={value} checked={selected === value} onChange={() => onSelect(value)} />
        <span className="monthly-filter-chip">{label} <small>{count}명</small></span>
      </label>)}
    </div>
  </fieldset>;
}

function MonthlyRanking({ direction, players, expanded, playerHref, ratingBand }) {
  const rising = direction === "상승";
  return <div className="monthly-ranking">
    <h4><span aria-hidden="true" className={rising ? "monthly-up" : "monthly-down"}>{rising ? "↗" : "↘"}</span> {direction} 순위</h4>
    {!players.length ? <p className="team-panel-note">{direction}한 선수가 없습니다.</p> :
      <table aria-label={`최근 30일 팀 내 폼 ${direction} 순위`}>
        <thead><tr>
          <th scope="col">순위</th><th scope="col">선수</th><th scope="col">타석</th>
          <th scope="col">시작 → 종료</th><th scope="col">변동</th>
        </tr></thead>
        <tbody>{(expanded ? players : players.slice(0, INITIAL_ROWS)).map((player, index) => (
          <tr key={player.playerId}>
            <td>{index + 1}</td>
            <th scope="row"><a href={playerHref(player)}>{player.name}</a><span className="monthly-role">{monthlyRosterLabel(player)} · {player.role === "pitcher" ? "투수" : "타자"}</span></th>
            <td>{player.plateAppearances}</td>
            <td className="monthly-scores">
              <span className={ratingBand(player.startRating)}>{player.startRating.toFixed(1)}</span>
              <span className="monthly-arrow" aria-hidden="true">→</span>
              <span className={ratingBand(player.endRating)}>{player.endRating.toFixed(1)}</span>
            </td>
            <td className={rising ? "monthly-up" : "monthly-down"}>{player.delta > 0 ? "+" : "−"}{Math.abs(player.delta) < 0.05 ? Math.abs(player.delta).toPrecision(1) : Math.abs(player.delta).toFixed(1)}</td>
          </tr>
        ))}</tbody>
      </table>}
  </div>;
}

export default function TeamMonthlyMovements({ team, season, playerHref, ratingBand }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [level, setLevel] = useState("all");
  const [role, setRole] = useState("all");
  useEffect(() => {
    let cancelled = false;
    fetchTeamMonthlyMovements(team, season)
      .then((result) => { if (!cancelled) setData(result); })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [team, season]);

  const hasRows = data && (data.gainers.length > 0 || data.losers.length > 0);
  const ranking = hasRows && monthlyRankingView(data, level, role);
  const canExpand = ranking && Math.max(ranking.gainers.length, ranking.losers.length) > INITIAL_ROWS;
  return <section className="sheet-card team-monthly" aria-labelledby="team-monthly-title">
    <div className="team-panel-header monthly-heading">
      <div>
        <h3 id="team-monthly-title">최근 30일 폼 변동</h3>
        {data?.endDate && <p>마지막 경기일까지 이 팀에서 소화한 1·2군 타석 기준</p>}
      </div>
      {data?.startDate && data?.endDate && <p className="monthly-range">
        <time dateTime={data.startDate}>{data.startDate}</time> – <time dateTime={data.endDate}>{data.endDate}</time>
      </p>}
    </div>
    {error ? <p className="team-panel-note" role="alert">월간 폼 변동을 불러오지 못했습니다.</p> :
      !data ? <p className="team-panel-note" role="status">월간 폼 변동을 불러오는 중입니다.</p> :
      !data.endDate ? <p className="team-panel-note">{season}시즌에는 아직 이 팀의 폼이 기록된 경기가 없습니다.</p> :
      !hasRows ? <p className="team-panel-note">이 기간에 폼이 변동한 선수가 없습니다.</p> :
      <>
        <div className="monthly-filters">
          <MonthlyFilter title={season === "2026" ? "정규시즌 최종 소속" : "현재 소속"} name="monthly-level"
            selected={level} options={ranking.levels} onSelect={(value) => { setLevel(value); setExpanded(false); }} />
          <MonthlyFilter title="역할" name="monthly-role"
            selected={role} options={ranking.roles} onSelect={(value) => { setRole(value); setExpanded(false); }} />
        </div>
        {ranking.gainers.length || ranking.losers.length ? <div className="monthly-rankings">
          <MonthlyRanking direction="상승" players={ranking.gainers} expanded={expanded} playerHref={playerHref} ratingBand={ratingBand} />
          <MonthlyRanking direction="하락" players={ranking.losers} expanded={expanded} playerHref={playerHref} ratingBand={ratingBand} />
        </div> : <p className="team-panel-note" role="status">선택한 소속과 역할에서 폼이 변동한 선수가 없습니다.</p>}
        {canExpand && <button className="team-more-games" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "상위 5명만 보기" : "순위 전체 보기"}
        </button>}
      </>}
  </section>;
}
