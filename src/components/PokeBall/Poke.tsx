import React, { useState, useRef, useEffect } from "react";
import { MessageFilled } from "@ant-design/icons";
import styles from "./PokeBall.module.css";
import type { PokeProps } from "@/type/poke";

const Poke: React.FC<PokeProps> = ({
  onClick,
  className = "",
  initialPosition,
  visible = true,
}) => {
  // 添加一个标记来判断是否需要立即定位（无动画）
  const [immediate, setImmediate] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [opacity, setOpacity] = useState(visible ? 1 : 0);
  const [isMounted, setIsMounted] = useState(false);
  const ballRef = useRef<HTMLDivElement>(null);

  // 使用一个更简单的引用追踪拖动状态
  const dragStateRef = useRef({
    isDragging: false,
    startX: 0,
    startY: 0,
    startClientX: 0,
    startClientY: 0,
    hasMoved: false,
  });

  // 控制淡入淡出
  useEffect(() => {
    setIsMounted(true);

    if (visible) {
      setOpacity(1);
    } else {
      setOpacity(0);
    }
  }, [visible]);

  // 当 initialPosition 变化时更新位置
  useEffect(() => {
    if (initialPosition) {
      // 立即跳转到新位置（无动画）
      setImmediate(true);
      setPosition(initialPosition);

      // 短暂延迟后关闭立即模式，以便后续拖动有动画
      setTimeout(() => {
        setImmediate(false);
      }, 50);
    }
  }, [initialPosition]);

  // 初始位置
  useEffect(() => {
    if (!isMounted) return;

    const updatePosition = () => {
      if (!ballRef.current) return;

      const rect = ballRef.current.getBoundingClientRect();
      // const constraints = {
      //   minX: 0,
      //   minY: 0,
      //   maxX: window.innerWidth - rect.width,
      //   maxY: window.innerHeight - rect.height,
      // };

      if (!initialPosition) {
        setImmediate(true);
        setPosition({
          x: 20,
          y: window.innerHeight - rect.height - 20,
        });
        setTimeout(() => setImmediate(false), 50);
      }
    };

    const timer = setTimeout(updatePosition, 100);
    window.addEventListener("resize", updatePosition);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", updatePosition);
    };
  }, [initialPosition, isMounted]);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!ballRef.current) return;

    // const rect = ballRef.current.getBoundingClientRect();
    dragStateRef.current = {
      isDragging: true,
      startX: position.x,
      startY: position.y,
      startClientX: e.clientX,
      startClientY: e.clientY,
      hasMoved: false,
    };

    setIsDragging(true);
    document.addEventListener("mousemove", handleMouseMoveGlobal);
    document.addEventListener("mouseup", handleMouseUpGlobal);
  };

  const handleMouseMoveGlobal = (e: MouseEvent) => {
    if (!dragStateRef.current.isDragging) return;

    const deltaX = e.clientX - dragStateRef.current.startClientX;
    const deltaY = e.clientY - dragStateRef.current.startClientY;
    const moveDistance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

    if (moveDistance > 5) {
      dragStateRef.current.hasMoved = true;
    }

    if (dragStateRef.current.hasMoved && ballRef.current) {
      const newX = dragStateRef.current.startX + deltaX;
      const newY = dragStateRef.current.startY + deltaY;

      const rect = ballRef.current.getBoundingClientRect();
      const constraints = {
        minX: 0,
        minY: 0,
        maxX: window.innerWidth - rect.width,
        maxY: window.innerHeight - rect.height,
      };

      const boundedX = Math.max(
        constraints.minX,
        Math.min(constraints.maxX, newX)
      );
      const boundedY = Math.max(
        constraints.minY,
        Math.min(constraints.maxY, newY)
      );

      setPosition({ x: boundedX, y: boundedY });
    }
  };

  const handleMouseUpGlobal = (e: MouseEvent) => {
    if (!dragStateRef.current.isDragging) return;

    if (!dragStateRef.current.hasMoved && onClick) {
      onClick(position);
    }

    if (dragStateRef.current.hasMoved && ballRef.current) {
      const deltaX = e.clientX - dragStateRef.current.startClientX;
      const deltaY = e.clientY - dragStateRef.current.startClientY;

      const newX = dragStateRef.current.startX + deltaX;
      const newY = dragStateRef.current.startY + deltaY;

      const rect = ballRef.current.getBoundingClientRect();
      const constraints = {
        minX: 0,
        minY: 0,
        maxX: window.innerWidth - rect.width,
        maxY: window.innerHeight - rect.height,
      };

      const boundedX = Math.max(
        constraints.minX,
        Math.min(constraints.maxX, newX)
      );
      const boundedY = Math.max(
        constraints.minY,
        Math.min(constraints.maxY, newY)
      );

      setPosition({ x: boundedX, y: boundedY });
    }

    dragStateRef.current.isDragging = false;
    setIsDragging(false);
    document.removeEventListener("mousemove", handleMouseMoveGlobal);
    document.removeEventListener("mouseup", handleMouseUpGlobal);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || !ballRef.current) return;
    e.stopPropagation();

    const touch = e.touches[0];
    dragStateRef.current = {
      isDragging: true,
      startX: position.x,
      startY: position.y,
      startClientX: touch.clientX,
      startClientY: touch.clientY,
      hasMoved: false,
    };

    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (
      !dragStateRef.current.isDragging ||
      e.touches.length !== 1 ||
      !ballRef.current
    )
      return;
    e.preventDefault();

    const touch = e.touches[0];
    const deltaX = touch.clientX - dragStateRef.current.startClientX;
    const deltaY = touch.clientY - dragStateRef.current.startClientY;
    const moveDistance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

    if (moveDistance > 8) {
      dragStateRef.current.hasMoved = true;
    }

    if (dragStateRef.current.hasMoved) {
      const newX = dragStateRef.current.startX + deltaX;
      const newY = dragStateRef.current.startY + deltaY;

      const rect = ballRef.current.getBoundingClientRect();
      const constraints = {
        minX: 0,
        minY: 0,
        maxX: window.innerWidth - rect.width,
        maxY: window.innerHeight - rect.height,
      };

      const boundedX = Math.max(
        constraints.minX,
        Math.min(constraints.maxX, newX)
      );
      const boundedY = Math.max(
        constraints.minY,
        Math.min(constraints.maxY, newY)
      );

      setPosition({ x: boundedX, y: boundedY });
    }
  };

  const handleTouchEnd = () => {
    if (!dragStateRef.current.isDragging) return;

    if (!dragStateRef.current.hasMoved && onClick) {
      onClick(position);
    }

    dragStateRef.current.isDragging = false;
    setIsDragging(false);
  };

  useEffect(() => {
    return () => {
      document.removeEventListener("mousemove", handleMouseMoveGlobal);
      document.removeEventListener("mouseup", handleMouseUpGlobal);
    };
  }, []);

  if (!visible && opacity === 0 && !isMounted) {
    return null;
  }

  const style: React.CSSProperties = {
    left: `${position.x}px`,
    top: `${position.y}px`,
    position: "fixed",
    cursor: isDragging ? "grabbing" : "grab",
    zIndex: 10000,
    // 如果是立即跳转或者是拖动状态，禁用过渡动画
    transition:
      immediate || isDragging
        ? "opacity 0.3s ease"
        : "left 0.15s ease, top 0.15s ease, opacity 0.3s ease",
    userSelect: "none",
    WebkitUserSelect: "none",
    touchAction: "none",
    opacity: opacity,
  };

  const combinedClassName = `${styles.pokeBall} ${className} ${
    isDragging ? styles.dragging : ""
  }`;

  return (
    <div
      ref={ballRef}
      style={style}
      className={combinedClassName}
      onMouseDown={handleMouseDown}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className={styles.pokeBallBody}>
        <div className={styles.centerGlow}></div>
        <div className={styles.orbitalRing}></div>
        <div className={`${styles.orbitalRing} ${styles.ring2}`}></div>
        <div className={`${styles.orbitalRing} ${styles.ring3}`}></div>
        <div className={styles.pokeIcon}>
          <MessageFilled />
        </div>
      </div>
    </div>
  );
};

export default Poke;
