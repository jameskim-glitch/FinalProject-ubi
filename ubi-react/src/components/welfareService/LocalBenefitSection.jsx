import { useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import useLocalBenefitData from "../../hook/welfareService/useLocalBenefitData";
import useAuthStore from "../../stores/useAuthStore";
import useSelectedRegionStore from "../../hook/welfarefacility/useSelectedRegionStore";
import {
  applyAllFilters, catalogPage, catalogRegion, dateLabel, koreaToday,
} from "../../utils/applyAllFilters";
import LikeButton from "../welfareLike/LikeButton";
import WelfareSearchFilter from "./WelfareSearchFilter";
import styles from "../../styles/LocalBenefitSection.module.css";

const sourceNames = { seoul: "서울시", youth: "청년 정책", job: "시설 구인", bokjiro: "복지로" };
const initialFilters = {
  keyword: "", serviceType: "전체", category: "전체", sortOrder: "latest", hideClosed: false,
};

function BenefitCard({ item, token, today, onOpen }) {
  const summary = item.description?.replace(/<[^>]*>|&nbsp;/g, " ").trim();
  return (
    <article className={styles.card}>
      {item.imageUrl && <img className={styles.thumbnail} src={item.imageUrl} alt="" loading="lazy" />}
      <div className={styles.inner}>
        <div className={styles.meta}>
          <span>{item.category}</span>
          <span>{item.region || "지역 정보 없음"}</span>
        </div>
        <h3>
          <button type="button" className={styles.open} onClick={() => onOpen(item)}>
            {item.title}
          </button>
        </h3>
        {summary && <p className={styles.description}>{summary}</p>}
        <div className={styles.footer}>
          <span>{dateLabel(item, today)}</span>
          <LikeButton
            token={token} apiServiceId={item.apiServiceId} serviceName={item.title}
            category={item.category} regionCity={item.regionCity || item.region || "지역 정보 없음"} regionDistrict={item.regionDistrict}
            description={item.description} agency={item.agency} url={item.url}
            receptionStart={item.receptionStart} receptionEnd={item.receptionEnd}
            imageProfile={item.imageProfile} lat={item.lat} lng={item.lng}
          />
        </div>
      </div>
    </article>
  );
}

function PageLinks({ page, total, onChange }) {
  if (total < 2) return null;
  const start = Math.max(1, Math.min(total - 4, page - 2));
  const numbers = Array.from({ length: Math.min(total, 5) }, (_, i) => start + i);
  return (
    <nav className={styles.pages} aria-label="검색 결과 페이지">
      <button type="button" disabled={page === 1} onClick={() => onChange(page - 1)}>이전</button>
      {numbers.map((n) => (
        <button type="button" key={n} aria-current={page === n ? "page" : undefined}
          aria-label={n + "페이지"} onClick={() => onChange(n)}>{n}</button>
      ))}
      <button type="button" disabled={page === total} onClick={() => onChange(page + 1)}>다음</button>
    </nav>
  );
}

export default function LocalBenefitSection() {
  const { data, loading, error, failedSources, staleSources = [], retry } = useLocalBenefitData();
  const { token, memberStandard, regionCity, regionDistrict, tempRegionCity, tempRegionDistrict } = useAuthStore();
  const { selectedCity, selectedDistrict } = useSelectedRegionStore();
  const navigate = useNavigate();
  const location = useLocation();
  const saved = location.state?.catalog;
  const results = useRef(null);
  const canMatchProfile = Boolean(token && memberStandard != null);
  const [filters, setFilters] = useState(() => saved?.filters ?? {
    ...initialFilters, serviceType: canMatchProfile ? "내 조건" : "전체",
  });
  const [requested, setRequested] = useState(saved?.page ?? 1);
  const [choice, setChoice] = useState(saved?.choice ?? null);
  const addresses = [
    { key: "map", label: "지도에서 선택", city: selectedCity, district: selectedDistrict },
    { key: "home", label: "내 주소", city: token && regionCity, district: regionDistrict },
    { key: "temp", label: "임시 주소", city: token && tempRegionCity, district: tempRegionDistrict },
    { key: "all", label: "전국", city: "", district: "" },
  ].filter((entry) => entry.key === "all" || entry.city);
  const selected = choice?.key === "manual"
    ? choice : addresses.find((entry) => entry.key === choice?.key) ?? addresses[0];
  const region = catalogRegion(selected.city, selected.district);
  const serviceType = !canMatchProfile && filters.serviceType === "내 조건" ? "전체" : filters.serviceType;
  const today = koreaToday();
  const filtered = useMemo(() => applyAllFilters(
    data, { ...filters, serviceType, today },
    { token, memberStandard, regionCity: region.regionCity, regionDistrict: region.regionDistrict }
  ), [data, filters, serviceType, today, token, memberStandard, region.regionCity, region.regionDistrict]);
  const { items, page, total } = catalogPage(filtered, requested);
  const partial = failedSources.length > 0;

  function changeArea(next) {
    setChoice(next);
    setRequested(1);
  }

  function reset() {
    setFilters(initialFilters);
    changeArea({ key: "all" });
  }

  function openItem(item) {
    // 검색어를 URL에 노출하지 않고 상세 화면에서 뒤로 갈 때 목록 상태를 복원한다.
    navigate(location.pathname + location.search, {
      replace: true, state: { ...location.state, catalog: { choice, filters, page } },
    });
    navigate("/welfareService/detail", { state: { data: item } });
  }

  return (
    <section className={styles.section} aria-label="지역 복지 혜택">
      <h1>지역 복지 혜택</h1>
      <div className={styles.addressTab}>
        {addresses.map(({ key, label }) => (
          <button key={key} type="button" aria-pressed={selected.key === key}
            onClick={() => changeArea({ key })}>{label}</button>
        ))}
        <span>{region.region || "모든 지역"}</span>
      </div>
      <WelfareSearchFilter
        value={{ ...filters, serviceType }} region={region} canMatchProfile={canMatchProfile}
        onChange={(patch) => { setFilters({ ...filters, ...patch }); setRequested(1); }}
        onRegionChange={(city, district) => changeArea(city ? { key: "manual", city, district } : { key: "all" })}
        onReset={reset}
      />
      {region.regionCity && (
        <p className={styles.hint}>
          지역 미상 정책은 ‘전국’에서 확인할 수 있습니다. 청년 정책의 지역 분류는 시·군·구 단위 검색용이며, 세부 거주 요건은 공고를 확인하세요.
        </p>
      )}
      {!loading && partial && (
        <div className={styles.warning} role="alert">
          <span>{error ? "복지 정보를 불러오지 못했습니다."
            : failedSources.map((key) => sourceNames[key]).join(" · ") + " 자료를 일부 또는 전부 불러오지 못했습니다."}</span>
          {staleSources.length > 0 && (
            <span>이전 조회 자료를 표시 중인 출처는 {staleSources.map(key => sourceNames[key]).join(" · ")}입니다.</span>
          )}
          <button type="button" onClick={retry}>다시 시도</button>
        </div>
      )}
      {!error && <h2 className={styles.results} ref={results} tabIndex={-1} aria-live="polite">
        {loading ? "복지 정보를 불러오는 중입니다." : (
          <>{partial ? "확인된 결과" : "검색 결과"} <strong>{filtered.length.toLocaleString("ko-KR")}건</strong>
            {total > 1 && <span>{page} / {total}페이지</span>}
          </>
        )}
      </h2>}
      {!loading && !error && items.length === 0 && (
        <div className={styles.empty}>
          <p>{partial ? "불러온 자료 중에는 조건에 맞는 공고가 없습니다." : "조건에 맞는 공고가 없습니다."}</p>
          <button type="button" onClick={reset}>전국의 모든 공고 보기</button>
        </div>
      )}
      <div className={styles.grid} aria-busy={loading}>
        {items.map((item) => (
          <BenefitCard key={item.source + ":" + item.id} item={item}
            token={token} today={today} onOpen={openItem} />
        ))}
      </div>
      <PageLinks page={page} total={total} onChange={(next) => {
        setRequested(next);
        results.current?.focus();
        results.current?.scrollIntoView({ block: "start" });
      }} />
    </section>
  );
}
