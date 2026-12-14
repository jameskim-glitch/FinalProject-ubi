import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { regionKey } from "../src/explorer/regions.js";
import cityDistrictMap from "../src/constants/cityDistrictMap.js";
import { youthRegion } from "../src/utils/youthRegions.js";
import { applyAllFilters } from "../src/utils/applyAllFilters.js";

const row = (id, item) => ({ id, source: "youth", title: `정책 ${id}`, lifeNmArray: ["청년"], ...youthRegion(item) });
const regions = item => youthRegion(item).regionAreas.map(area => area.region);

test("거주 코드 우선, 특례시·시 단위·광역시 구별, 구·신 코드 호환", () => {
  assert.deepEqual(regions({ zipCd: "41281, 41285, 41280", pblancAdres: "서울 종로구" }), ["경기도 고양특례시"]);
  assert.deepEqual(regions({ zipCd: "11140,26110" }), ["서울특별시 중구", "부산광역시 중구"]);
  assert.deepEqual(regions({ zipCd: [42110, 51110, 45111, 52111] }), ["강원특별자치도 춘천시", "전북특별자치도 전주시"]);
  assert.deepEqual(regions({ zipCd: "47720,27720,36110" }), ["대구광역시 군위군", "세종특별자치시"]);
  assert.deepEqual(regions({ zipCd: "41591,41593,41595,41597" }), ["경기도 화성시"]);
  assert.deepEqual(regions({ zipCd: "41192,41194,41196" }), ["경기도 부천시"]);
});

test("공고 주소는 명시적이고 해석 가능한 지역만 보조 분류하며 URL이나 기관 소재지는 추측하지 않는다", () => {
  const address = youthRegion({ pblancAdres: "경기 고양시 덕양구" });
  assert.equal(address.regionCity, "경기도");
  assert.equal(address.regionDistrict, "고양특례시");
  assert.equal(address.regionSource, "noticeAddress");
  assert.match(address.region, /공고 주소 기준/);
  for (const item of [{}, { pblancAdres: "https://seoul.go.kr/post" }, { pblancAdres: "서울시청" },
    { pblancAdres: "서울 고양시" }, { zipCd: "99999", pblancAdres: "서울" }, { zipCd: "00000" }]) {
    assert.equal(youthRegion(item).regionScope, "unknown");
  }
  assert.deepEqual(youthRegion({ zipCd: "41281,99999" }).regionUnknownCodes, ["99999"]);
});

test("지역이 여러 곳인 정책은 각 해당 지역에서 한 건으로 검색되며 다른 구역에 노출되지 않는다", () => {
  const data = [row("multi", { zipCd: "41281,41480,11380" }), row("province", { zipCd: "41000" }),
    row("all", { pblancAdres: "전국" }), row("unknown", { pblancAdres: "https://example.org" }),
    row("other", { zipCd: "26110" }), row("sameProvince", { zipCd: "41281,41480" })];
  const ids = (regionCity, regionDistrict, options = {}) => applyAllFilters(data, options, { regionCity, regionDistrict }).map(r => r.id);
  assert.deepEqual(ids("경기", "고양시"), ["multi", "province", "all", "sameProvince"]);
  assert.deepEqual(ids("경기", "파주시"), ["multi", "province", "all", "sameProvince"]);
  assert.deepEqual(ids("경기", "김포시"), ["province", "all"]);
  assert.deepEqual(ids("서울", "은평구"), ["multi", "all"]);
  assert.deepEqual(ids("서울", "종로구"), ["all"]);
  assert.deepEqual(ids("부산", "중구"), ["all", "other"]);
  assert.equal(ids("", "").length, data.length);
  assert.deepEqual(ids("", "", { keyword: "파주시" }), ["multi", "sameProvince"]);
});

test("요약에서 생략된 네 번째 지역도 키워드와 지역 필터에 포함된다", () => {
  const item = row("long", { zipCd: "11110,11140,11170,11380" });
  assert.match(item.region, /외 1곳/);
  assert.equal(applyAllFilters([item], { keyword: "은평구" }).length, 1);
  assert.equal(applyAllFilters([item], {}, { regionCity: "서울", regionDistrict: "은평구" }).length, 1);
});

test("저장소의 모든 행정경계 코드가 지도와 지역 선택 메뉴에서 같은 시군구로 연결된다", async () => {
  const path = new URL("../public/TL_SCCO_SIG_KDJ.json", import.meta.url);
  const { features } = JSON.parse(await readFile(path, "utf8"));
  assert.ok(features.length > 0);
  for (const { properties: { SIG_CD, FULL_NM_CLEAN } } of features) {
    const item = youthRegion({ zipCd: SIG_CD });
    assert.equal(regionKey(item.region), regionKey(FULL_NM_CLEAN), SIG_CD);
    assert.ok(Object.hasOwn(cityDistrictMap, item.regionCity));
    if (item.regionDistrict) assert.ok(cityDistrictMap[item.regionCity].includes(item.regionDistrict), SIG_CD);
  }
});

test("명시된 지역 필드와 공고 주소의 우선순위를 지키고 주소 원문을 보존한다", () => {
  const item = youthRegion({ ctpvNm: "전라북도", sggNm: "전주시 완산구", pblancAdres: "서울시 마포구" });
  assert.equal(item.region, "전북특별자치도 전주시");
  assert.equal(item.noticeAddress, "서울시 마포구");
  assert.equal(item.regionSource, "regionFields");
  assert.deepEqual(regions({ pblancAdres: "서울시 마포구 월드컵로 1" }), ["서울특별시 마포구"]);
  assert.deepEqual(regions({ pblancAdres: "경기도 고양시덕양구" }), ["경기도 고양특례시"]);
  assert.deepEqual(regions({ pblancAdres: "강원도 춘천시" }), ["강원특별자치도 춘천시"]);
  assert.deepEqual(regions({ pblancAdres: "경기도 광주시" }), ["경기도 광주시"]);
  assert.deepEqual(regions({ pblancAdres: "광주 북구" }), ["광주광역시 북구"]);
  assert.deepEqual(regions({ regionCity: "제주", regionDistrict: "서귀포시" }), ["제주특별자치도 서귀포시"]);
  assert.deepEqual(regions({ zipCd: "41480", regionCity: "서울", regionDistrict: "강남구" }), ["경기도 파주시"]);
});

test("시도 공통과 시군구 중복은 하나로 합치고 전국과 미상은 분리한다", () => {
  const codes = "11000,26000,27000,28000,29000,30000,31000,36000,41000,51000,43000,44000,52000,46000,47000,48000,50000";
  assert.equal(youthRegion({ zipCd: codes }).regionScope, "nationwide");
  assert.deepEqual(regions({ zipCd: "41281,41000,41480,41000" }), ["경기도"]);
  const items = [row("nation", { zipCd: codes }), row("unknown", { zipCd: "99999" }),
    row("partial", { zipCd: "41281,99999" })];
  const ids = area => applyAllFilters(items, {}, area).map(item => item.id);
  assert.deepEqual(ids({ regionCity: "경기", regionDistrict: "고양시 덕양구" }), ["nation", "partial"]);
  assert.deepEqual(ids({ regionCity: "서울", regionDistrict: "중구" }), ["nation"]);
  assert.deepEqual(ids({}), ["nation", "unknown", "partial"]);
});
