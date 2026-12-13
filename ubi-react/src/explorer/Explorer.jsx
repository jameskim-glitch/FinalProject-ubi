import React, { useEffect, useMemo, useRef, useState } from "react";
import DistrictMap from "./DistrictMap";
import Icon from "./Icon";
import { groupBenefits, selectBenefits, shortName, themesList } from "./regions.js";
import { matchesStandard } from "../utils/filterBenefitsByStandard.js";
import css from "./Explorer.module.css";

const crimes = ["전체", "성폭력", "폭력", "절도", "강도"];

function Picker({ selected, options, compare, onChange }) {
  const grouped = new Map();
  for (const name of options) {
    const city = name.split(" ")[0];
    if (!grouped.has(city)) grouped.set(city, []);
    grouped.get(city).push(name);
  }
  return <label className={css.picker} data-compare={compare}>
    <Icon name="pin" size={17} />
    <select aria-label={compare ? "비교 지역" : "기준 지역"} value={selected}
      onChange={e => onChange(e.target.value)}>
      {[...grouped].map(([province, names]) =>
        <optgroup key={province} label={province}>{names.map(n =>
          <option key={n} value={n}>{n}</option>)}</optgroup>)}
    </select>
    <Icon name="down" size={16}/>
  </label>;
}

function Entry({ item, onOpen, saved, toggle }) {
  return <article className={css.entry}>
    <button className={css.entryMain} onClick={() => onOpen(item)}>
      <span className={css.topicIcon} data-theme={item.icon}><Icon name={item.icon} size={23}/></span>
      <span className={css.copy}>
        <strong>{item.title}</strong>
        <span className={css.summary}>{item.description || "상세 내용에서 지원 대상과 신청 방법을 확인하세요."}</span>
        <span className={css.meta}>{[item.key, ...item.labels.slice(0, 2)].join("  ·  ")}</span>
      </span>
    </button>
    <button className={css.bookmark} aria-label={item.title + (saved ? " 보관 해제" : " 보관")}
      title={saved ? "보관 해제" : "이 기기에 보관"} aria-pressed={saved} onClick={() => toggle(item.id)}>
      <Icon name="star" solid={saved} />
    </button>
  </article>;
}

function Detail({ item, close, saved, toggle, openFull, demo }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={ref} className={css.dialog} onCancel={close} aria-labelledby="service-name"
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div>
      <header><span>{item.key} · {item.theme}</span>
        <button onClick={close} aria-label="닫기"><Icon name="close"/></button>
      </header>
      <h2 id="service-name">{item.title}</h2>
      <p>{item.description}</p>
      <dl>
        <dt>대상·주제</dt><dd>{item.labels.join(" · ") || "상세 공고에서 확인"}</dd>
        {item.agency && <><dt>담당 기관</dt><dd>{item.agency}</dd></>}
        {item.updatedAt && <><dt>최종 수정일</dt><dd>{item.updatedAt}</dd></>}
        <dt>접수 기간</dt><dd>{item.receptionEnd ? (item.receptionStart || "") + " ~ " + item.receptionEnd : "상세 공고에서 확인"}</dd>
        {item.method && <><dt>신청 방법</dt><dd>{item.method}</dd></>}
      </dl>
      <small>{demo ? "화면 체험을 위해 만든 예시입니다. 실제 신청은 받지 않습니다." :
        "복지로 제공 자료입니다. 자세한 자격 요건과 신청 기간은 공고에서 확인하세요."}</small>
      <footer>
        <button className={css.secondary} onClick={() => toggle(item.id)} aria-pressed={saved}>
          <Icon name="star" solid={saved} size={17}/>{saved ? "보관 해제" : "이 기기에 보관"}
        </button>
        {openFull && <button className={css.primary} onClick={() => openFull(item)}>상세 공고와 후기</button>}
      </footer>
    </div>
  </dialog>;
}

function loadList(storageKey) {
  try {
    const ids = JSON.parse(localStorage.getItem(storageKey));
    return Array.isArray(ids) ? ids.filter(v => typeof v === "string") : [];
  } catch { return []; }
}

function ResultList({ items, region, secondary, emptyText, ...entryProps }) {
  const [limit, setLimit] = useState(24);
  return <section className={css.list} data-secondary={secondary}>
    {region && <h3>{region} <b>{items.length}</b></h3>}
    {!items.length && <p className={css.empty}>{emptyText}</p>}
    {items.slice(0, limit).map(item => <Entry key={item.key + item.id} item={item}
      {...entryProps} saved={entryProps.ids.includes(item.id)} />)}
    {limit < items.length && <button className={css.more} onClick={() => setLimit(n => n+24)}>더 보기 ({items.length-limit}건 남음)</button>}
  </section>;
}

export default function Explorer({ data, regions, geoError, retryGeo, initialRegion, onRegion,
  openFull, standard, loading, failed, retry, demo = false, SafetyMap, initialSearch = {} }) {
  const [chosen, setChosen] = useState(initialSearch.primary || "");
  const primary = chosen || initialRegion;
  const [secondary, setSecondary] = useState(initialSearch.secondary || "");
  const [query, setQuery] = useState(initialSearch.query || "");
  const [topic, setTopic] = useState(initialSearch.topic || "전체");
  const [matched, setMatched] = useState(!!initialSearch.matched);
  const [safety, setSafety] = useState(false);
  const [type, setType] = useState("전체");
  const [showLabels, setShowLabels] = useState(true);
  const [detail, setDetail] = useState(null);
  const [savedOnly, setSavedOnly] = useState(!!initialSearch.savedOnly);
  const storageKey = demo ? "ubi:sample:saved" : "ubi:local:saved";
  const [ids, setIds] = useState(() => loadList(storageKey));
  const [volatile, setVolatile] = useState(false);
  const index = useMemo(() => groupBenefits(data), [data]);
  const areas = useMemo(() => [...new Set([...regions.map(r => r.key), ...index.keys(), primary])]
    .sort((a,b) => a.localeCompare(b,"ko")), [regions, index, primary]);
  const profile = matched && standard != null ? String(standard) : "";
  const filter = items => profile ? items.filter(item => matchesStandard(item, profile, true)) : items;
  const local = filter(selectBenefits(index, primary, query, topic));
  const comparison = secondary ? filter(selectBenefits(index, secondary, query, topic)) : [];
  const saved = useMemo(() => {
    const byId = new Map([...index.values()].flat().map(r => [r.id, r]));
    return ids.map(id => byId.get(id)).filter(Boolean);
  }, [index, ids]);
  const total = new Set([...local, ...comparison].map(item => item.id)).size;
  const filtered = query.trim() || profile || topic !== "전체";
  const reset = () => { setQuery(""); setTopic("전체"); setMatched(false); };
  const pick = key => {
    setChosen(key);
    if (key === secondary) setSecondary("");
    setSavedOnly(false);
    onRegion?.(key);
  };
  const compare = () => {
    if (secondary) return setSecondary("");
    const nearby = [...index.keys()].filter(a => a.startsWith(primary.split(" ")[0] + " "));
    const other = [...nearby, ...index.keys(), ...areas].find(a => a !== primary);
    if (other) setSecondary(other);
  };
  function toggle(id) {
    const next = ids.includes(id) ? ids.filter(i => i !== id) : [id, ...ids];
    setIds(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { setVolatile(true); }
  }
  const entryProps = { ids, onOpen: setDetail, toggle };
  const emptyText = failed ? "자료가 불완전합니다. 다시 불러와 주세요." :
    filtered ? "검색 조건에 맞는 혜택이 없습니다." :
    demo ? "예시 자료가 없는 지역입니다. 아래 예시 지역을 골라 보세요." : "현재 불러온 목록에 이 지역의 혜택이 없습니다.";
  const noMap = !regions.some(r => r.key === primary) || (!savedOnly && secondary && !regions.some(r => r.key === secondary));
  const map = regions.length ? <DistrictMap key={primary + "/" + secondary + "/" + savedOnly}
    regions={regions} primary={primary} secondary={safety || savedOnly ? "" : secondary}
    onPick={key => {
      if (!secondary || safety || savedOnly) pick(key);
      else if (key !== primary) setSecondary(key);
    }}
    safety={safety ? crimes.indexOf(type)+1 : undefined} showLabels={!safety || showLabels}/>
    : <div className={css.empty}>{geoError ? <>경계 파일을 열지 못했습니다. 지역 메뉴로 검색할 수 있습니다.
      <button onClick={retryGeo}>다시 불러오기</button></> : "지도를 준비하고 있습니다."}</div>;

  return <div className={css.explorer}>
    <div className={css.heading}>
      <h1>{safety ? "우리 동네 치안 지도" : "우리 동네 복지 지도"}</h1>
      <div className={css.modes} aria-label="지도 종류">
        <button aria-pressed={!safety} onClick={() => setSafety(false)}><Icon name="map" size={18}/>복지 지도</button>
        <button aria-pressed={safety} onClick={() => setSafety(true)}><Icon name="shield" size={18}/>치안 지도</button>
      </div>
    </div>
    {safety ? <section className={css.safety}>
      <div className={css.filters}>{crimes.map(c => <button key={c}
        aria-pressed={type === c} onClick={() => setType(c)}>{c}</button>)}
        <label><input type="checkbox" checked={showLabels} onChange={e => setShowLabels(e.target.checked)}/> 지명 표시</label>
      </div>
      {SafetyMap ? <SafetyMap showHybrid={showLabels} selectedCrime={type}/> : map}
    </section> : <>
      <div className={css.workspace} data-compare={!!secondary && !savedOnly}>
        <section className={css.geo}>
          <div className={css.pickers}>
            <Picker selected={primary} options={areas} onChange={pick} />
            {secondary && !savedOnly && <Picker selected={secondary} options={areas.filter(a => a !== primary)}
              compare onChange={setSecondary}/>}
            {!savedOnly && <button className={css.compare} onClick={compare} disabled={areas.length < 2}>
              <Icon name={secondary ? "close" : "compare"} size={17}/>{secondary ? "비교 종료" : "지역 비교"}
            </button>}
          </div>
          {map}
          <div className={css.caption}>
            <Icon name="pin" size={16}/>
            {regions.length && noMap ? "경계가 없는 지역은 목록으로 확인하세요." :
              secondary && !savedOnly ? "지도에서 비교할 지역을 바꿀 수 있어요." : "지도를 누르거나 위 메뉴에서 지역을 선택하세요."}
          </div>
        </section>
        <section className={css.panel}>
          <div className={css.search}>
            <div className={css.listTop}>
              <h2 aria-live="polite">{savedOnly ? "보관한 혜택" : secondary ? "지역별 혜택" : shortName(primary)+" 혜택"}
                {!loading && !failed && <span>{savedOnly ? saved.length : total}</span>}
              </h2>
              <button onClick={() => setSavedOnly(!savedOnly)} aria-pressed={savedOnly}>
                <Icon name={savedOnly ? "map" : "star"} size={17}/>{savedOnly ? "목록으로" : "보관함 "+ids.length}
              </button>
            </div>
            {savedOnly ? <p className={css.note}>이 브라우저에 보관한 모든 지역의 혜택입니다. 회원 찜 목록과 별도로 관리됩니다.</p>
              : <>
                <label className={css.find}><Icon name="search"/>
                  <input type="search" value={query} aria-label="혜택 검색" placeholder="혜택 이름, 대상, 키워드로 검색"
                    onChange={e => setQuery(e.target.value)}/>
                </label>
                <div className={css.filters}>
                  {themesList.map(t => <button key={t} aria-pressed={t === topic} onClick={() => setTopic(t)}>{t}</button>)}
                </div>
                {(standard != null || filtered) && <div className={css.extra}>
                  {standard != null && <label><input type="checkbox" checked={matched} onChange={e => setMatched(e.target.checked)}/> 내 조건에 맞추기</label>}
                  {filtered && <button onClick={reset}>검색 초기화</button>}
                </div>}
              </>}
            {volatile && <p role="status" className={css.note}>저장이 제한되어 이 화면에서만 보관됩니다.</p>}
            {failed && !loading && <div role="alert" className={css.warning}>복지로 자료를 모두 받지 못했습니다.
              <button onClick={retry}>다시 불러오기</button></div>}
          </div>
          {loading ? <p role="status" className={css.empty}>복지 정보를 불러오고 있습니다.</p> :
            <div className={css.results} key={[primary,secondary,savedOnly,query,topic,profile].join("/")}>
              {savedOnly ? <ResultList items={saved} emptyText={ids.length ?
                "현재 목록에서 보관한 항목을 찾지 못했습니다." : "혜택 옆의 책갈피를 눌러 여기에 보관하세요."} {...entryProps}/> : <>
                <ResultList items={local} region={secondary && primary} emptyText={emptyText} {...entryProps}/>
                {secondary && <ResultList items={comparison} region={secondary} secondary emptyText={emptyText} {...entryProps}/>}
              </>}
            </div>}
        </section>
      </div>
      {demo && <div className={css.samples}><strong>예시 지역</strong>
        {[...index.keys()].map(key => <button key={key} aria-pressed={primary === key} onClick={() => pick(key)}>{key}</button>)}
      </div>}
    </>}
    {detail && <Detail item={detail} saved={ids.includes(detail.id)} toggle={toggle}
      close={() => setDetail(null)} openFull={openFull && (item => openFull(item, { primary, secondary, query, topic, matched, savedOnly }))} demo={demo}/>}
  </div>;
}
