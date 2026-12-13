import { normalizeSido } from "../utils/regionUtils.js";

const oldNames = { 강원도: "강원특별자치도", 전라북도: "전북특별자치도" };

// GeoJSON mixes "고양특례시", "고양시덕양구" and "포항시 남구".
// Compare at municipal level. Preserve metropolitan districts (e.g. 부산 중구).
export function regionKey(input = "") {
  const [raw, area = ""] = String(input ?? "").normalize("NFC").trim().split(/\s+/);
  const province = oldNames[raw] || normalizeSido(raw);
  const city = area.replace("특례시", "시").replace(/^(.+?시).+구$/, "$1");
  return [province, province === "세종특별자치시" ? "" : city].filter(Boolean).join(" ");
}

export function shortName(key) {
  return key.split(" ")[1] || key.replace("특별자치시", "시");
}

function tags(value) {
  return (Array.isArray(value) ? value : [value]).flatMap(v =>
    typeof v === "string" ? v.split(/[,|]/).map(tag => tag.trim()).filter(Boolean) : []
  );
}

const themes = [
  ["주거", "house", /월세|임차|주택|주거|전세|이사비|집수리/],
  ["일자리", "case", /고용|취업|면접|직업|일자리|창업|구직/],
  ["건강", "heart", /건강|치료|보건|진료|검진|의료|병원|재활/],
  ["돌봄", "people", /육아|산후|보육|출산|아동|돌봄|돌보미|양육/],
  ["교육", "book", /학습|교육|장학|도서|수강|교재|문화/],
];

export function groupBenefits(data) {
  const byRegion = new Map();
  const seen = new Set();
  for (const row of data) {
    if (row.source !== "bokjiro" && row.category !== "지자체복지혜택") continue;
    const key = regionKey([row.regionCity, row.regionDistrict].filter(Boolean).join(" "));
    if (!key || !row.title) continue;
    const id = row.servId || row.id;
    if (id && seen.has(key + "/" + id)) continue;
    if (id) seen.add(key + "/" + id);
    const labels = [...new Set([...tags(row.lifeNmArray), ...tags(row.trgterIndvdlNmArray), ...tags(row.intrsThemaNmArray)])];
    const [theme, icon] = themes.find(([, , re]) =>
      re.test([row.title, ...labels].join(" "))) || ["생활 지원", "wallet"];
    const words = [row.title, row.description, ...labels, theme].join(" ").toLowerCase();
    if (!byRegion.has(key)) byRegion.set(key, []);
    byRegion.get(key).push({ ...row, key, labels, theme, icon, words });
  }
  return byRegion;
}

export const themesList = ["전체", ...themes.map(t => t[0]), "생활 지원"];

export function selectBenefits(index, key, query, topic) {
  const [province, district] = key.split(" ");
  const local = index.get(key) || [];
  const common = district ? index.get(province) || [] : [];
  const terms = query.toLowerCase().trim().split(/\s+/);
  const ids = new Set(local.map(item => item.servId).filter(Boolean));
  return [...local, ...common.filter(item => !ids.has(item.servId))].filter(item =>
    (topic === "전체" || topic === item.theme) && terms.every(term => item.words.includes(term))
  );
}

function project([lon, lat]) {
  return [Math.round((lon - 124) * 8000), Math.round((39 - lat) * 10000)];
}

export function shapeRegions(geojson) {
  const byName = new Map();
  for (const { properties, geometry } of geojson.features) {
    const key = regionKey(properties.FULL_NM_CLEAN);
    if (!key || !geometry) continue;
    if (!byName.has(key)) byName.set(key, { key, path: "", box: [Infinity, Infinity, -Infinity, -Infinity] });
    const item = byName.get(key);
    const polygons = geometry.type === "MultiPolygon" ? geometry.coordinates : [geometry.coordinates];
    for (const rings of polygons) {
      for (const ring of rings) {
        const points = ring.map(project);
        item.path += "M" + points.join("L") + "Z";
        for (const [x, y] of points) {
          item.box[0] = Math.min(item.box[0], x);
          item.box[1] = Math.min(item.box[1], y);
          item.box[2] = Math.max(item.box[2], x);
          item.box[3] = Math.max(item.box[3], y);
        }
      }
    }
  }
  if (!byName.size) throw new Error("행정구역 경계가 비어 있습니다.");
  return [...byName.values()].sort((a, b) => a.key.localeCompare(b.key, "ko"));
}

export function fitView(regions, width, height) {
  const x0 = Math.min(...regions.map(r => r.box[0]));
  const x1 = Math.max(...regions.map(r => r.box[2]));
  const y0 = Math.min(...regions.map(r => r.box[1]));
  const y1 = Math.max(...regions.map(r => r.box[3]));
  const scale = Math.min(width / (x1 - x0 || 1), height / (y1 - y0 || 1));
  return { x: (x0+x1)/2, y: (y0+y1)/2, scale: scale * (regions.length === 1 ? .39 : .69) };
}
