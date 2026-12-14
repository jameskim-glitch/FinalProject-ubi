import { districtsByCity } from "../constants/youthDistrictCodes.js";
import { normalizeRegion, normalizeSido } from "./regionUtils.js";
import { regionKey } from "../explorer/regions.js";

const provinceCodes = {
  11000: "서울", 26000: "부산", 27000: "대구", 28000: "인천", 29000: "광주",
  30000: "대전", 31000: "울산", 36000: "세종", 41000: "경기", 42000: "강원",
  43000: "충북", 44000: "충남", 45000: "전북", 46000: "전남", 47000: "경북",
  48000: "경남", 50000: "제주", 51000: "강원", 52000: "전북",
};
const byCode = new Map(Object.entries(provinceCodes).map(([code, city]) => [code, normalizeRegion(city, "")]));
for (const [city, districts] of Object.entries(districtsByCity)) {
  for (const [code, district] of Object.entries(districts)) {
    const area = normalizeRegion(city, district);
    byCode.set(code, area);
    if (code.startsWith("42")) byCode.set("51" + code.slice(2), area);
    if (code.startsWith("45")) byCode.set("52" + code.slice(2), area);
  }
}

// 경계 파일에 없는 영도구와 일반구의 상위 시 코드 등은 명시적으로 대응시킨다.
byCode.set("26200", normalizeRegion("부산", "영도구"));
for (const [alias, code] of Object.entries({
  27720: "47720", 41110: "41111", 41130: "41131", 41170: "41171", 41270: "41271",
  41280: "41281", 41460: "41461", 48120: "48121", 47110: "47111", 45110: "45111",
  52110: "45111", 44130: "44131", 43110: "43111", 41192: "41190", 41194: "41190",
  41196: "41190", 41591: "41590", 41593: "41590", 41595: "41590", 41597: "41590",
})) byCode.set(alias, byCode.get(code));

const byName = new Map([...byCode.values()].map(area => [regionKey(area.region), area]));
const cities = new Set(Object.values(provinceCodes).map(normalizeSido));
const asText = value => typeof value === "string" || typeof value === "number" ? String(value).trim() : "";

function fromAddress(value) {
  // 앞부분의 행정구역만 확인한다. 기관명이나 설명에 포함된 지명을 사용하지 않는다.
  const [head, next = ""] = value.normalize("NFC").split(/\s+/);
  const city = head.replace(/^(서울|부산|인천|대구|울산|대전|세종)시$/, "$1");
  const district = /^(전체|전역)$/.test(next) ? "" : next;
  return byName.get(regionKey(city + " " + district));
}

export function youthRegion(item) {
  const codes = [...new Set([item.zipCd].flat()
    .flatMap(value => asText(value).split(/[,;|\s]+/)).filter(Boolean))];
  const unknown = codes.filter(code => !byCode.has(code));
  const city = asText(item.regionCity) || asText(item.ctpvNm);
  const district = asText(item.regionDistrict) || asText(item.sggNm);
  const address = asText(item.pblancAdres);
  const location = city ? [city, district].filter(Boolean).join(" ") : address;
  // 거주 코드가 낯설어도 공고를 게시한 주소로 덮어쓰지 않는다.
  const source = codes.length ? "residenceCode" : city ? "regionFields" : "noticeAddress";
  const matches = codes.length ? codes.map(code => byCode.get(code)) : [fromAddress(location)];
  const areas = [...new Map(matches.filter(Boolean).map(area => [area.region, area])).values()];
  const whole = new Set(areas.filter(area => !area.regionDistrict).map(area => area.regionCity));
  const nationwide = (!codes.length && /^(전국|전국 대상|전국민|전 국민)$/.test(location))
    || (!unknown.length && whole.size === cities.size);
  const base = {
    regionCity: "", regionDistrict: "", regionSource: source, regionAreas: [],
    regionUnknownCodes: unknown, noticeAddress: address,
  };
  const note = source === "noticeAddress" ? " (공고 주소 기준)" : unknown.length ? " (일부 지역 확인 필요)" : "";
  if (nationwide) return { ...base, region: "전국" + note, regionScope: "nationwide" };
  if (!areas.length) {
    return { ...base, region: "지역 정보 없음", regionScope: "unknown", regionSource: "unknown" };
  }

  // 예를 들어 경기 전체와 고양시가 모두 명시되면 넓은 쪽만 남긴다.
  const regionAreas = areas.filter(area => !area.regionDistrict || !whole.has(area.regionCity));
  const sameCity = regionAreas.every(area => area.regionCity === regionAreas[0].regionCity);
  const summary = regionAreas.slice(0, 3).map(area => area.region).join(", ");
  const more = regionAreas.length > 3 ? " 외 " + (regionAreas.length - 3) + "곳" : "";
  return {
    ...base, regionScope: "regional", regionAreas, region: summary + more + note,
    regionCity: sameCity ? regionAreas[0].regionCity : "",
    regionDistrict: regionAreas.length === 1 ? regionAreas[0].regionDistrict : "",
  };
}
