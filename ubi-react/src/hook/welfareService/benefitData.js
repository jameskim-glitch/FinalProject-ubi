import { normalizeRegion } from "../../utils/regionUtils.js";
import { loadYouthPages } from "./youthPages.js";
import { youthRegion } from "../../utils/youthRegions.js";

const text = (value) =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";

function labels(value) {
  const entries = [value].flat().flatMap((item) => text(item).split(/[,|;/]/));
  return [...new Set(entries.map((s) => s.trim()).filter(Boolean))];
}

// UTC 변환으로 날짜가 바뀌지 않도록 제공 기관에서 보낸 연·월·일만 사용한다.
function dateOf(value) {
  const match = text(value).match(/^(\d{4})[-./]?(\d{2})[-./]?(\d{2})(?:$|[ T]|\d{6}$)/);
  if (!match) return null;
  const [, y, m, d] = match;
  const iso = [y, m, d].join("-");
  const day = new Date(iso + "T00:00:00Z");
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(iso) ? iso : null;
}

function httpLink(value) {
  const url = text(value);
  return /^https?:\/\/\S+$/i.test(url) ? url : null;
}

function common(id, title, description, from, to, url) {
  const start = dateOf(from);
  const end = dateOf(to);
  const link = httpLink(url);
  return {
    id, apiServiceId: id, title: text(title), description: text(description),
    startDate: start || "-", endDate: end || "-",
    receptionStart: start, receptionEnd: end,
    link, url: link, imageUrl: null,
    lifeNmArray: [], intrsThemaNmArray: [], trgterIndvdlNmArray: [],
  };
}

const sources = {
  seoul: {
    url: "/api/services",
    rows: (body) => body,
    parse(item, index) {
      const id = "seoul-" + (text(item.SVCID) || index);
      const image = httpLink(item.IMGURL);
      return {
        ...common(id, item.SVCNM, item.DTLCONT,
          item.RCPTBGNDT, item.RCPTENDDT, item.SVCURL || item.V_URL),
        ...normalizeRegion("서울특별시", text(item.AREANM)),
        agency: text(item.PLACENM), category: "서울시 복지",
        imageUrl: image, imageProfile: image, lifeNmArray: labels(item.USETGTINFO),
      };
    },
  },
  youth: {
    parse(item) {
      // 정책번호가 없거나 이미 정밀도를 잃은 숫자면 즐겨찾기 ID를 임의로 만들지 않는다.
      const number = item.plcyNo;
      if (typeof number !== "string" && !(Number.isSafeInteger(number) && number >= 0)) return null;
      if (!text(number) || !text(item.plcyNm)) return null;
      const id = "youth-" + text(number);
      return {
        ...common(id, item.plcyNm, item.plcyExplnCn,
          item.rceptStartDate, item.rceptEndDate, item.pblancUrl),
        ...youthRegion(item),
        source: "youth", category: "청년 정책", lifeNmArray: ["청년"],
      };
    },
  },
  job: {
    url: "/api/facilityjob",
    rows: (body) => body,
    parse(item, index) {
      const id = "job-" + text(item.apiSource) + "-" + index;
      return {
        ...common(id, item.jobTitle, item.jobRequirement,
          item.jobStartDate, item.jobEndDate, item.apiSourceUrl),
        ...normalizeRegion(text(item.regionCity || item.ctpvNm),
          text(item.regionDistrict || item.sggNm)),
        category: "복지시설 구인", agency: text(item.jobContact),
      };
    },
  },
  bokjiro: {
    url: "/api/welfare-curl/welfare-list/all",
    rows: (body) => body?.servList,
    parse(item) {
      const servId = text(item.servId);
      return {
        ...common(servId, item.servNm, item.servDgst,
          item.rceptStartDate, item.rceptEndDate, item.servDtlLink),
        ...normalizeRegion(text(item.ctpvNm), text(item.sggNm)),
        servId, category: "지자체복지혜택", agency: text(item.bizChrDeptNm),
        updatedAt: dateOf(item.lastModYmd),
        lifeNmArray: labels(item.lifeNmArray),
        intrsThemaNmArray: labels(item.intrsThemaNmArray),
        trgterIndvdlNmArray: labels(item.trgterIndvdlNmArray),
      };
    },
  },
};

const names = Object.keys(sources);
const ttl = 30 * 60 * 1000;

// 계정이나 검색 조건으로 걸러내기 전의 공개 자료만 출처별로 보관한다.
export function createBenefitState(request, now = Date.now) {
  return (set) => {
    const cache = new Map();
    let inFlight;

    async function fetchSource(name) {
      if (name === "youth") return loadYouthPages(request, now, sources.youth.parse);
      const source = sources[name];
      const body = await request(source.url);
      const rows = source.rows(body);
      if (!Array.isArray(rows)) throw new Error("목록 응답 형식 오류");

      const data = [];
      for (const [index, item] of rows.entries()) {
        if (!item) continue;
        const record = source.parse(item, index);
        if (record.id && record.title) data.push({ ...record, source: name });
      }
      // 정상적인 빈 목록은 캐시하지만 누락된 자료와 실패 응답은 재시도한다.
      const complete = rows.length === data.length && body?.partial !== true;
      return { data, complete };
    }

    function retry() {
      if (inFlight) return inFlight;
      const pending = names.filter((name) => (cache.get(name)?.expires ?? 0) <= now());
      if (!pending.length) return;

      inFlight = Promise.allSettled(pending.map(fetchSource)).then((results) => {
        results.forEach((result, i) => {
          const name = pending[i];
          const previous = cache.get(name);
          const { data, complete } = result.status === "fulfilled"
            ? result.value : { data: [], complete: false };
          // 시점이 다른 페이지를 섞지 않는다. 정상 0건은 이전 목록도 비운다.
          if (!complete && previous?.data.length && (previous.complete || !data.length)) {
            cache.set(name, { ...previous, expires: 0, stale: true });
          } else {
            cache.set(name, { data, complete, expires: complete ? now() + ttl : 0, stale: false });
          }
        });
        const data = names.flatMap((name) => cache.get(name)?.data || []);
        const failedSources = names.filter((name) => !cache.get(name)?.expires);
        const staleSources = names.filter((name) => cache.get(name)?.stale);
        const error = failedSources.length === names.length && !data.length
          ? new Error("복지 정보를 불러오지 못했습니다.")
          : null;
        inFlight = null;
        set({ data, loading: false, failedSources, staleSources, error });
      });
      set({ loading: true, error: null });
      return inFlight;
    }

    return { data: [], loading: true, failedSources: [], staleSources: [], error: null, retry };
  };
}
