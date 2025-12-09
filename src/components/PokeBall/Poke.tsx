// components/PokeBall/Poke.tsx
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { MessageFilled } from "@ant-design/icons";
import styles from "./PokeBall.module.css";

// 定义事件类型
type PokeBallEventType = "click" | "dragStart" | "dragEnd";

interface PokeBallProps {
  position: { x: number; y: number };
  onPokeBallEvent?: (eventType: PokeBallEventType, data?: any) => void;
  onClick?: () => void; // 保留向后兼容
}
// 创建全局事件管理器
class PokeBallEventManager {
  private listeners: Map<string, Function[]> = new Map();

  subscribe(eventType: PokeBallEventType, callback: Function) {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, []);
    }
    this.listeners.get(eventType)!.push(callback);
    return () => this.unsubscribe(eventType, callback);
  }

  unsubscribe(eventType: PokeBallEventType, callback: Function) {
    const callbacks = this.listeners.get(eventType);
    if (callbacks) {
      this.listeners.set(
        eventType,
        callbacks.filter((cb) => cb !== callback)
      );
    }
  }

  emit(eventType: PokeBallEventType, data?: any) {
    const callbacks = this.listeners.get(eventType);
    if (callbacks) {
      callbacks.forEach((callback) => callback(data));
    }
  }
}

// 导出事件管理器实例
export const pokeBallEventManager = new PokeBallEventManager();

const PokeBall: React.FC<PokeBallProps> = ({
  position,
  onPokeBallEvent,
  onClick,
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const [waveOffset, setWaveOffset] = useState(0);
  const [isClicking, setIsClicking] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | undefined>(undefined);
  const dragStartRef = useRef<{ x: number; y: number; time: number } | null>(
    null
  );
  const clickThreshold = 200; // 200ms 内认为是点击
  const moveThreshold = 5; // 移动超过 5px 认为是拖动

  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: "pokeball",
  });

  // 处理点击事件
  const handleRealClick = useCallback(() => {
    console.log("触发真实点击事件");
    setIsClicking(true);
    setTimeout(() => setIsClicking(false), 300);

    // 触发所有回调
    onPokeBallEvent?.("click");
    onClick?.();
    pokeBallEventManager.emit("click", {
      timestamp: Date.now(),
      position: { ...position },
      source: "pokeBall",
    });
  }, [onPokeBallEvent, onClick, position]);

  // 处理拖动开始
  const handleDragStart = useCallback(() => {
    console.log("开始拖动");
    setIsDragging(true);
    dragStartRef.current = {
      x: position.x,
      y: position.y,
      time: Date.now(),
    };

    onPokeBallEvent?.("dragStart");
    pokeBallEventManager.emit("dragStart");
  }, [onPokeBallEvent, position]);

  // 处理拖动结束
  const handleDragEnd = useCallback(() => {
    console.log("拖动结束");
    setIsDragging(false);

    // 检查是否是点击（拖动距离小且时间短）
    if (dragStartRef.current) {
      const dragDuration = Date.now() - dragStartRef.current.time;
      const dragDistance = Math.sqrt(
        Math.pow(position.x - dragStartRef.current.x, 2) +
          Math.pow(position.y - dragStartRef.current.y, 2)
      );

      console.log("拖动参数:", { dragDuration, dragDistance });

      // 如果是短距离快速操作，认为是点击
      if (dragDuration < clickThreshold && dragDistance < moveThreshold) {
        console.log("判断为点击，触发点击事件");
        handleRealClick();
      }

      dragStartRef.current = null;
    }

    onPokeBallEvent?.("dragEnd");
    pokeBallEventManager.emit("dragEnd", { position });
  }, [onPokeBallEvent, position, handleRealClick]);

  // 创建自定义事件处理器
  const customListeners = useMemo(() => {
    const handleMouseDown = (e: React.MouseEvent) => {
      console.log("鼠标按下");
      handleDragStart();
      listeners?.onMouseDown?.(e);
    };

    const handleTouchStart = (e: React.TouchEvent) => {
      console.log("触摸开始");
      handleDragStart();
      listeners?.onTouchStart?.(e);
    };

    return {
      onMouseDown: handleMouseDown,
      onTouchStart: handleTouchStart,
    };
  }, [listeners, handleDragStart]);

  // 监听 transform 变化来检测拖动结束
  useEffect(() => {
    if (!transform) {
      handleDragEnd();
    }
  }, [transform, handleDragEnd]);

  // 添加直接点击处理（作为备用方案）
  const handleDivClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      console.log("div点击事件触发");

      // 只有在非拖动状态下才处理点击
      if (!isDragging && dragStartRef.current) {
        const dragDuration = Date.now() - dragStartRef.current.time;
        if (dragDuration < clickThreshold) {
          handleRealClick();
        }
      }
    },
    [isDragging, handleRealClick]
  );

  // 水波动画
  useEffect(() => {
    if (!isHovered) {
      setWaveOffset(0);
      if (animationRef.current !== undefined) {
        cancelAnimationFrame(animationRef.current);
      }
      return;
    }

    let startTime: number;
    const animate = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const elapsed = timestamp - startTime;
      setWaveOffset((elapsed * 0.01) % (Math.PI * 2));
      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);
    return () => {
      if (animationRef.current !== undefined) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isHovered]);

  // 绘制圆形和水波效果
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const size = 80;
    canvas.width = size * 2;
    canvas.height = size * 2;
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    ctx.scale(2, 2);

    // 清空画布
    ctx.clearRect(0, 0, size, size);

    const centerX = size / 2;
    const centerY = size / 2;
    const baseRadius = size / 2 - 8;

    // 先绘制圆形作为基础
    ctx.beginPath();
    if (isHovered && waveOffset > 0) {
      // 动画时：绘制不规则波动效果
      for (let i = 0; i < Math.PI * 2; i += Math.PI / 16) {
        const wave1 = Math.sin(i * 4 + waveOffset) * 3;
        const wave2 = Math.cos(i * 3 + waveOffset * 1.5) * 2;
        const wave3 = Math.sin(i * 6 + waveOffset * 0.7) * 1;
        const waveTotal = wave1 + wave2 + wave3;

        const currentRadius = baseRadius + waveTotal;
        const x = centerX + Math.cos(i) * currentRadius;
        const y = centerY + Math.sin(i) * currentRadius;

        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.closePath();
    } else {
      // 静止时：绘制完美圆形
      ctx.arc(centerX, centerY, baseRadius, 0, Math.PI * 2);
      ctx.closePath();
    }

    // 创建一个画布作为蒙版
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = size;
    maskCanvas.height = size;
    const maskCtx = maskCanvas.getContext("2d");

    if (maskCtx) {
      // 绘制当前形状作为蒙版
      maskCtx.fillStyle = "white";
      maskCtx.fillRect(0, 0, size, size);
      maskCtx.globalCompositeOperation = "destination-in";
      maskCtx.beginPath();
      if (isHovered && waveOffset > 0) {
        for (let i = 0; i < Math.PI * 2; i += Math.PI / 16) {
          const wave1 = Math.sin(i * 4 + waveOffset) * 3;
          const wave2 = Math.cos(i * 3 + waveOffset * 1.5) * 2;
          const wave3 = Math.sin(i * 6 + waveOffset * 0.7) * 1;
          const waveTotal = wave1 + wave2 + wave3;

          const currentRadius = baseRadius + waveTotal;
          const x = centerX + Math.cos(i) * currentRadius;
          const y = centerY + Math.sin(i) * currentRadius;

          if (i === 0) {
            maskCtx.moveTo(x, y);
          } else {
            maskCtx.lineTo(x, y);
          }
        }
        maskCtx.closePath();
      } else {
        maskCtx.arc(centerX, centerY, baseRadius, 0, Math.PI * 2);
      }
      maskCtx.fill();

      // 保存当前上下文
      ctx.save();

      // 绘制不规则的颜色斑块（非渐变）
      const drawColorBlobs = () => {
        // 紫色斑块
        ctx.fillStyle = "rgba(62, 70, 221, 0.95)";
        ctx.beginPath();
        ctx.arc(
          centerX + Math.cos(waveOffset) * (baseRadius * 0.3),
          centerY + Math.sin(waveOffset * 0.8) * (baseRadius * 0.3),
          baseRadius * 0.5,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // 蓝色斑块
        ctx.fillStyle = "rgba(206, 59, 246, 0.9)";
        ctx.beginPath();
        ctx.arc(
          centerX + Math.cos(waveOffset + 1.5) * (baseRadius * 0.4),
          centerY + Math.sin(waveOffset * 1.2 + 1) * (baseRadius * 0.4),
          baseRadius * 0.45,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // 粉色斑块
        ctx.fillStyle = "rgba(218, 60, 131, 0.85)";
        ctx.beginPath();
        ctx.arc(
          centerX + Math.cos(waveOffset + 3) * (baseRadius * 0.35),
          centerY + Math.sin(waveOffset * 0.9 + 2) * (baseRadius * 0.35),
          baseRadius * 0.4,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // 靛蓝色斑块
        ctx.fillStyle = "rgba(99, 102, 241, 0.8)";
        ctx.beginPath();
        ctx.arc(
          centerX + Math.cos(waveOffset * 1.3) * (baseRadius * 0.25),
          centerY + Math.sin(waveOffset + 2.5) * (baseRadius * 0.25),
          baseRadius * 0.35,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // 混合斑点
        ctx.globalCompositeOperation = "lighter";

        // 添加一些混合效果
        ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(
            centerX + Math.cos(waveOffset * (i + 1)) * (baseRadius * 0.6),
            centerY + Math.sin(waveOffset * (i + 0.5)) * (baseRadius * 0.6),
            baseRadius * 0.1,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      };

      // 重置复合操作
      ctx.globalCompositeOperation = "source-over";

      // 创建背景色
      ctx.fillStyle = "#14c9c9"; // 基础紫色
      ctx.fillRect(0, 0, size, size);

      // 绘制颜色斑块
      drawColorBlobs();

      // 应用蒙版
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(maskCanvas, 0, 0);

      // 恢复上下文
      ctx.restore();

      // 添加高斯模糊效果模拟水彩混合
      ctx.filter = "blur(2px)";
      ctx.globalCompositeOperation = "overlay";
      ctx.drawImage(maskCanvas, 0, 0);
      ctx.filter = "none";
    } else {
      // 备用方案：使用传统渐变
      const gradient = ctx.createRadialGradient(
        centerX,
        centerY,
        0,
        centerX,
        centerY,
        baseRadius
      );
      gradient.addColorStop(0, "rgba(20, 201, 201, 0.95)"); // #14c9c9
      gradient.addColorStop(0.4, "rgba(42, 217, 217, 0.85)"); // #2ad9d9
      gradient.addColorStop(0.7, "rgba(64, 233, 233, 0.75)"); // #40e9e9
      gradient.addColorStop(1, "rgba(20, 184, 217, 0.65)"); // #14b8d9

      ctx.fillStyle = gradient;
      ctx.fill();
    }

    // 添加内部水波效果（仅在悬停时）
    if (isHovered) {
      ctx.globalCompositeOperation = "overlay";

      // 水波纹理
      ctx.beginPath();
      const innerWaveRadius = baseRadius * 0.75;

      for (let i = 0; i < Math.PI * 2; i += Math.PI / 24) {
        const waveHeight = Math.sin(i * 6 + waveOffset * 2) * 2.5;
        const currentRadius = innerWaveRadius + waveHeight;
        const x = centerX + Math.cos(i) * currentRadius;
        const y = centerY + Math.sin(i) * currentRadius;

        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.closePath();

      const waveGradient = ctx.createRadialGradient(
        centerX,
        centerY,
        baseRadius * 0.3,
        centerX,
        centerY,
        baseRadius * 0.85
      );
      waveGradient.addColorStop(0, "rgba(255, 255, 255, 0.3)");
      waveGradient.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = waveGradient;
      ctx.fill();

      // 水波流动的高光
      for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        const highlightRadius = baseRadius * (0.5 + j * 0.1);
        const highlightX =
          centerX + Math.cos(waveOffset + j * 1.2) * highlightRadius;
        const highlightY =
          centerY + Math.sin(waveOffset * 1.3 + j) * highlightRadius;
        ctx.arc(highlightX, highlightY, baseRadius * 0.08, 0, Math.PI * 2);

        const highlightGradient = ctx.createRadialGradient(
          highlightX,
          highlightY,
          0,
          highlightX,
          highlightY,
          baseRadius * 0.08
        );
        highlightGradient.addColorStop(
          0,
          `rgba(255, 255, 255, ${0.6 - j * 0.2})`
        );
        highlightGradient.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = highlightGradient;
        ctx.fill();
      }

      ctx.globalCompositeOperation = "source-over";
    }

    // 添加外层高光
    ctx.beginPath();
    const highlightSize = baseRadius * 0.15;
    const highlightX = centerX - baseRadius * 0.3;
    const highlightY = centerY - baseRadius * 0.3;
    ctx.ellipse(
      highlightX,
      highlightY,
      highlightSize * 2.5,
      highlightSize,
      Math.PI / 4,
      0,
      Math.PI * 2
    );

    const highlightOuterGradient = ctx.createRadialGradient(
      highlightX,
      highlightY,
      0,
      highlightX,
      highlightY,
      highlightSize * 2.5
    );
    highlightOuterGradient.addColorStop(0, "rgba(255, 255, 255, 0.8)");
    highlightOuterGradient.addColorStop(0.5, "rgba(255, 255, 255, 0.3)");
    highlightOuterGradient.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = highlightOuterGradient;
    ctx.fill();

    // 添加边缘光泽
    ctx.beginPath();
    if (isHovered) {
      for (let i = 0; i < Math.PI * 2; i += Math.PI / 16) {
        const wave1 = Math.sin(i * 4 + waveOffset) * 3;
        const wave2 = Math.cos(i * 3 + waveOffset * 1.5) * 2;
        const wave3 = Math.sin(i * 6 + waveOffset * 0.7) * 1;
        const waveTotal = wave1 + wave2 + wave3;

        const currentRadius = baseRadius + waveTotal;
        const x = centerX + Math.cos(i) * currentRadius;
        const y = centerY + Math.sin(i) * currentRadius;

        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
    } else {
      ctx.arc(centerX, centerY, baseRadius, 0, Math.PI * 2);
    }
    ctx.closePath();

    const strokeGradient = ctx.createLinearGradient(0, 0, size, size);
    strokeGradient.addColorStop(0, "rgba(255, 255, 255, 0.4)");
    strokeGradient.addColorStop(1, "rgba(255, 255, 255, 0.1)");
    ctx.strokeStyle = strokeGradient;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, [waveOffset, isHovered]);

  return (
    <div
      ref={setNodeRef}
      className={`${styles.pokeBallContainer} ${
        isHovered ? styles.hovered : ""
      } ${isClicking ? styles.clicking : ""}`}
      style={{
        transform: CSS.Translate.toString(transform),
        position: "fixed",
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
      {...attributes}
      {...customListeners}
      //onClick={handleDivClick} // 可选：如果需要
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* 背景光晕 */}
      {isHovered && <div className={styles.glow} />}

      {/* Canvas 绘制主体 */}
      <canvas ref={canvasRef} className={styles.canvas} />

      {/* 聊天图标 */}
      <div
        className={`${styles.icon} ${isHovered ? styles.iconHover : ""}`}
        onClick={handleRealClick} // 关键：添加点击事件
        onMouseDown={(e) => e.stopPropagation()} // 防止触发拖动
        onTouchStart={(e) => e.stopPropagation()} // 防止触摸触发拖动
        style={{
          cursor: "pointer", // 添加指针样式
          pointerEvents: "auto", // 确保可以点击
        }}
      >
        <MessageFilled />
      </div>

      {/* 内部波纹效果 */}
      {isHovered && <div className={styles.ripple} />}
    </div>
  );
};

export default PokeBall;
