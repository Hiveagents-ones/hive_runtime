import { useEffect, useRef } from "react";
import styles from "./Loading.module.css";

const Loading = () => {
  const elementsRef = useRef<{
    triangle: HTMLElement | null;
    logo: HTMLElement | null;
    line: HTMLElement | null;
    round: HTMLElement | null;
  }>({
    triangle: null,
    logo: null,
    line: null,
    round: null,
  });

  const animationIdRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);

  // 动画时间配置
  const totalDuration = 7000; // 7秒一个完整周期

  // 各阶段延迟时间（毫秒）
  const delays = {
    triangle: 0,
    logo: 1800,
    line: 4600,
    round: 5800,
  };

  // 各阶段持续时间（毫秒）
  const durations = {
    triangle: 2200,
    logo: 2800,
    line: 1200,
    round: 1600,
  };

  // 初始化元素引用
  useEffect(() => {
    elementsRef.current = {
      triangle: document.querySelector(`.${styles.triangleLine}`),
      logo: document.querySelector(`.${styles.logo}`),
      line: document.querySelector(`.${styles.line}`),
      round: document.querySelector(`.${styles.round}`),
    };

    // 移除CSS动画，让JS控制
    if (elementsRef.current.triangle) {
      elementsRef.current.triangle.style.animation = "none";
    }
    if (elementsRef.current.logo) {
      elementsRef.current.logo.style.animation = "none";
    }
    if (elementsRef.current.line) {
      elementsRef.current.line.style.animation = "none";
    }
    if (elementsRef.current.round) {
      elementsRef.current.round.style.animation = "none";
    }
  }, []);

  // 计算进度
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

  // 修复的三角形clip-path数组 - 确保只绘制底部区域
  const getTriangleClipPaths = (): string[] => {
    return [
      // 从底部中心点开始
      "polygon(50% 100%, 50% 100%, 50% 100%)",
      // 向下扩展到底部
      "polygon(0% 100%, 50% 100%, 100% 100%)",
      // 开始向上构建
      "polygon(0% 100%, 50% 70%, 100% 100%)",
      "polygon(0% 100%, 50% 40%, 100% 100%)",
      "polygon(0% 100%, 50% 10%, 100% 100%)",
      // 到达顶部，形成完整三角形
      "polygon(0% 100%, 50% -10%, 100% 100%)",
      "polygon(0% 100%, 15% 0%, 100% 100%)",
      // 微调顶点位置
      "polygon(0% 100%, 20% 0%, 100% 100%)",
      "polygon(0% 100%, 25% 0%, 100% 100%)",
      "polygon(0% 100%, 30% 0%, 100% 100%)",
      // 最终形态
      "polygon(0% 100%, 30% 0%, 100% 100%)",
      "polygon(0% 100%, 30% 0%, 100% 100%)",
      "polygon(0% 100%, 30% 0%, 100% 100%)",
      // 确保最终状态正确
      "polygon(0% 100%, 30% 0%, 100% 100%)",
      "polygon(0% 100%, 30% 0%, 100% 100%)",
      "polygon(0% 0%, 30% 100%, 100% 0%)", // 最终状态，但保持顶点在底部
    ];
  };

  // 更新三角形样式
  const updateTriangleStyle = (progress: number) => {
    const element = elementsRef.current.triangle;
    if (!element) return;

    const clipPaths = getTriangleClipPaths();
    const step = 1 / (clipPaths.length - 1);
    const index = Math.min(Math.floor(progress / step), clipPaths.length - 1);

    element.style.clipPath = clipPaths[index];
    element.style.opacity = (0.3 + progress * 0.7).toString();
  };

  // 更新Logo样式
  const updateLogoStyle = (progress: number) => {
    const element = elementsRef.current.logo;
    if (!element) return;

    // 设置边框颜色
    let borderColor = "transparent";
    if (progress <= 0.1) {
      borderColor = "#fff transparent transparent transparent";
    } else if (progress <= 0.2) {
      borderColor = "#fff #fff transparent transparent";
    } else if (progress <= 0.4) {
      borderColor = "#fff #fff #fff transparent";
    } else {
      borderColor = "#fff #fff #fff #fff";
    }

    element.style.borderColor = borderColor;
    element.style.opacity = (0.3 + progress * 0.7).toString();

    // 添加阴影效果
    if (progress >= 0.8) {
      element.style.boxShadow = "0 0 10px rgba(255, 255, 255, 0.3)";
    }
    if (progress >= 1) {
      element.style.boxShadow = "0 0 20px rgba(255, 255, 255, 0.5)";
    }
  };

  // 更新线条样式
  const updateLineStyle = (progress: number) => {
    const element = elementsRef.current.line;
    if (!element) return;

    const width = Math.min(100, progress * 100);
    element.style.clipPath = `inset(0 ${100 - width}% 0 0)`;
    element.style.opacity = (0.3 + progress * 0.7).toString();

    if (progress >= 0.9) {
      element.style.transform = "translateX(2px)";
    }
    if (progress >= 1) {
      element.style.transform = "translateX(0)";
    }
  };

  // 更新圆形样式
  const updateRoundStyle = (progress: number) => {
    const element = elementsRef.current.round;
    if (!element) return;

    // 计算旋转和缩放
    let scale = 0;
    let rotate = 0;

    if (progress <= 0.2) {
      scale = 0.2 * (progress / 0.2);
      rotate = 72 * (progress / 0.2);
    } else if (progress <= 0.4) {
      scale = 0.2 + 0.2 * ((progress - 0.2) / 0.2);
      rotate = 72 + 72 * ((progress - 0.2) / 0.2);
    } else if (progress <= 0.6) {
      scale = 0.4 + 0.2 * ((progress - 0.4) / 0.2);
      rotate = 144 + 72 * ((progress - 0.4) / 0.2);
    } else if (progress <= 0.8) {
      scale = 0.6 + 0.2 * ((progress - 0.6) / 0.2);
      rotate = 216 + 72 * ((progress - 0.6) / 0.2);
    } else if (progress <= 0.9) {
      scale = 0.8 + 0.15 * ((progress - 0.8) / 0.1);
      rotate = 288 + 36 * ((progress - 0.8) / 0.1);
    } else {
      scale = 0.95 + 0.05 * ((progress - 0.9) / 0.1);
      rotate = 324 + 36 * ((progress - 0.9) / 0.1);
    }

    element.style.transform = `scale(${scale}) rotate(${rotate}deg)`;
    element.style.opacity = (0.3 + progress * 0.7).toString();

    // 设置边框颜色
    let borderColor = "transparent";
    if (progress <= 0.2) {
      borderColor = "#fff transparent transparent transparent";
    } else if (progress <= 0.4) {
      borderColor = "#fff #fff transparent transparent";
    } else if (progress <= 0.6) {
      borderColor = "#fff #fff #fff transparent";
    } else {
      borderColor = "#fff #fff #fff #fff";
    }

    element.style.borderColor = borderColor;

    if (progress >= 0.9) {
      element.style.boxShadow = "0 0 10px rgba(255, 255, 255, 0.3)";
    }
  };

  // 主动画循环
  const animate = (timestamp: number) => {
    if (!startTimeRef.current) {
      startTimeRef.current = timestamp;
    }

    // 计算循环时间（0到totalDuration之间循环）
    const elapsed = timestamp - startTimeRef.current;
    const cycleTime = elapsed % totalDuration;

    // 计算各元素的进度
    const triangleProgress = calculateProgress(
      cycleTime,
      delays.triangle,
      durations.triangle
    );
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

    // 更新所有元素的样式
    updateTriangleStyle(triangleProgress);
    updateLogoStyle(logoProgress);
    updateLineStyle(lineProgress);
    updateRoundStyle(roundProgress);

    // 继续下一帧
    animationIdRef.current = requestAnimationFrame(animate);
  };

  // 开始动画
  useEffect(() => {
    // 等待元素加载完成
    const startAnimation = () => {
      if (Object.values(elementsRef.current).every((el) => el !== null)) {
        animationIdRef.current = requestAnimationFrame(animate);
      } else {
        setTimeout(startAnimation, 100);
      }
    };

    startAnimation();

    // 清理函数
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
