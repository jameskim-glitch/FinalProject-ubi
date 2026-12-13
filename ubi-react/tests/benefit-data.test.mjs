import test from "node:test";
import assert from "node:assert/strict";
import { createBenefitState } from "../src/hook/welfareService/benefitData.js";

const seoul = "/api/services";
const youth = "/api/welfare-curl/youth-policy?pageNum=1&pageSize=100";
const job = "/api/facilityjob";
const bokjiro = "/api/welfare-curl/welfare-list/all";

function setup(overrides = {}) {
  const responses = {
    [seoul]: [],
    [youth]: { result: { youthPolicyList: [] } },
    [job]: [],
    [bokjiro]: { servList: [] },
    ...overrides,
  };
  const calls = [];
  let time = 1;
  const state = {};
  const create = createBenefitState(async (url) => {
    calls.push(url);
    const body = responses[url];
    if (body instanceof Error) throw body;
    return body;
  }, () => time);
  Object.assign(state, create((next) => Object.assign(state, next)));
  return { state, responses, calls, expire: () => { time += 31 * 60 * 1000; } };
}

test("최종 수정일은 복지로의 마감일과 구분하고 대상·주제·지역 정보를 보존한다", async () => {
  const { state } = setup({
    [bokjiro]: { servList: [{
      servId: "WLF01", servNm: "교통비 지원", ctpvNm: "경기", sggNm: "고양시",
      lastModYmd: 20261211, lifeNmArray: ["청년, 노년", "청년"],
      trgterIndvdlNmArray: "장애인", intrsThemaNmArray: " 교통 | 고용 ",
    }] },
  });
  await state.retry();
  const [benefit] = state.data;
  assert.equal(benefit.servId, "WLF01");
  assert.equal(benefit.regionCity, "경기도");
  assert.match(benefit.regionDistrict, /^고양/);
  assert.equal(benefit.updatedAt, "2026-12-11");
  assert.equal(benefit.endDate, "-");
  assert.equal(benefit.receptionEnd, null);
  assert.deepEqual(benefit.lifeNmArray, ["청년", "노년"]);
  assert.deepEqual(benefit.trgterIndvdlNmArray, ["장애인"]);
  assert.deepEqual(benefit.intrsThemaNmArray, ["교통", "고용"]);
});

test("서버 DTO의 접수 기간과 구인 지역을 읽고 청년 정책은 필터 전 상태로 보관한다", async () => {
  const { state } = setup({
    [seoul]: [{
      SVCID: "S01", SVCNM: "음악 강좌", AREANM: "종로구",
      RCPTBGNDT: "2024-02-29 09:00", RCPTENDDT: "20250229",
      SVCOPNENDDT: "20260301", SVCURL: "https://example.org/s",
    }],
    [youth]: { result: { youthPolicyList: [
      { plcyNo: 12, plcyNm: "청년 일자리", rceptEndDate: "2026.10.13" },
    ] } },
    [job]: [{
      jobTitle: "복지시설 근무", regionCity: "경기", regionDistrict: "파주시",
      jobEndDate: "20261018", apiSource: "API2", apiSourceUrl: "javascript:invalid",
    }],
  });
  await state.retry();
  const [lecture, policy, posting] = state.data;
  assert.equal(lecture.startDate, "2024-02-29");
  assert.equal(lecture.endDate, "-");
  assert.equal(lecture.link, "https://example.org/s");
  assert.equal(policy.id, "youth-12");
  assert.equal(policy.endDate, "2026-10-13");
  assert.deepEqual(policy.lifeNmArray, ["청년"]);
  assert.equal(posting.region, "경기도 파주시");
  assert.equal(posting.endDate, "2026-10-18");
  assert.equal(posting.link, null);
});

test("동시 호출은 공유하고 정상 빈 목록을 재사용하다가 만료되면 다시 요청한다", async () => {
  const { state, calls, expire } = setup();
  const first = state.retry();
  assert.equal(first, state.retry());
  assert.equal(state.loading, true);
  await first;
  await state.retry();
  assert.equal(state.error, null);
  assert.equal(state.loading, false);
  assert.deepEqual(state.failedSources, []);
  assert.deepEqual(state.data, []);
  assert.equal(calls.length, 4);
  expire();
  await state.retry();
  assert.equal(calls.length, 8);
});

test("HTML, 요청 오류, 잘못된 목록은 실제 0건과 구분하고 실패 출처만 복구한다", async () => {
  const { state, calls, responses } = setup({
    [bokjiro]: "<!doctype html>", [youth]: new Error("연결 실패"),
    [seoul]: { error: "timeout" }, [job]: [{ jobTitle: "보조 인력" }],
  });
  await state.retry();
  assert.equal(state.error, null);
  assert.deepEqual(state.failedSources, ["seoul", "youth", "bokjiro"]);
  assert.equal(state.data.length, 1);
  responses[seoul] = [];
  responses[youth] = { result: { youthPolicyList: [] } };
  responses[bokjiro] = { servList: [{ servId: "WLF123", servNm: "주거 지원" }] };
  await state.retry();
  assert.deepEqual(calls.slice(4), [seoul, youth, bokjiro]);
  assert.deepEqual(state.failedSources, []);
  assert.deepEqual(state.data.map((item) => item.title), ["보조 인력", "주거 지원"]);
});

test("모든 출처가 실패하면 오류를 반환하고 다음 요청을 차단하지 않는다", async () => {
  const { state, calls, responses } = setup({
    [seoul]: null, [bokjiro]: {}, [job]: "bad", [youth]: { result: null },
  });
  await state.retry();
  assert.ok(state.error instanceof Error);
  assert.equal(state.failedSources.length, 4);
  assert.equal(state.loading, false);
  responses[seoul] = [];
  await state.retry();
  assert.equal(calls.length, 8);
  assert.equal(state.error, null);
  assert.equal(state.failedSources.length, 3);
});

test("덜 받은 자료는 유효한 행만 표시하고 재조회로 교체한다", async () => {
  const row = { servId: "WLF1", servNm: "돌봄 서비스" };
  const { state, calls, responses } = setup({ [bokjiro]: { servList: [row, null, {}] } });
  await state.retry();
  assert.deepEqual(state.failedSources, ["bokjiro"]);
  assert.equal(state.data.length, 1);
  responses[bokjiro] = { servList: [row] };
  await state.retry();
  assert.deepEqual(calls.slice(4), [bokjiro]);
  assert.deepEqual(state.failedSources, []);
  assert.equal(state.data.length, 1);
});
