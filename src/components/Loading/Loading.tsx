import { useEffect, useRef, useCallback, useMemo } from "react";
import styles from "./Loading.module.css";
import type {
  LoadingElementsProps,
  AnimationConfigProps,
} from "@/type/loading";

// 动画阶段类型
type AnimationPhase = "drawing" | "glowing" | "fading_out" | "resetting";

const Loading = () => {
  const elementsRef = useRef<LoadingElementsProps>({
    logo: null,
    line: null,
    round: null,
    container: null,
  });

  const animationIdRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const currentPhaseRef = useRef<AnimationPhase>("drawing");

  // 使用 useMemo 缓存配置
  const config = useMemo<AnimationConfigProps>(
    () => ({
      totalDuration: 4000,
      delays: { logo: 300, line: 1400, round: 1800 },
      durations: { logo: 800, line: 300, round: 700 },
      glowStartTime: 2500,
      fadeOutTime: 3000,
      resetTime: 3500,
    }),
    []
  );

  // 获取元素
  const getElement = useCallback(
    (key: keyof LoadingElementsProps): HTMLElement | null => {
      if (!elementsRef.current[key]) {
        if (key === "container") {
          const element = document.querySelector(`.${styles.loadingContent}`);
          elementsRef.current[key] = element as HTMLElement;
        } else {
          const element = document.querySelector(`.${styles[key]}`);
          elementsRef.current[key] = element as HTMLElement;
        }
      }
      return elementsRef.current[key];
    },
    []
  );

  // 安全地设置样式
  const setElementStyle = useCallback(
    (element: HTMLElement | null, styleProps: Record<string, string>) => {
      if (element) {
        Object.entries(styleProps).forEach(([key, value]) => {
          if (value !== undefined && value !== null) {
            element.style[key as any] = value;
          }
        });
      }
    },
    []
  );

  // 重置所有元素到初始状态（不重置阶段）
  const resetElementsToInitialState = useCallback(() => {
    const logo = getElement("logo");
    const line = getElement("line");
    const round = getElement("round");
    const container = getElement("container");

    const resetElement = (
      element: HTMLElement | null,
      type: "logo" | "line" | "round" | "container"
    ) => {
      if (!element) return;

      setElementStyle(element, {
        animation: "none",
        opacity: "0.3",
        transform: "none",
        filter: "none",
        boxShadow: "none",
        transition: "none",
      });

      if (type === "logo") {
        setElementStyle(element, {
          borderColor: "transparent",
          borderTopColor: "transparent",
          borderRightColor: "transparent",
          borderBottomColor: "transparent",
          borderLeftColor: "transparent",
        });
      } else if (type === "line") {
        setElementStyle(element, {
          clipPath: "inset(0 100% 0 0)",
        });
      } else if (type === "round") {
        setElementStyle(element, {
          borderColor: "transparent",
          transform: "scale(0) rotate(0deg)",
        });
      } else if (type === "container") {
        setElementStyle(element, {
          opacity: "1",
          filter: "none",
        });
      }
    };

    resetElement(logo, "logo");
    resetElement(line, "line");
    resetElement(round, "round");
    resetElement(container, "container");
  }, [getElement, setElementStyle]);

  // 进度计算函数
  const calculateProgress = useCallback(
    (currentTime: number, delay: number, duration: number): number => {
      const elapsed = currentTime - delay;
      if (elapsed < 0) return 0;
      if (elapsed > duration) return 1;
      return elapsed / duration;
    },
    []
  );

  // 缓动函数
  const easeOutCubic = useCallback((x: number): number => {
    return 1 - Math.pow(1 - x, 3);
  }, []);

  const easeInOutCubic = useCallback((x: number): number => {
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }, []);

  // 绘制阶段 - 更新 logo 样式
  const updateLogoStyle = useCallback(
    (progress: number) => {
      const element = getElement("logo");
      if (!element) return;

      if (progress <= 0.01) {
        setElementStyle(element, { boxShadow: "none" });
        return;
      }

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

      const opacity = Math.min(1, 0.3 + progress * 0.7);
      setElementStyle(element, {
        borderColor: borderColor,
        opacity: opacity.toString(),
      });

      if (progress >= 0.6) {
        const shadowIntensity = (progress - 0.6) * 2.5;
        if (shadowIntensity > 0) {
          const blur = Math.min(15, 5 + shadowIntensity * 10);
          const alpha = Math.min(0.6, 0.2 + shadowIntensity * 0.4);
          setElementStyle(element, {
            boxShadow: `0 0 ${blur}px rgba(255, 255, 255, ${alpha})`,
          });
        }
      } else {
        setElementStyle(element, { boxShadow: "none" });
      }

      if (progress >= 0.8) {
        const scale = 1 + (progress - 0.8) * 0.1;
        setElementStyle(element, { transform: `scale(${scale})` });
      } else if (progress > 0) {
        setElementStyle(element, { transform: "scale(1)" });
      }
    },
    [getElement, setElementStyle]
  );

  // 绘制阶段 - 更新 line 样式
  const updateLineStyle = useCallback(
    (progress: number) => {
      const element = getElement("line");
      if (!element) return;

      const easedProgress = easeOutCubic(progress);
      const width = Math.min(100, easedProgress * 120);
      const opacity = 0.3 + progress * 0.7;

      setElementStyle(element, {
        clipPath: `inset(0 ${100 - width}% 0 0)`,
        opacity: opacity.toString(),
      });

      if (progress >= 0.7) {
        const bounce = Math.sin(progress * Math.PI * 4) * 2;
        setElementStyle(element, { transform: `translateX(${bounce}px)` });
      } else if (progress >= 1) {
        setElementStyle(element, { transform: "translateX(0)" });
      }

      if (progress >= 0.6) {
        const glow = (progress - 0.6) * 2.5;
        setElementStyle(element, {
          filter: `drop-shadow(0 0 ${glow}px rgba(255, 255, 255, 0.5))`,
        });
      }
    },
    [getElement, setElementStyle, easeOutCubic]
  );

  // 绘制阶段 - 更新 round 样式
  const updateRoundStyle = useCallback(
    (progress: number) => {
      const element = getElement("round");
      if (!element) return;

      if (progress <= 0.01) {
        setElementStyle(element, { boxShadow: "none" });
      }

      let scale = 0;
      let rotate = 0;

      if (progress <= 0.25) {
        const phaseProgress = progress / 0.25;
        scale = 0.3 * phaseProgress;
        rotate = 90 * phaseProgress;
      } else if (progress <= 0.5) {
        const phaseProgress = (progress - 0.25) / 0.25;
        scale = 0.3 + 0.3 * phaseProgress;
        rotate = 90 + 90 * phaseProgress;
      } else if (progress <= 0.75) {
        const phaseProgress = (progress - 0.5) / 0.25;
        scale = 0.6 + 0.25 * phaseProgress;
        rotate = 180 + 90 * phaseProgress;
      } else {
        const phaseProgress = (progress - 0.75) / 0.25;
        scale = 0.85 + 0.15 * phaseProgress;
        rotate = 270 + 90 * phaseProgress;
      }

      const opacity = 0.3 + progress * 0.7;
      setElementStyle(element, {
        transform: `scale(${scale}) rotate(${rotate}deg)`,
        opacity: opacity.toString(),
      });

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

      setElementStyle(element, { borderColor: borderColor });

      if (progress >= 0.6) {
        const shadowIntensity = (progress - 0.6) * 2;
        if (shadowIntensity > 0) {
          setElementStyle(element, {
            boxShadow: `0 0 ${5 + shadowIntensity * 10}px rgba(255, 255, 255, ${
              0.2 + shadowIntensity * 0.3
            })`,
          });
        }
      } else {
        setElementStyle(element, { boxShadow: "none" });
      }

      if (progress >= 0.8) {
        const pulse = Math.sin(progress * Math.PI * 6) * 0.05;
        setElementStyle(element, {
          transform: `scale(${scale + pulse}) rotate(${rotate}deg)`,
        });
      }
    },
    [getElement, setElementStyle]
  );

  // 发光阶段 - 整体发光效果
  const applyGlowEffect = useCallback(
    (progress: number) => {
      const logo = getElement("logo");
      const line = getElement("line");
      const round = getElement("round");
      const container = getElement("container");

      // 计算发光强度
      const glowIntensity = progress * 3;
      const blur = 10 + glowIntensity * 20;
      const alpha = 0.3 + glowIntensity * 0.4;
      const glowFilter = `drop-shadow(0 0 ${blur}px rgba(255, 255, 255, ${alpha}))`;
      const glowShadow = `0 0 ${blur}px rgba(255, 255, 255, ${alpha})`;

      // 应用发光效果到每个元素
      const elements = [logo, line, round];
      elements.forEach((element) => {
        if (element) {
          setElementStyle(element, {
            filter: glowFilter,
            boxShadow: glowShadow,
          });

          // 轻微放大效果
          if (element === logo) {
            const scale = 1 + progress * 0.1;
            setElementStyle(element, { transform: `scale(${scale})` });
          }
        }
      });

      // 容器整体发光
      if (container) {
        setElementStyle(container, {
          filter: `drop-shadow(0 0 ${blur * 1.5}px rgba(255, 255, 255, ${
            alpha * 0.8
          }))`,
        });
      }
    },
    [getElement, setElementStyle]
  );

  // 淡出阶段
  const applyFadeOutEffect = useCallback(
    (progress: number) => {
      const logo = getElement("logo");
      const line = getElement("line");
      const round = getElement("round");
      const container = getElement("container");

      // 计算淡出透明度
      const opacity = 1 - easeInOutCubic(progress);

      // 所有元素淡出
      const elements = [logo, line, round, container];
      elements.forEach((element) => {
        if (element) {
          setElementStyle(element, { opacity: opacity.toString() });

          // 同时缩小
          if (element === logo || element === round) {
            const scale = 1 - progress * 0.2;
            const currentTransform = element.style.transform || "";
            const rotateMatch = currentTransform.match(/rotate\(([^)]+)deg\)/);
            const rotate = rotateMatch ? rotateMatch[1] : "0";
            setElementStyle(element, {
              transform: `scale(${scale}) rotate(${rotate}deg)`,
            });
          }
        }
      });

      // 发光效果减弱
      const glowIntensity = (1 - progress) * 2;
      const blur = glowIntensity * 15;
      const alpha = glowIntensity * 0.3;

      if (container) {
        setElementStyle(container, {
          filter: `drop-shadow(0 0 ${blur}px rgba(255, 255, 255, ${alpha}))`,
        });
      }
    },
    [getElement, setElementStyle, easeInOutCubic]
  );

  // 动画主循环 - 修改为无限循环
  const animate = useCallback(
    (timestamp: number) => {
      if (!startTimeRef.current) {
        startTimeRef.current = timestamp;
      }

      const elapsed = timestamp - startTimeRef.current;
      const cycleTime = elapsed % config.totalDuration;

      const { delays, durations, glowStartTime, fadeOutTime, resetTime } =
        config;

      // 根据时间判断当前阶段
      let currentPhase: AnimationPhase = "drawing";
      let phaseProgress = 0;

      if (cycleTime < glowStartTime) {
        currentPhase = "drawing";
        phaseProgress = cycleTime / glowStartTime;
      } else if (cycleTime < fadeOutTime) {
        currentPhase = "glowing";
        phaseProgress =
          (cycleTime - glowStartTime) / (fadeOutTime - glowStartTime);
      } else if (cycleTime < resetTime) {
        currentPhase = "fading_out";
        phaseProgress = (cycleTime - fadeOutTime) / (resetTime - fadeOutTime);
      } else {
        currentPhase = "resetting";
        phaseProgress =
          (cycleTime - resetTime) / (config.totalDuration - resetTime);
      }

      // 更新阶段
      if (currentPhaseRef.current !== currentPhase) {
        currentPhaseRef.current = currentPhase;

        // 当进入重置阶段时，重置元素为初始状态
        if (currentPhase === "resetting") {
          // 立即重置元素
          resetElementsToInitialState();
        }
      }

      // 根据阶段执行不同的动画
      switch (currentPhase) {
        case "drawing":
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
          break;

        case "glowing":
          applyGlowEffect(phaseProgress);
          break;

        case "fading_out":
          applyFadeOutEffect(phaseProgress);
          break;

        case "resetting":
          // 在重置阶段，元素已经被重置，不需要额外操作
          // 只需等待时间过去，下一轮会自动开始
          break;
      }

      // 无限循环
      animationIdRef.current = requestAnimationFrame(animate);
    },
    [
      config,
      calculateProgress,
      updateLogoStyle,
      updateLineStyle,
      updateRoundStyle,
      applyGlowEffect,
      applyFadeOutEffect,
      resetElementsToInitialState,
    ]
  );

  // 初始化并启动动画
  useEffect(() => {
    const initialize = () => {
      resetElementsToInitialState();

      const startAnimation = () => {
        const logo = getElement("logo");
        const line = getElement("line");
        const round = getElement("round");
        const container = getElement("container");

        if (logo && line && round && container) {
          if (animationIdRef.current) {
            cancelAnimationFrame(animationIdRef.current);
          }
          startTimeRef.current = null;
          currentPhaseRef.current = "drawing";
          animationIdRef.current = requestAnimationFrame(animate);
        } else {
          setTimeout(startAnimation, 50);
        }
      };

      startAnimation();
    };

    const timer = setTimeout(initialize, 100);

    return () => {
      clearTimeout(timer);
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
      }
    };
  }, [animate, resetElementsToInitialState, getElement]);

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
