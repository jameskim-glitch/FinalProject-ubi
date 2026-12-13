// 회원 조건은 서버가 전달하는 명칭(예: 청년+장애인)과 기존 코드를 모두 받는다.
const memberGroups = {
  0: "일반", 1: "노인", 2: "청년", 3: "아동",
  4: "노인+장애인", 5: "청년+장애인", 6: "아동+장애인", 7: "장애인",
  A: "임산부", B: "임산부+장애인", C: "임산부+청년",
  D: "임산부+아동", E: "임산부+노인", F: "임산부+노인+장애인",
};

export const standardKeywordMap = {
  일반: ["일반", "전체", "전국민", "전 국민", "누구나", "전 연령", "모든 연령"],
  노인: ["노인", "노년", "어르신"],
  청년: ["청년"],
  아동: ["아동", "영유아", "어린이"],
  장애인: ["장애인", "장애"],
  임산부: ["임산부", "임신", "출산"],
};

export function targetLabels(item) {
  return [item.lifeNmArray, item.trgterIndvdlNmArray]
    .flatMap((raw) => (Array.isArray(raw) ? raw : [raw]))
    .flatMap((value) => typeof value === "string" ? value.split(/[,|;/]/) : [])
    .map((label) => label.trim())
    .filter((label) => label && label !== "-" && label !== "정보 없음");
}

// 회원 추천에서는 미분류·공통 공고도 남기고, 직접 지정한 대상은 명시된 태그만 검색한다.
export function matchesStandard(item, standard, profile = false) {
  if (standard == null || standard === "전체" || standard === "") return true;
  const name = Object.hasOwn(memberGroups, standard) ? memberGroups[standard] : String(standard);
  const keywords = name.split("+").flatMap((group) =>
    Object.hasOwn(standardKeywordMap, group) ? standardKeywordMap[group] : []
  );
  if (!keywords.length) return profile;

  const labels = targetLabels(item);
  if (profile && (!labels.length || labels.some((s) => standardKeywordMap.일반.includes(s)))) {
    return true;
  }
  if (name === "일반") {
    return labels.some((s) => standardKeywordMap.일반.includes(s));
  }
  return labels.some((label) => keywords.some((keyword) => label.includes(keyword)));
}

export function filterBenefitsByStandard(list, memberStandard, token, showAll) {
  if (!token || showAll) return list;
  return list.filter((item) => matchesStandard(item, memberStandard, true));
}
