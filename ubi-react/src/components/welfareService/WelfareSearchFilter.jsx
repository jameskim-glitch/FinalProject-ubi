import cityDistrictMap from "../../constants/cityDistrictMap";
import styles from "../../styles/WelfareSearchFilter.module.css";

const targets = ["전체", "일반", "노인", "청년", "아동", "장애인", "임산부"];
const categories = ["전체", "복지 혜택", "구인", "기타"];

function Choice({ label, value, onChange, options, empty, disabled }) {
  return (
    <label className={styles.field}>
      {label}
      <select disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)}>
        {empty && <option value="">{empty}</option>}
        {value && !options.includes(value) && <option>{value}</option>}
        {options.map((entry) => <option key={entry}>{entry}</option>)}
      </select>
    </label>
  );
}

export default function WelfareSearchFilter({
  value, onChange, region, onRegionChange, canMatchProfile, onReset,
}) {
  const { regionCity, regionDistrict } = region;
  const districts = regionCity === "세종특별자치시" ? [] : cityDistrictMap[regionCity] ?? [];
  return (
    <div role="search" aria-label="복지 혜택 검색" className={styles.filterBox}>
      <div className={styles.search}>
        <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
        </svg>
        <input
          type="search" aria-label="혜택명, 지역, 지원 내용 검색"
          placeholder="혜택명, 지역, 지원 내용 검색"
          value={value.keyword}
          onChange={(e) => onChange({ keyword: e.target.value })}
        />
      </div>
      <div className={styles.filters}>
        <Choice label="시·도" value={regionCity} options={Object.keys(cityDistrictMap)}
          empty="전국" onChange={(city) => onRegionChange(city, "")} />
        <Choice label="시·군·구" value={regionDistrict} options={districts}
          empty="전체" disabled={!districts.length}
          onChange={(district) => onRegionChange(regionCity, district)} />
        <Choice label="서비스 대상" value={value.serviceType}
          options={canMatchProfile ? ["내 조건", ...targets] : targets}
          onChange={(serviceType) => onChange({ serviceType })} />
        <Choice label="분류" value={value.category} options={categories}
          onChange={(category) => onChange({ category })} />
        <label className={styles.field}>
          정렬
          <select value={value.sortOrder} onChange={(e) => onChange({ sortOrder: e.target.value })}>
            <option value="latest">최신순</option>
            <option value="oldest">오래된순</option>
          </select>
        </label>
      </div>
      <div className={styles.actions}>
        <label>
          <input type="checkbox" checked={value.hideClosed}
            onChange={(e) => onChange({ hideClosed: e.target.checked })} />
          접수 종료된 공고 숨기기
        </label>
        <button type="button" onClick={onReset}>조건 초기화</button>
      </div>
      {value.serviceType !== "전체" && (
        <p className={styles.note}>
          {value.serviceType === "내 조건"
            ? "회원 정보와 관련된 혜택, 공통 혜택, 대상 정보가 없는 공고를 함께 표시합니다."
            : "제공 기관이 해당 대상을 명시한 공고만 표시합니다."}
        </p>
      )}
    </div>
  );
}
