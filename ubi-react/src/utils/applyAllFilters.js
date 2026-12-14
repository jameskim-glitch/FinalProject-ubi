import { regionKey } from "../explorer/regions.js";
import { normalizeRegion } from "./regionUtils.js";
import { matchesStandard, targetLabels } from "./filterBenefitsByStandard.js";

export function catalogRegion(city, district) {
  if (!city) return normalizeRegion("", "");
  const [province, area] = regionKey([city, district].filter(Boolean).join(" ")).split(" ");
  return normalizeRegion(province, area);
}

function matchesRegion(item, area) {
  if (!area.regionCity) return true;
  if (item.source === "youth" && item.regionScope === "nationwide") return true;
  const regions = item.source === "youth" && Array.isArray(item.regionAreas)
    ? item.regionAreas : [item];
  return regions.some((entry) => {
    const row = catalogRegion(entry.regionCity, entry.regionDistrict);
    return row.regionCity === area.regionCity
      && (!area.regionDistrict || !row.regionDistrict || row.regionDistrict === area.regionDistrict);
  });
}

function categoryOf(item) {
  if (item.source === "job" || item.category?.includes("구인")) return "구인";
  if (["seoul", "bokjiro", "youth"].includes(item.source)
    || ["서울시 복지", "청년 정책", "지자체복지혜택"].includes(item.category)) return "복지 혜택";
  return "기타";
}

const clean = (value) => String(value ?? "").toLowerCase().normalize("NFC")
  .replaceAll("특례시", "시").replace(/\s+/g, "");

function matchesKeyword(item, words) {
  if (!words.length) return true;
  const areas = Array.isArray(item.regionAreas) ? item.regionAreas.map(area => area.region) : [];
  const text = [item.title, item.description, item.region, item.category, item.noticeAddress,
    item.intrsThemaNmArray, ...areas, ...targetLabels(item)].map(clean).join(" ");
  return words.every((word) => text.includes(word));
}

export function koreaToday(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(now);
}

// 데이터 계층이 검증한 ISO 일자만 사용한다. 복지로 최종수정일은 접수 기한이 아니다.
const dateKey = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";
const deadline = (item) => dateKey(item.source === "bokjiro" ? item.receptionEnd : item.endDate);

export function dateLabel(item, today) {
  const end = deadline(item);
  if (end) return end < today ? "접수 종료 · " + end : end + "까지";
  if (dateKey(item.updatedAt)) return "수정일 · " + item.updatedAt;
  if (dateKey(item.startDate)) return "접수 시작 · " + item.startDate;
  return "접수 기간 확인 필요";
}

export function applyAllFilters(data, options = {}, auth = {}) {
  const { serviceType = "전체", category = "전체", sortOrder = "latest",
    keyword = "", showAll = false, hideClosed = false, today = koreaToday() } = options;
  const words = keyword.trim().split(/\s+/).filter(Boolean).map(clean);
  const profile = serviceType === "내 조건";
  const area = catalogRegion(auth.regionCity, auth.regionDistrict);
  const sortDate = (item) => dateKey(item.startDate) || dateKey(item.updatedAt);
  return data.filter((item) => {
    if (!showAll && !matchesRegion(item, area)) return false;
    if (category !== "전체" && categoryOf(item) !== category) return false;
    if (profile && auth.token && !showAll && !matchesStandard(item, auth.memberStandard, true)) return false;
    if (!profile && !matchesStandard(item, serviceType)) return false;
    if (hideClosed && deadline(item) && deadline(item) < today) return false;
    return matchesKeyword(item, words);
  }).sort((a, b) => {
    const left = sortDate(a);
    const right = sortDate(b);
    if (!left || !right) return Number(Boolean(right)) - Number(Boolean(left));
    return sortOrder === "oldest" ? left.localeCompare(right) : right.localeCompare(left);
  });
}

export function catalogPage(items, requested, size = 16) {
  const total = Math.ceil(items.length / size);
  const page = Math.min(Math.max(1, requested), total || 1);
  return { page, total, items: items.slice((page - 1) * size, page * size) };
}
