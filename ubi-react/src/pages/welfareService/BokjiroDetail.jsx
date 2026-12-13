import { useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import axios from "axios";
import useAuthStore from "../../stores/useAuthStore";
import LikeButton from "../../components/welfareLike/LikeButton";
import styles from "../../styles/DetailCommon.module.css";

// 안전하게 값 추출하는 함수
const getValue = (node) => {
  if (!node) return "정보 없음";
  if (typeof node === "string") return node;
  if (typeof node === "object" && "text" in node) return node.text;
  return JSON.stringify(node);
};

const WelfareDetailPage = () => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const queryServId = searchParams.get("servId");
  const token = useAuthStore((state) => state.token);

  const stateData = location.state?.data;

  const rawId = stateData?.id || stateData?.servId || queryServId;
  const servId = rawId?.replace(/^bokjiro-/, ""); // bokjiro- 제거
  const source = stateData?.source;

  // 외부 API 호출 조건
  const isBokjiro =
    rawId?.startsWith("bokjiro-") || source === "bokjiro" || !!queryServId;

  // fallbackData
  const fallbackData = {
    id: `bokjiro-${servId}`,
    category: "기타",
    regionCity: "알 수 없음",
    regionDistrict: "알 수 없음",
    link: "",
  };

  const data = stateData || fallbackData;

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!servId) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const url = isBokjiro ? "/api/welfare-curl/welfare-detail" : "/api/welfare/detail";
    const params = isBokjiro ? { servId } : { apiServiceId: rawId };
    setLoading(true);
    setDetail(null);
    axios.get(url, { params, signal: controller.signal, timeout: 15000 })
      .then(res => {
        const info = res.data?.detail;
        if (!controller.signal.aborted && info?.servNm) setDetail(info);
      })
      .catch(() => { if (!controller.signal.aborted) setDetail(null); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [servId, rawId, isBokjiro, attempt]);

  if (loading) return <p>🔄 상세 정보를 불러오는 중입니다...</p>;
  if (!detail) return <p role="alert">상세 공고를 불러오지 못했습니다. <button onClick={() => setAttempt(n => n+1)}>다시 시도</button></p>;

  return (
    <div className={styles.detailContainer}>
      <h2 className={styles.heading}>{getValue(detail.servNm)}</h2>

      <p className={styles.paragraph}>
        <span className={styles.label}>카테고리:</span> {data.category}
      </p>

      <LikeButton
        token={token}
        apiServiceId={data.id}
        serviceName={getValue(detail.servNm)}
        category={data.category}
        regionCity={data.regionCity}
        regionDistrict={data.regionDistrict}
        description={
          getValue(detail.servDgst) ||
          getValue(detail.alwServCn) ||
          getValue(detail.aplyMtdCn) ||
          "설명 없음"
        }
        agency={getValue(detail.bizChrDeptNm)}
        url={getValue(detail.servDtlLink) || data.link}
        receptionStart={getValue(detail.enfcBgngYmd)}
        receptionEnd={getValue(detail.enfcEndYmd)}
        imageProfile={null}
        lat={null}
        lng={null}
      />

      <p className={styles.paragraph}>
        <span className={styles.label}>제공 부서:</span>{" "}
        {getValue(detail.bizChrDeptNm)}
      </p>

      <p className={styles.paragraph}>
        <span className={styles.label}>주소지:</span> {getValue(detail.ctpvNm)}{" "}
        {getValue(detail.sggNm)}
      </p>

      <p className={styles.paragraph}>
        <span className={styles.label}>지원 주기:</span>{" "}
        {getValue(detail.sprtCycNm)}
      </p>

      <p className={styles.paragraph}>
        <span className={styles.label}>지원 방식:</span>{" "}
        {getValue(detail.srvPvsnNm)}
      </p>

      <p className={styles.paragraph}>
        <span className={styles.label}>지원 대상:</span>{" "}
        {getValue(detail.sprtTrgtCn)}
      </p>

      <p className={styles.paragraph}>
        <span className={styles.label}>선정 기준:</span>{" "}
        {getValue(detail.slctCritCn)}
      </p>

      <p className={styles.paragraph}>
        <span className={styles.label}>신청 방식:</span>{" "}
        {getValue(detail.aplyMtdNm)}
      </p>

      <p className={styles.paragraph}>
        <span className={styles.label}>신청 방법:</span>{" "}
        {getValue(detail.aplyMtdCn)}
      </p>

      <p className={styles.paragraph}>
        <span className={styles.label}>지원 내용:</span>{" "}
        {getValue(detail.alwServCn)}
      </p>

      {/* 문의처 */}
      <p className={styles.paragraph}>
        <span className={styles.label}>문의처:</span>
        <br />
        {Array.isArray(detail.inqplCtadrList)
          ? detail.inqplCtadrList.map((item, i) => (
              <span key={i}>
                📞 {getValue(item.wlfareInfoReldNm)}:{" "}
                {getValue(item.wlfareInfoReldCn)}
                <br />
              </span>
            ))
          : detail.inqplCtadrList && (
              <span>
                📞 {getValue(detail.inqplCtadrList.wlfareInfoReldNm)}:{" "}
                {getValue(detail.inqplCtadrList.wlfareInfoReldCn)}
              </span>
            )}
      </p>

      {/* 관련 법령 */}
      {detail.baslawList && (
        <p className={styles.paragraph}>
          <span className={styles.label}>관련 법령:</span>
          <br />
          {Array.isArray(detail.baslawList)
            ? detail.baslawList.map((law, i) => (
                <span key={i}>
                  {getValue(law.wlfareInfoReldNm)}
                  <br />
                </span>
              ))
            : getValue(detail.baslawList.wlfareInfoReldNm)}
        </p>
      )}

      {/* 관련 서식 */}
      {detail.basfrmList && (
        <p className={styles.paragraph}>
          <span className={styles.label}>관련 서식:</span>
          <br />
          {Array.isArray(detail.basfrmList) ? (
            detail.basfrmList.map((file, i) => (
              <span key={i}>
                📎{" "}
                <a
                  href={getValue(file.wlfareInfoReldCn)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {getValue(file.wlfareInfoReldNm)}
                </a>
                <br />
              </span>
            ))
          ) : (
            <a
              href={getValue(detail.basfrmList.wlfareInfoReldCn)}
              target="_blank"
              rel="noreferrer"
            >
              {getValue(detail.basfrmList.wlfareInfoReldNm)}
            </a>
          )}
        </p>
      )}
    </div>
  );
};
export default WelfareDetailPage;
