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
    [youth]: { result: { totalCount: 0, youthPolicyList: [] } },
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
    return typeof body === "function" ? body() : body;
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
    [youth]: { result: { totalCount: 1, youthPolicyList: [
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
  responses[youth] = { result: { totalCount: 0, youthPolicyList: [] } };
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

const youthPage = page => `/api/welfare-curl/youth-policy?pageNum=${page}&pageSize=100`;
const policyRows = (start, count) => Array.from({ length: count }, (_, i) => ({
  plcyNo: String(start + i), plcyNm: `정책 ${start + i}`, zipCd: "41281",
}));
const pageBody = (totalCount, rows, meta = {}) => ({ result: { totalCount, youthPolicyList: rows, ...meta } });
const policyIds = state => state.data.filter(row => row.source === "youth").map(row => row.id);

test("201건을 세 페이지에서 빠짐없이 가져오고 첫 페이지는 한 번만 요청한다", async () => {
  const { state, calls } = setup({
    [youthPage(1)]: pageBody("201", policyRows(1, 100)),
    [youthPage(2)]: pageBody(201, policyRows(101, 100)),
    [youthPage(3)]: pageBody(201, policyRows(201, 1)),
  });
  await state.retry();
  assert.equal(policyIds(state).length, 201);
  assert.equal(state.data[100].regionCity, "경기도");
  assert.equal(state.data[100].regionDistrict, "고양특례시");
  assert.equal(policyIds(state).at(-1), "youth-201");
  assert.deepEqual(calls.filter(url => url.includes("youth-policy")), [1, 2, 3].map(youthPage));
  assert.deepEqual(state.failedSources, []);
  await state.retry();
  assert.equal(calls.length, 6);
});

test("정확히 200건일 때 불필요한 빈 세 번째 페이지를 요청하지 않는다", async () => {
  const { state, calls } = setup({ [youth]: pageBody(200, policyRows(1, 100)),
    [youthPage(2)]: pageBody(200, policyRows(101, 100)) });
  await state.retry();
  assert.equal(policyIds(state).length, 200);
  assert.ok(!calls.includes(youthPage(3)));
  assert.deepEqual(state.failedSources, []);
});

test("페이지 간 중복은 정책번호로 제거하되 동명이정책은 유지하고 완전한 결과로 캐시하지 않는다", async () => {
  const first = policyRows(1, 100);
  const second = [{ ...first[0], plcyNo: 1, plcyNm: "중복 제목" }, { plcyNo: "101", plcyNm: first[0].plcyNm }];
  const { state, responses, calls } = setup({ [youth]: pageBody(102, first), [youthPage(2)]: pageBody(102, second) });
  await state.retry();
  assert.equal(policyIds(state).length, 101);
  assert.equal(state.data.filter(row => row.title === first[0].plcyNm).length, 2);
  assert.equal(state.data[0].title, first[0].plcyNm);
  assert.deepEqual(state.failedSources, ["youth"]);
  responses[youthPage(2)] = pageBody(102, policyRows(101, 2));
  const previousCalls = calls.length;
  await state.retry();
  assert.deepEqual(calls.slice(previousCalls), [youth, youthPage(2)]);
  assert.equal(policyIds(state).length, 102);
  assert.deepEqual(state.failedSources, []);
});

test("중간 페이지 실패에도 이후 페이지와 다른 출처를 보존하고 재시도로 복구한다", async () => {
  const { state, responses, calls } = setup({ [youth]: pageBody(301, policyRows(1, 100)),
    [youthPage(2)]: new Error("timeout"), [youthPage(3)]: pageBody(301, policyRows(201, 100)),
    [youthPage(4)]: pageBody(301, policyRows(301, 1)), [seoul]: [{ SVCID: "s", SVCNM: "서울" }] });
  await state.retry();
  assert.equal(policyIds(state).length, 201);
  assert.ok(policyIds(state).includes("youth-301"));
  assert.equal(state.data[0].source, "seoul");
  assert.deepEqual(state.failedSources, ["youth"]);
  assert.equal(state.error, null);
  responses[youthPage(2)] = pageBody(301, policyRows(101, 100));
  const before = calls.length;
  await state.retry();
  assert.deepEqual(calls.slice(before), [1, 2, 3, 4].map(youthPage));
  assert.deepEqual(state.failedSources, []);
  assert.equal(policyIds(state).length, 301);
});

test("만료 후 실패해도 마지막 정상 스냅샷을 보존하고 복구 후 새 데이터로 교체한다", async () => {
  const { state, responses, expire } = setup({ [youth]: pageBody(101, policyRows(1, 100)),
    [youthPage(2)]: pageBody(101, policyRows(101, 1)) });
  await state.retry();
  expire();
  responses[youthPage(2)] = new Error("timeout");
  await state.retry();
  assert.equal(policyIds(state).length, 101);
  assert.deepEqual(state.failedSources, ["youth"]);
  assert.deepEqual(state.staleSources, ["youth"]);
  responses[youth] = pageBody(0, []);
  await state.retry();
  assert.deepEqual(policyIds(state), []);
  assert.deepEqual(state.staleSources, []);
  assert.deepEqual(state.failedSources, []);
});

test("첫 페이지의 잘못된 전체 건수는 0건이 아니며 실패로 남는다", async () => {
  for (const total of [undefined, null, "", "abc", -1, 0.5, true, Infinity]) {
    const { state } = setup({ [youth]: pageBody(total, []) });
    await state.retry();
    assert.deepEqual(state.failedSources, ["youth"], String(total));
    assert.equal(state.error, null);
  }
});

test("누락된 정책번호, 제목, 중간 페이지 잘림 및 전체 건수 변경을 정상 처리로 간주하지 않는다", async () => {
  const { state } = setup({ [youth]: pageBody(103, policyRows(1, 100)),
    [youthPage(2)]: pageBody(104, [{ plcyNm: "번호 없음" }, { plcyNo: "102" }, { plcyNo: "103", plcyNm: "유효" }]) });
  await state.retry();
  assert.equal(policyIds(state).length, 101);
  assert.ok(!policyIds(state).includes("youth-102"));
  assert.deepEqual(state.failedSources, ["youth"]);
  const truncated = setup({ [youth]: pageBody(102, policyRows(1, 100)), [youthPage(2)]: pageBody(102, policyRows(101, 1)) });
  await truncated.state.retry();
  assert.deepEqual(truncated.state.failedSources, ["youth"]);
});

test("첫 페이지가 계속 반복되면 추가 수집을 중지한다", async () => {
  const first = policyRows(1, 100);
  const { state, calls } = setup({ [youth]: pageBody(901, first),
    [youthPage(2)]: pageBody(901, first), [youthPage(3)]: pageBody(901, first),
    [youthPage(4)]: pageBody(901, first) });
  await state.retry();
  assert.equal(policyIds(state).length, 100);
  assert.deepEqual(state.failedSources, ["youth"]);
  assert.equal(calls.filter(url => url.includes("youth-policy")).length, 4);
});

test("페이지 번호 불일치와 명시적 partial 응답을 실패로 표시한다", async () => {
  const { state } = setup({ [youth]: pageBody(101, policyRows(1, 100), { partial: true }),
    [youthPage(2)]: pageBody(101, policyRows(101, 1), { pageNum: 1 }) });
  await state.retry();
  assert.equal(policyIds(state).length, 100);
  assert.deepEqual(state.failedSources, ["youth"]);
});

test("병렬 응답이 뒤섞여도 호출 상한과 페이지 순서를 유지한다", async () => {
  let active = 0, maximum = 0;
  const state = {};
  const create = createBenefitState(async url => {
    if (url === bokjiro) return { servList: [] };
    if (!url.includes("youth-policy")) return [];
    const page = Number(new URL(url, "https://fixture.invalid").searchParams.get("pageNum"));
    active++;
    maximum = Math.max(maximum, active);
    await new Promise(resolve => setTimeout(resolve, page === 2 ? 15 : 1));
    active--;
    return pageBody(501, policyRows((page - 1) * 100 + 1, page === 6 ? 1 : 100));
  });
  Object.assign(state, create(next => Object.assign(state, next)));
  await state.retry();
  assert.equal(maximum, 3);
  assert.deepEqual(policyIds(state), policyRows(1, 501).map(row => "youth-" + row.plcyNo));
  assert.deepEqual(state.failedSources, []);
});

test("페이지 상한을 초과한 전체 건수로 추가 요청을 시작하지 않는다", async () => {
  const { state, calls } = setup({ [youth]: pageBody(99999999, policyRows(1, 100)) });
  await state.retry();
  assert.deepEqual(calls.filter(url => url.includes("youth-policy")), [youth]);
  assert.deepEqual(state.failedSources, ["youth"]);
  assert.equal(policyIds(state).length, 100);
});

test("시간 예산이 끝나면 새 요청을 중단하고 다음 시도에서 첫 페이지부터 복구한다", async () => {
  const { state, responses, calls, expire } = setup({
    [youth]: () => {
      expire();
      return pageBody(101, policyRows(1, 100));
    },
  });
  await state.retry();
  assert.equal(calls.length, 4);
  assert.deepEqual(state.failedSources, ["youth"]);
  assert.equal(policyIds(state).length, 100);
  responses[youth] = pageBody(1, policyRows(999, 1));
  await state.retry();
  assert.deepEqual(calls.slice(4), [youth]);
  assert.deepEqual(policyIds(state), ["youth-999"]);
  assert.deepEqual(state.failedSources, []);
});

test("긴 문자열 정책번호는 구별하고 같은 페이지의 중복·잘못된 행에는 임시 번호를 붙이지 않는다", async () => {
  const ids = ["20260810005400113328", "20260810005400113329"];
  const rows = [
    null, {}, { plcyNo: Number(ids[0]), plcyNm: "정밀도 유실" },
    { plcyNo: ids[0], plcyNm: "  " },
    ...ids.map(plcyNo => ({ plcyNo, plcyNm: "동일 제목" })),
    { plcyNo: " " + ids[1], plcyNm: "중복" }, { plcyNo: "", plcyNm: "미상" },
  ];
  const { state } = setup({ [youth]: pageBody(rows.length, rows) });
  await state.retry();
  assert.deepEqual(policyIds(state), ids.map(id => "youth-" + id));
  assert.deepEqual(state.failedSources, ["youth"]);
  assert.equal(state.data[1].apiServiceId, state.data[1].id);
});

test("페이지 오류를 각각 감지하고 실패 출처만 재조회한다", async () => {
  for (const bad of [
    "<!doctype html>", pageBody(101, {}), pageBody(101, []), pageBody(102, policyRows(101, 1)),
    pageBody(101, policyRows(101, 1), { pageNum: 1 }),
    pageBody(101, policyRows(101, 1), { pageSize: 50 }),
    pageBody(101, policyRows(101, 1), { partial: true }),
    { ...pageBody(101, policyRows(101, 1)), partial: true },
  ]) {
    const { state, responses, calls } = setup({
      [youth]: pageBody(101, policyRows(1, 100)), [youthPage(2)]: bad,
    });
    await state.retry();
    assert.deepEqual(state.failedSources, ["youth"]);
    assert.equal(state.error, null);
    assert.ok(policyIds(state).includes("youth-100"));
    responses[youthPage(2)] = pageBody(101, policyRows(101, 1));
    const next = state.retry();
    assert.equal(state.retry(), next);
    await next;
    assert.deepEqual(calls.slice(5), [youth, youthPage(2)]);
    assert.deepEqual(state.failedSources, []);
    assert.equal(policyIds(state).length, 101);
  }
});

test("만료된 0건 응답이 새 부분 결과를 가리지 않고 반복 실패 때만 이전 자료로 표시된다", async () => {
  const { state, responses, expire } = setup();
  await state.retry();
  expire();
  responses[youth] = pageBody(101, policyRows(1, 100));
  responses[youthPage(2)] = new Error("연결 실패");
  await state.retry();
  assert.equal(policyIds(state).length, 100);
  assert.deepEqual(state.staleSources, []);
  responses[youth] = new Error("연결 실패");
  await state.retry();
  assert.equal(policyIds(state).length, 100);
  assert.deepEqual(state.staleSources, ["youth"]);
  responses[youth] = pageBody(0, []);
  await state.retry();
  assert.deepEqual(policyIds(state), []);
  assert.deepEqual(state.failedSources, []);
  assert.deepEqual(state.staleSources, []);
});

test("연속 장애에서는 요청 수를 제한하고 응답한 다른 출처는 보존한다", async () => {
  const { state, calls } = setup({
    [youth]: pageBody(3000, policyRows(1, 100)),
    [job]: [{ jobTitle: "일자리" }],
  });
  await state.retry();
  assert.deepEqual(calls.filter(url => url.includes("youth-policy")), [1, 2, 3, 4, 5, 6, 7].map(youthPage));
  assert.deepEqual(state.failedSources, ["youth"]);
  assert.equal(state.data.at(-1).source, "job");
  assert.equal(state.loading, false);
});
