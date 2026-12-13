import React from "react";
import { Link } from "react-router-dom";
import styles from "../styles/Footer.module.css";

export default function Footer() {
  return <footer className={styles.siteFooter}>
    <div className={styles.siteFooterInner}>
      <div><strong>UBI · 동네 복지 알리미</strong>
        <p>복지로와 지자체 공공데이터를 활용합니다. 지원 대상과 접수 기간은 제공 기관에서 확인하세요.</p>
      </div>
      <nav><Link to="/noticeBoard">공지사항</Link><Link to="/askBoard">문의게시판</Link></nav>
    </div>
  </footer>;
}
