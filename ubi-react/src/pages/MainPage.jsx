import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import useAuthStore from "../stores/useAuthStore";
import WelfareMap from "../components/WelfareMap";
import PopularBenefitCarousel from "../components/PopularBenefitCarousel";
import PopularPostCarousel from "../components/PopularPostCarousel";
import styles from "../styles/MainPage.module.css";

export default function MainPage() {
  const { suspensionNotice, setSuspensionNotice } = useAuthStore();
  useEffect(() => {
    if (suspensionNotice) {
      window.alert(suspensionNotice);
      setSuspensionNotice(null);
    }
  }, [suspensionNotice, setSuspensionNotice]);

  return <div className={styles.home}>
    <WelfareMap />
    <section className={styles.section}>
      <div className={styles.heading}>
        <h2>많이 찜한 혜택</h2>
        <Link to="/localBenefits">전체 혜택 보기 →</Link>
      </div>
      <PopularBenefitCarousel />
    </section>
    <section className={styles.section}>
      <div className={styles.heading}>
        <h2>우리 동네 게시글</h2>
        <Link to="/mytownBoard">게시판 보기 →</Link>
      </div>
      <PopularPostCarousel />
    </section>
  </div>;
}
