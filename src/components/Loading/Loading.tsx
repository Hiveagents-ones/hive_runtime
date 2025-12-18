import { useState, useEffect } from "react";
import styles from "./Loading.module.css";
import LogoLight from "@/assets/logo-day.png";
import LogoDark from "@/assets/logo-night.png";
const Loading = () => {
  const [isThemeDark, setIsThemeDark] = useState<boolean>(false);
  useEffect(() => {
    // 判断是否是黑夜模式
    const hasThemeDark =
      document.documentElement.classList.contains("theme-dark");
    setIsThemeDark(hasThemeDark);
  }, []);
  return (
    <div className={styles.loadingContainer}>
      <div className={styles.loadingBody}>
        <div className={styles.loadingContent}>
          <img
            className={styles.logo}
            src={isThemeDark ? LogoDark : LogoLight}
            alt="Logo"
          />

          <div className={styles.glassLoader}>
            <div className={styles.glassBall}></div>
            <div className={styles.glassBall}></div>
            <div className={styles.glassBall}></div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Loading;
