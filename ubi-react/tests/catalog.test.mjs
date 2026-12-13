import test from "node:test";
import assert from "node:assert/strict";
import {
  applyAllFilters, catalogPage, catalogRegion, dateLabel, koreaToday,
} from "../src/utils/applyAllFilters.js";
import { filterBenefitsByStandard, matchesStandard } from "../src/utils/filterBenefitsByStandard.js";

const rows = [
  { id: "city", source: "bokjiro", title: "월세 지원", region: "경기도 고양특례시",
    regionCity: "경기도", regionDistrict: "고양특례시", updatedAt: "2026-01-20",
    lifeNmArray: "청년, 중장년", intrsThemaNmArray: ["주거"], trgterIndvdlNmArray: ["장애인"] },
  { id: "shared", source: "bokjiro", title: "돌봄", regionCity: "경기",
    regionDistrict: "", updatedAt: "2025-12-31", lifeNmArray: ["영유아"] },
  { id: "policy", source: "youth", lifeNmArray: ["청년"], regionCity: "", endDate: "2026-01-23" },
  { id: "post", source: "job", regionCity: "서울특별시", regionDistrict: "강서구",
    startDate: "2026-01-01", endDate: "2026-01-21" },
  { id: "seoul", source: "seoul", regionCity: "서울", regionDistrict: "은평구",
    lifeNmArray: ["일반"], startDate: "2026-01-11", endDate: "2026-01-22" },
];
const ids = (options, auth) => applyAllFilters(rows, options, auth).map((row) => row.id);

test("비회원은 전국 기본값으로 지역 미상 청년 정책도 찾을 수 있다", () => {
  assert.deepEqual(ids({ serviceType: "청년" }), ["city", "policy"]);
  assert.deepEqual(ids({ category: "구인" }), ["post"]);
  assert.deepEqual(ids({ serviceType: "일반" }), ["seoul"]);
  assert.deepEqual(ids({ serviceType: "장애인" }), ["city"]);
  assert.deepEqual(ids({ serviceType: "아동" }), ["shared"]);
  assert.deepEqual(ids({ serviceType: "노인" }), []);
});

test("지도에서 고른 시군구와 시도 공통 결과를 합치고 타 지역·미상은 제외한다", () => {
  const location = { regionCity: "경기", regionDistrict: "고양시 덕양구" };
  assert.deepEqual(ids({}, location), ["city", "shared"]);
  assert.deepEqual(ids({ keyword: "고양시 월세지원 주거" }, location), ["city"]);
  assert.deepEqual(ids({}, { regionCity: "서울" }), ["seoul", "post"]);
  assert.deepEqual(ids({}, { regionCity: "서울", regionDistrict: "강서구" }), ["post"]);
  assert.equal(catalogRegion("전라북도", "전주시 완산구").region, "전북특별자치도 전주시");
  assert.deepEqual(catalogRegion("경기", "고양시덕양구"), catalogRegion("경기도", "고양특례시"));
  assert.equal(catalogRegion("세종", "세종시").region, "세종특별자치시");
});

test("회원 조건 추천과 사용자가 직접 지정한 검색 대상을 구별한다", () => {
  const auth = { token: "test", memberStandard: "임산부+청년" };
  assert.deepEqual(ids({ serviceType: "내 조건" }, auth), ["city", "seoul", "post", "policy"]);
  assert.deepEqual(ids({ serviceType: "아동" }, auth), ["shared"]);
  assert.equal(matchesStandard({ lifeNmArray: ["임신·출산"] }, "A"), true);
  assert.equal(matchesStandard({}, "일반"), false);
  assert.equal(matchesStandard({}, "일반", true), true);
  assert.equal(matchesStandard({ lifeNmArray: "영유아" }, "일반", true), false);
  assert.equal(matchesStandard({ lifeNmArray: "청년" }, "알 수 없음"), false);
  assert.equal(filterBenefitsByStandard(rows, "청년", "test", true), rows);
  assert.equal(filterBenefitsByStandard(rows, "청년", null, false), rows);
});

test("접수 시작일 또는 수정일로 정렬하고 미확인 항목은 양방향 모두 맨 뒤에 둔다", () => {
  assert.deepEqual(ids({ sortOrder: "latest" }), ["city", "seoul", "post", "shared", "policy"]);
  assert.deepEqual(ids({ sortOrder: "oldest" }), ["shared", "post", "seoul", "city", "policy"]);
  assert.equal(rows[0].id, "city");
});

test("접수 종료 여부는 한국 날짜 기준이며 복지로 수정일을 마감일로 쓰지 않는다", () => {
  const today = koreaToday(new Date("2026-01-21T15:00:00Z"));
  assert.equal(today, "2026-01-22");
  assert.deepEqual(ids({ today, hideClosed: true }), ["city", "seoul", "shared", "policy"]);
  assert.match(dateLabel(rows[3], today), /접수 종료/);
  assert.equal(dateLabel(rows[4], today), "2026-01-22까지");
  assert.equal(dateLabel({ ...rows[0], endDate: rows[0].updatedAt }, today), "수정일 · 2026-01-20");
  assert.match(dateLabel({ ...rows[0], receptionEnd: "2026-01-12" }, today), /접수 종료/);
  assert.equal(dateLabel({ endDate: "-" }, today), "접수 기간 확인 필요");
});

test("필터 변경이나 목록 축소로 페이지 범위를 벗어나도 항목을 누락하지 않는다", () => {
  assert.deepEqual(catalogPage(rows, 99, 2), { page: 3, total: 3, items: [rows[4]] });
  assert.equal(catalogPage(rows, -1).page, 1);
  assert.deepEqual(catalogPage([], 3), { page: 1, total: 0, items: [] });
});
