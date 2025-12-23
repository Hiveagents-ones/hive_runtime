import { useEffect, useRef } from "react";
import styles from "./Loading.module.css";

const Loading = () => {
  const elementsRef = useRef<{
    logo: HTMLElement | null;
    line: HTMLElement | null;
    round: HTMLElement | null;
  }>({
    logo: null,
    line: null,
    round: null,
  });

  const animationIdRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);

  const totalDuration = 2500;
  const delays = {
    logo: 300,
    line: 1400,
    round: 1800,
  };
  const durations = {
    logo: 800,
    line: 300,
    round: 700,
  };

  const isInitializedRef = useRef(false);

  useEffect(() => {
    if (isInitializedRef.current) return;

    elementsRef.current = {
      logo: document.querySelector(`.${styles.logo}`),
      line: document.querySelector(`.${styles.line}`),
      round: document.querySelector(`.${styles.round}`),
    };

    // 强制重置所有样式
    if (elementsRef.current.logo) {
      const logo = elementsRef.current.logo;
      logo.style.animation = "none";

      // ✅ 只使用标准的 boxShadow
      logo.style.boxShadow = "none";

      logo.style.opacity = "0.3";
      logo.style.borderColor = "transparent";
      logo.style.transform = "none";

      // 设置单独的边框颜色
      logo.style.borderTopColor = "transparent";
      logo.style.borderRightColor = "transparent";
      logo.style.borderBottomColor = "transparent";
      logo.style.borderLeftColor = "transparent";

      setTimeout(() => {
        logo.style.boxShadow = "none";
      }, 10);
    }

    if (elementsRef.current.line) {
      const line = elementsRef.current.line;
      line.style.animation = "none";
      line.style.clipPath = "inset(0 100% 0 0)";
      line.style.opacity = "0.3";
      line.style.transform = "none";
      line.style.filter = "none";
    }

    if (elementsRef.current.round) {
      const round = elementsRef.current.round;
      round.style.animation = "none";
      round.style.boxShadow = "none";
      round.style.opacity = "0.3";
      round.style.borderColor = "transparent";
      round.style.transform = "scale(0) rotate(0deg)";
      round.style.filter = "none";
    }

    isInitializedRef.current = true;
  }, []);

  const calculateProgress = (
    currentTime: number,
    delay: number,
    duration: number
  ): number => {
    const elapsed = currentTime - delay;
    if (elapsed < 0) return 0;
    if (elapsed > duration) return 1;
    return elapsed / duration;
  };

  // ✅ 修复Logo动画 - 确保初始无阴影
  const updateLogoStyle = (progress: number) => {
    const element = elementsRef.current.logo;
    if (!element) return;

    // 在动画真正开始前，强制清除阴影
    if (progress <= 0.01) {
      element.style.boxShadow = "none";
      return; // 动画真正开始前直接返回
    }

    // 修复边框颜色逻辑
    let borderColor = "transparent";
    if (progress <= 0.15) {
      borderColor = "#fff transparent transparent transparent";
    } else if (progress <= 0.4) {
      borderColor = "#fff #fff transparent transparent";
    } else if (progress <= 0.7) {
      borderColor = "#fff #fff #fff transparent";
    } else {
      borderColor = "#fff #fff #fff #fff";
    }

    element.style.borderColor = borderColor;

    // 确保透明度从完全透明开始
    const opacity = Math.min(1, 0.3 + progress * 0.7);
    element.style.opacity = opacity.toString();

    // ✅ 只在特定进度后才添加阴影
    if (progress >= 0.6) {
      const shadowIntensity = (progress - 0.6) * 2.5;
      if (shadowIntensity > 0) {
        const blur = Math.min(15, 5 + shadowIntensity * 10);
        const alpha = Math.min(0.6, 0.2 + shadowIntensity * 0.4);
        element.style.boxShadow = `0 0 ${blur}px rgba(255, 255, 255, ${alpha})`;
      }
    } else {
      // ✅ 在60%进度前确保没有阴影
      element.style.boxShadow = "none";
    }

    // 缩放效果
    if (progress >= 0.8) {
      const scale = 1 + (progress - 0.8) * 0.1;
      element.style.transform = `scale(${scale})`;
    } else if (progress > 0) {
      element.style.transform = "scale(1)";
    }
  };

  const updateLineStyle = (progress: number) => {
    const element = elementsRef.current.line;
    if (!element) return;

    const easedProgress = 1 - Math.pow(1 - progress, 3);

    const width = Math.min(100, easedProgress * 120);
    element.style.clipPath = `inset(0 ${100 - width}% 0 0)`;

    const opacity = 0.3 + progress * 0.7;
    element.style.opacity = opacity.toString();

    if (progress >= 0.7) {
      const bounce = Math.sin(progress * Math.PI * 4) * 2;
      element.style.transform = `translateX(${bounce}px)`;
    }
    if (progress >= 1) {
      element.style.transform = "translateX(0)";
    }

    if (progress >= 0.6) {
      const glow = (progress - 0.6) * 2.5;
      element.style.filter = `drop-shadow(0 0 ${glow}px rgba(255, 255, 255, 0.5))`;
    }
  };

  const updateRoundStyle = (progress: number) => {
    const element = elementsRef.current.round;
    if (!element) return;

    // ✅ 确保初始无阴影
    if (progress <= 0.01) {
      element.style.boxShadow = "none";
    }

    let scale = 0;
    let rotate = 0;

    if (progress <= 0.25) {
      scale = 0.3 * (progress / 0.25);
      rotate = 90 * (progress / 0.25);
    } else if (progress <= 0.5) {
      scale = 0.3 + 0.3 * ((progress - 0.25) / 0.25);
      rotate = 90 + 90 * ((progress - 0.25) / 0.25);
    } else if (progress <= 0.75) {
      scale = 0.6 + 0.25 * ((progress - 0.5) / 0.25);
      rotate = 180 + 90 * ((progress - 0.5) / 0.25);
    } else {
      scale = 0.85 + 0.15 * ((progress - 0.75) / 0.25);
      rotate = 270 + 90 * ((progress - 0.75) / 0.25);
    }

    element.style.transform = `scale(${scale}) rotate(${rotate}deg)`;

    const opacity = 0.3 + progress * 0.7;
    element.style.opacity = opacity.toString();

    let borderColor = "transparent";
    if (progress <= 0.25) {
      borderColor = "#fff transparent transparent transparent";
    } else if (progress <= 0.5) {
      borderColor = "#fff #fff transparent transparent";
    } else if (progress <= 0.75) {
      borderColor = "#fff #fff #fff transparent";
    } else {
      borderColor = "#fff #fff #fff #fff";
    }

    element.style.borderColor = borderColor;

    // ✅ 只在特定进度后添加阴影
    if (progress >= 0.6) {
      const shadowIntensity = (progress - 0.6) * 2;
      if (shadowIntensity > 0) {
        element.style.boxShadow = `0 0 ${
          5 + shadowIntensity * 10
        }px rgba(255, 255, 255, ${0.2 + shadowIntensity * 0.3})`;
      }
    } else {
      element.style.boxShadow = "none";
    }

    if (progress >= 0.8) {
      const pulse = Math.sin(progress * Math.PI * 6) * 0.05;
      element.style.transform = `scale(${scale + pulse}) rotate(${rotate}deg)`;
    }
  };

  const animate = (timestamp: number) => {
    if (!startTimeRef.current) {
      startTimeRef.current = timestamp;
    }

    const elapsed = timestamp - startTimeRef.current;
    const cycleTime = elapsed % totalDuration;

    const logoProgress = calculateProgress(
      cycleTime,
      delays.logo,
      durations.logo
    );
    const lineProgress = calculateProgress(
      cycleTime,
      delays.line,
      durations.line
    );
    const roundProgress = calculateProgress(
      cycleTime,
      delays.round,
      durations.round
    );

    updateLogoStyle(logoProgress);
    updateLineStyle(lineProgress);
    updateRoundStyle(roundProgress);

    animationIdRef.current = requestAnimationFrame(animate);
  };

  useEffect(() => {
    const startAnimation = () => {
      if (Object.values(elementsRef.current).every((el) => el !== null)) {
        // ✅ 再次确保初始状态
        if (elementsRef.current.logo) {
          elementsRef.current.logo.style.boxShadow = "none";
        }
        animationIdRef.current = requestAnimationFrame(animate);
      } else {
        setTimeout(startAnimation, 30);
      }
    };

    startAnimation();

    return () => {
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
      }
    };
  }, []);

  return (
    <div className={styles.loadingContainer}>
      <div className={styles.loadingBody}>
        <div className={styles.animationWrapper}>
          <div className={styles.loadingContent}>
            <div className={styles.triangleLine}></div>
            <div className={styles.logo}></div>
            <div className={styles.line}></div>
            <div className={styles.round}></div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Loading;
