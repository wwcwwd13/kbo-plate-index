export const stoveDate = "2027-01-02";
export const roundup = "https://issue.daum.net/sports/kbostoveleague2";
const news = id => "https://www.yna.co.kr/view/AKR" + id;

// These reports are not contracts. Official data in fa2027Contracts takes precedence.
export const contractReports = {};

function player(kboId, name, position, birthYear, from) {
  const role = position === "투수" ? "pitcher" : "batter";
  return { kboId, name, position, birthYear, from, playerId: "player:kbo:" + kboId + ":" + role };
}

// KBO 2027 approved list. All domestic amounts are in 만원.
export const faApplicants = [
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
].map(([name, team, position, grade, salary, id, year]) => ({
  ...player(id, name, position, year, team), grade, salary, kind: "FA"
}));

export const domesticDeals = [
  { ...player(77532, "손아섭", "외야수", 1988, "두산"), kind: "자유계약", reason: "방출",
    contract: { date: "2026-10-28", team: "NC", years: 1, contractTotal: 5000, source: news("20261028059100007") } },
  { ...player(62864, "김민식", "포수", 1989, "SSG"), kind: "자유계약", reason: "방출",
    contract: { date: "2026-11-26", team: "LG", source: "https://www.lg.co.kr/media/release/30837" } },
  { ...player(61353, "고종욱", "외야수", 1989, "KIA"), kind: "자유계약", reason: "방출",
    contract: { date: "2026-12-01", team: "키움", years: 1, contractTotal: 10000, source: news("20261201120300007") } },
  { ...player(67246, "김명신", "투수", 1993, "두산"), kind: "자유계약", reason: "방출 요청",
    contract: { date: "2026-12-01", team: "SSG", source: "https://www.ssglanders.com/media/news/detail?idx=19961" } },
  { ...player(51302, "이주형", "내야수", 2002, "키움"), kind: "자유계약", reason: "육성선수",
    contract: { date: "2026-12-01", team: "SSG", source: "https://www.ssglanders.com/media/news/detail?idx=19961" } },
  { ...player(66609, "전상현", "투수", 1996, "KIA"), kind: "비FA 다년계약",
    contract: { date: "2026-12-07", team: "KIA", years: 4, contractTotal: 560000, source: news("20261207108700007") } },
  { ...player(63248, "함덕주", "투수", 1995, "LG"), kind: "자유계약", reason: "옵트아웃",
    contract: { date: "2026-12-14", team: "키움", years: 2, contractTotal: 120000, source: "https://heroesbaseball.co.kr/story/heroesNews/view.do?num=22761" } },
  { ...player(51907, "김주원", "내야수", 2002, "NC"), kind: "비FA 다년계약",
    contract: { date: "2026-12-23", team: "NC", term: "10년", years: 10, contractTotal: 3100000, source: "https://www.ncdinos.com/dinos/notice/view.do?seq=542016" } },
  { ...player(79215, "박건우", "외야수", 1990, "NC"), kind: "비FA 다년계약",
    contract: { date: "2026-12-29", team: "NC", term: "4년", years: 4, startYear: 2028, contractTotal: 600000, source: "https://www.ncdinos.com/dinos/notice/view.do?seq=542019" } }
];

// Keyed by the departing FA. Missing result = pending. A cash-only award has no player.
export const awards = {
  62404: { date: "2026-12-11", cash: 100000, player: player(50812, "박시후", "투수", 2001, "SSG"),
    source: news("20261211167700007") },
  66108: { date: "2026-12-18", cash: 104000, player: player(50657, "박민", "내야수", 2001, "KIA"),
    source: "https://lg.co.kr/media/release/30907" },
  65653: { date: "2026-12-20", cash: 37500,
    source: "https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=7651" },
  79365: { date: "2026-12-27", cash: 50000, player: player(50204, "박지훈", "내야수", 2000, "두산"),
    source: "https://www.lg.co.kr/media/release/30935" }
};

export const trades = [
  { date: "2026-11-20", preset: "trade-2026-11-20",
    source: "https://www.newsen.com/news_view.php?code=310000&uid=202611201612231031",
    players: [
      { ...player(68242, "정철원", "투수", 1999, "롯데"), to: "키움" },
      { ...player(64340, "임지열", "외야수", 1995, "키움"), to: "롯데" }
    ] },
  { date: "2026-12-21", preset: "trade-2026-12-21",
    source: "https://www.koreabaseball.com/Player/Trade.aspx",
    players: [
      { ...player(64166, "배정대", "외야수", 1995, "KT"), to: "두산", signAndTrade: true },
      { ...player(66112, "김기연", "포수", 1997, "두산"), to: "KT" },
      { ...player(52208, "천현재", "외야수", 1999, "두산"), to: "KT" }
    ] }
];

// Published totals in 만 USD, not the annual base pay in player-salaries-2026.
// Previous contracts cover the actual term, including midseason replacements.
function foreign(kboId, name, status, previous, total, { position = "투수", aq = false, years = 1, partial = false } = {}) {
  const identity = kboId ? player(kboId, name, position) : { name, position };
  return { ...identity, status, previous, total, years: total ? years : null, aq, partial };
}

const samsungRenewals = { date: "2026-12-17", source: "https://www.samsunglions.com/m/intro/intro02.asp?act=mview&idx=1017390" };

export const foreignTeams = [
  { team: "KIA", players: [
    foreign(54640, "네일", "재계약", 200, 180),
    foreign(55633, "올러", "재계약", 120, 150),
    foreign(56626, "카스트로", "재계약", 100, 130, { position: "외야수" }),
    foreign(54843, "시라카와", "재계약", 10, 20, { aq: true, partial: true })
  ] },
  { team: "KT", players: [
    foreign(56034, "힐리어드", "재계약", 100, 150, { position: "내야수" }),
    foreign(56002, "대니엘", "재계약", 40.6, 120, { partial: true }),
    foreign(null, "소프", "영입", null, 20, { aq: true }),
    // 12.5 for the six-week deal plus 42.5 after signing for the remaining season.
    foreign(55912, "로건", "결별", 55, null, { partial: true }),
    foreign(56011, "스기모토", "결별", 12, null, { aq: true })
  ] },
  { team: "LG", players: [
    foreign(55130, "톨허스트", "재계약", 120, 120),
    foreign(53123, "오스틴", "재계약", 170, 200, { position: "내야수" }),
    foreign(56168, "케네디", "재계약", 2, 20, { aq: true, partial: true }),
    foreign(null, "벡", "영입", null, 87.8),
    foreign(56103, "카라스코", "결별", 36, null, { partial: true })
  ] },
  { team: "NC", players: [
    { ...foreign(null, "알렉산더", "영입", null, 90), date: "2026-12-18", source: "https://www.ncdinos.com/dinos/notice/view.do?seq=542014" },
    { ...foreign(null, "우드포드", "영입", null, 90), date: "2026-12-28", source: "https://www.ncdinos.com/dinos/notice/view.do?seq=542018" },
    { ...foreign(null, "줄리엔", "영입", null, 100, { position: "내야수" }), date: "2026-12-18", source: "https://www.ncdinos.com/dinos/notice/view.do?seq=542015" },
    foreign(56911, "토다", "재계약", 13, 21, { aq: true }),
    foreign(56966, "테일러", "결별", 90, null),
    foreign(56950, "블레인", "결별", 32.5, null, { position: "내야수", partial: true })
  ] },
  { team: "SSG", players: [
    foreign(56801, "아빌라", "재계약", 40, 310, { years: 2, partial: true }),
    foreign(null, "리차드슨", "영입", null, 100),
    foreign(null, "하인즈", "영입", null, 87.8, { position: "외야수" }),
    foreign(null, "이와시타", "영입", null, 15, { aq: true }),
    foreign(56855, "해치", "결별", 59, null, { partial: true }),
    foreign(53827, "에레디아", "결별", 130, null, { position: "외야수" }),
    foreign(56823, "타케다", "결별", 20, null, { aq: true })
  ] },
  { team: "두산", players: [
    foreign(56212, "타카다", "재계약", 12, 22, { aq: true, partial: true }),
    foreign(null, "수아레즈", "영입", null, 100),
    foreign(55239, "잭로그", "결별", 110, null),
    foreign(56236, "세베리노", "결별", 20, null, { position: "내야수", partial: true })
  ] },
  { team: "롯데", players: [
    foreign(56523, "비슬리", "재계약", 100, 110),
    foreign(56531, "로드리게스", "재계약", 100, 130),
    foreign(54529, "레이예스", "재계약", 140, 180, { position: "외야수" }),
    foreign(56503, "이이무라", "재계약", 7, 20, { aq: true, partial: true })
  ] },
  { team: "삼성", players: [
    { ...foreign(53375, "후라도", "재계약", 170, 170), ...samsungRenewals },
    { ...foreign(54400, "디아즈", "재계약", 160, 140, { position: "내야수" }), ...samsungRenewals },
    { ...foreign(null, "마타", "영입", null, 90), date: "2026-12-18", source: "https://www.samsunglions.com/m/intro/intro02.asp?act=mview&idx=1017391" },
    // 5 for six weeks plus the two extensions (3 and 10).
    foreign(56464, "오러클린", "영입", 18, 20, { aq: true, partial: true }),
    foreign(56459, "페덱", "결별", 47.3333, null, { partial: true }),
    foreign(56474, "사토시", "결별", 7.3, null, { aq: true, partial: true })
  ] },
  { team: "키움", players: [
    foreign(69045, "알칸타라", "재계약", 90, 110),
    foreign(54944, "데이비슨", "재계약", 130, 110, { position: "내야수" }),
    foreign(56305, "히우라", "재계약", 50, 80, { position: "내야수", partial: true }),
    foreign(null, "후쿠타니", "영입", null, 20, { aq: true }),
    foreign(56348, "유토", "결별", 13, null, { aq: true })
  ] },
  { team: "한화", players: [
    foreign(56719, "왕옌청", "재계약", 10, 30, { aq: true }),
    foreign(null, "왓슨", "영입", null, 100),
    foreign(null, "숄튼스", "영입", null, 87.5),
    foreign(56724, "화이트", "결별", 100, null),
    foreign(56799, "짐머맨", "결별", 44, null, { partial: true })
  ] }
];
