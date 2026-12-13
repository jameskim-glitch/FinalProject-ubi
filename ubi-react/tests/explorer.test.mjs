import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { regionKey, shapeRegions, fitView, groupBenefits, selectBenefits } from "../src/explorer/regions.js";
import { samples } from "../src/explorer/sample.js";

test("구별로 나뉜 시 경계와 주소 표기를 같은 키로 묶는다", () => {
  for (const name of ["경기 고양시 덕양구", "경기도 고양시일산서구", "경기도 고양특례시"]) {
    assert.equal(regionKey(name), "경기도 고양시");
  }
  assert.equal(regionKey("경북 포항시 북구"), regionKey("경상북도 포항시 남구"));
  assert.equal(regionKey("세종 조치원읍"), "세종특별자치시");
  assert.notEqual(regionKey("서울 중구"), regionKey("부산 중구"));
});

test("저장소의 행정경계를 모두 변환하고 모든 지역에 유효한 화면 배율을 쓴다", async () => {
  const path = new URL("../public/TL_SCCO_SIG_KDJ.json", import.meta.url);
  const areas = shapeRegions(JSON.parse(await readFile(path, "utf8")));
  assert.equal(areas.length, 228);
  assert.equal(areas.filter(a => a.key === "경기도 고양시").length, 1);
  for (const area of areas) {
    assert.match(area.path, /^M[0-9,LMZ-]+Z$/);
    const view = fitView([area], 330, 260);
    assert.ok(Number.isFinite(view.scale) && view.scale > 0);
  }
});

test("같은 키워드와 주제를 두 지역에 적용하고 주제에 맞지 않는 자료를 제외한다", () => {
  const index = groupBenefits(samples);
  const query = region => selectBenefits(index, region, "  청년  ", "주거").map(i => i.title);
  assert.deepEqual(query("경기도 고양시"), ["청년 월세 한시 지원"]);
  assert.deepEqual(query("경기도 파주시"), []);
  assert.equal(selectBenefits(index, "경기도 고양시", "면접 청년", "전체").length, 1);
});

test("광역 공통 혜택은 해당 시도에만 표시하고 같은 공고를 두 번 세지 않는다", () => {
  const a = samples[0];
  const common = { ...a, regionDistrict: "" };
  const index = groupBenefits([a, a, common, { ...common, id: "shared", servId: "shared" }]);
  assert.equal(selectBenefits(index, "경기도 고양시", "", "전체").length, 2);
  assert.equal(selectBenefits(index, "경기도 파주시", "", "전체").length, 2);
  assert.equal(selectBenefits(index, "서울특별시 은평구", "", "전체").length, 0);
});
