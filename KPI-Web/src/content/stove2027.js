// Separate reports never count as official FA contracts. The FA feed supersedes them by KBO ID.
export const contractReports = {
  67703: "https://www.yna.co.kr/view/AKR20261211151200007",
  79402: "https://www.yna.co.kr/view/AKR20261214057800007"
};

export const stoveDate = "2026-12-15";
export const roundup = "https://issue.daum.net/sports/kbostoveleague2";

function player(id, name, position, from, to, contract) {
  return { playerId: `player:kbo:${id}:${position === "투수" ? "pitcher" : "batter"}`, name, position, from, to, contract };
}

// Amounts in 만원, including options. A missing contract means no salary was disclosed.
export const transactions = {
  multi: [
    { date: "12/07", title: "비FA 다년계약", source: "https://www.yna.co.kr/view/AKR20261207108700007",
      players: [player(66609, "전상현", "투수", "KIA", "KIA", { years: 4, contractTotal: 560000 })] }
  ],
  free: [
    { date: "12/14", title: "옵트아웃 후 영입", players: [player(63248, "함덕주", "투수", "LG", "키움", { years: 2, contractTotal: 120000 })] },
    { date: "12/01", title: "방출 후 영입", players: [
      player(61353, "고종욱", "외야수", "KIA", "키움", { years: 1, contractTotal: 10000 }),
      player(67246, "김명신", "투수", "두산", "SSG")
    ] },
    { date: "11/26", title: "방출 후 영입", players: [player(62864, "김민식", "포수", "SSG", "LG")] },
    { date: "10/28", title: "방출 후 영입", players: [player(77532, "손아섭", "외야수", "두산", "NC", { years: 1, contractTotal: 5000 })] }
  ],
  trade: [
    { date: "11/20", title: "롯데 ↔ 키움", preset: "trade-2026-11-20", players: [
      player(68242, "정철원", "투수", "롯데", "키움"),
      player(64340, "임지열", "외야수", "키움", "롯데")
    ] }
  ],
  compensation: [
    { date: "12/11", title: "구자욱 이적 보상 · 보상금 10억", players: [player(50812, "박시후", "투수", "SSG", "삼성")] },
    { title: "홍창기 이적 보상 · KIA → LG", players: [] }
  ]
};

// Foreign contracts in USD 10,000. The AQ slot is marked separately from the three regular slots.
export const foreignTeams = [
  { team: "KIA", renewed: [["네일", 180], ["올러", 150], ["카스트로", 130]], aq: ["시라카와", 20] },
  { team: "KT", renewed: [["힐리어드", 150], ["대니엘", 120]], aq: ["소프", 20], newAq: true, out: ["로건", "스기모토"] },
  { team: "LG", signed: [["벡", 87.8]], renewed: [["톨허스트", 120], ["오스틴", 200]], aq: ["케네디", 20], out: ["카라스코"] },
  { team: "NC", aq: ["토다", 21], out: ["테일러", "블레인"] },
  { team: "SSG", signed: [["리차드슨", 100], ["하인즈", 87.8]], renewed: [["아빌라", 310, 2]], aq: ["이와시타", 15], newAq: true, out: ["해치", "에레디아", "타케다"] },
  { team: "두산", signed: [["수아레즈", 100]], aq: ["타카다", 22], out: ["잭로그", "세베리노"] },
  { team: "롯데", renewed: [["비슬리", 110], ["로드리게스", 130], ["레이예스", 180]], aq: ["이이무라", 20] },
  { team: "삼성", aq: ["오러클린", 20], newAq: true, out: ["페덱", "사토시"] },
  { team: "키움", renewed: [["알칸타라", 110], ["데이비슨", 110], ["히우라", 80]], aq: ["후쿠타니", 20], newAq: true, out: ["유토"] },
  { team: "한화", signed: [["왓슨", 100], ["숄튼스", 87.5]], aq: ["왕옌청", 30], out: ["화이트", "짐머맨"] }
];
