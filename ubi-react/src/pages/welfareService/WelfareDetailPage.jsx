import { Link, Navigate, useLocation, useParams, useSearchParams } from "react-router-dom";
import BokjiroDetail from "./BokjiroDetail";
import GenericDetail from "./GenericDetail";
import WelfareReviewSection from "./ReviewSession";

export default function WelfareDetailPage() {
  const { state } = useLocation();
  const { servId: pathId } = useParams();
  const [params] = useSearchParams();
  const data = state?.data;
  const id = String(data?.id || data?.servId || pathId || params.get("servId") || "");
  const isBokjiro = data?.source
    ? data.source === "bokjiro"
    : !/^(seoul|job|youth)-/.test(id);
  const reviewId = isBokjiro ? id.replace(/^bokjiro-/, "") : id;

  if (!reviewId || (!isBokjiro && !data)) {
    return <p>공고 정보가 없습니다. <Link to="/localBenefits">복지 혜택 목록으로</Link></p>;
  }

  // BokjiroDetail에서 읽을 수 있도록 경로 매개변수를 쿼리로 통일한다.
  if (!data && pathId) {
    return <Navigate replace to={"/welfareDetail?servId=" + encodeURIComponent(reviewId)} />;
  }
  const generic = !isBokjiro && !data.regionCity
    ? { ...data, regionCity: data.region || "지역 정보 없음" }
    : data;

  return (
    <>
      {isBokjiro ? <BokjiroDetail /> : <GenericDetail data={generic} />}
      <div style={{ maxWidth: "870px", margin: "40px auto 0", padding: "0 20px", boxSizing: "border-box" }}>
        <WelfareReviewSection key={reviewId} apiServiceId={reviewId} />
      </div>
    </>
  );
}
