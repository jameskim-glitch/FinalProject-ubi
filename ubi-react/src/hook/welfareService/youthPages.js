const pageSize = 100;
const maxPages = 1_000;
const concurrency = 3;
const budgetMs = 90_000;

function countOf(value) {
  const count = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error("청년 정책 페이지 정보 오류");
  return count;
}

async function readPage(request, page) {
  const body = await request("/api/welfare-curl/youth-policy?pageNum=" + page + "&pageSize=" + pageSize);
  const result = body?.result;
  const rows = result?.youthPolicyList;
  if (!Array.isArray(rows) || rows.length > pageSize) throw new Error("청년 정책 목록 형식 오류");
  if (Object.hasOwn(result, "pageNum") && countOf(result.pageNum) !== page) {
    throw new Error("청년 정책 페이지 번호 불일치");
  }
  if (Object.hasOwn(result, "pageSize") && countOf(result.pageSize) !== pageSize) {
    throw new Error("청년 정책 페이지 크기 불일치");
  }
  return {
    rows, total: countOf(result.totalCount),
    partial: body.partial === true || result.partial === true,
  };
}

export async function loadYouthPages(request, now, parse) {
  const deadline = now() + budgetMs;
  const first = await readPage(request, 1);
  const pages = Math.ceil(first.total / pageSize);
  const unique = new Map();
  let complete = true;

  function append(page, { rows, total, partial }) {
    const expected = Math.min(pageSize, first.total - (page - 1) * pageSize);
    if (partial || total !== first.total || rows.length !== expected) complete = false;
    for (const item of rows) {
      const record = item && parse(item);
      // 같은 번호는 페이지 순서상 첫 유효 행만 남긴다. 중복이면 누락 여부를 확정할 수 없다.
      if (!record || unique.has(record.id)) {
        complete = false;
        continue;
      }
      unique.set(record.id, record);
    }
  }

  append(1, first);
  // 비정상적인 전체 건수로 대량 요청을 시작하지 않는다.
  if (pages > maxPages) return { data: [...unique.values()], complete: false };

  let stalled = 0;
  for (let start = 2; start <= pages; start += concurrency) {
    if (now() >= deadline) {
      complete = false;
      break;
    }
    const count = Math.min(concurrency, pages - start + 1);
    const batch = Array.from({ length: count }, (_, i) => readPage(request, start + i));
    const results = await Promise.allSettled(batch);
    const before = unique.size;
    // 완료 시각과 관계없이 페이지 순서대로 합치며, 중간 요청이 실패해도 다른 결과를 살린다.
    results.forEach((result, i) => {
      if (result.status === "fulfilled") append(start + i, result.value);
      else complete = false;
    });
    // 같은 페이지를 반복해서 보내거나 연속으로 응답하지 않는 경우 중단한다.
    stalled = unique.size === before ? stalled + 1 : 0;
    if (stalled >= 2 || (stalled && results.every(r => r.status === "fulfilled"))) {
      complete = false;
      break;
    }
  }

  return { data: [...unique.values()], complete: complete && unique.size === first.total };
}
