import React, { useState, useRef, useEffect } from "react";
import { MessageFilled } from "@ant-design/icons";
import styles from "./PokeBall.module.css";
import type { PokeProps } from "@/type/poke";

const Poke: React.FC<PokeProps> = ({
  onClick,
  className = "",
  initialPosition,
  visible = true, // 新增可见性控制
}) => {
  // 如果不显示，返回null
  if (!visible) {
    return null;
  }
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const ballRef = useRef<HTMLDivElement>(null);

  // 关键修复：使用一个更简单的引用追踪拖动状态
  const dragStateRef = useRef({
    isDragging: false,
    startX: 0,
    startY: 0,
    startClientX: 0,
    startClientY: 0,
    hasMoved: false, // 标记是否已经移动过
  });

  // 初始位置
  useEffect(() => {
    const updatePosition = () => {
      if (!ballRef.current) return;

      const rect = ballRef.current.getBoundingClientRect();
      const constraints = {
        minX: 0,
        minY: 0,
        maxX: window.innerWidth - rect.width,
        maxY: window.innerHeight - rect.height,
      };

      if (!initialPosition) {
        // 默认左下角
        setPosition({
          x: 20,
          y: window.innerHeight - rect.height - 20,
        });
      } else {
        const safeX = Math.max(
          constraints.minX,
          Math.min(constraints.maxX, initialPosition.x)
        );
        const safeY = Math.max(
          constraints.minY,
          Math.min(constraints.maxY, initialPosition.y)
        );
        setPosition({ x: safeX, y: safeY });
      }
    };

    const timer = setTimeout(updatePosition, 100);
    window.addEventListener("resize", updatePosition);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", updatePosition);
    };
  }, [initialPosition]);

  // 鼠标按下 - 开始
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!ballRef.current) return;

    const rect = ballRef.current.getBoundingClientRect();

    // 重置拖动状态
    dragStateRef.current = {
      isDragging: true,
      startX: position.x,
      startY: position.y,
      startClientX: e.clientX,
      startClientY: e.clientY,
      hasMoved: false,
    };

    setIsDragging(true);

    // 添加全局事件监听
    document.addEventListener("mousemove", handleMouseMoveGlobal);
    document.addEventListener("mouseup", handleMouseUpGlobal);
  };

  // 全局鼠标移动处理
  const handleMouseMoveGlobal = (e: MouseEvent) => {
    if (!dragStateRef.current.isDragging) return;

    const deltaX = e.clientX - dragStateRef.current.startClientX;
    const deltaY = e.clientY - dragStateRef.current.startClientY;

    // 计算移动距离
    const moveDistance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

    // 如果移动距离超过阈值，标记为已经移动
    if (moveDistance > 5) {
      dragStateRef.current.hasMoved = true;
    }

    // 如果已经移动了，就更新位置
    if (dragStateRef.current.hasMoved && ballRef.current) {
      const newX = dragStateRef.current.startX + deltaX;
      const newY = dragStateRef.current.startY + deltaY;

      // 边界检查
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

  // 全局鼠标抬起处理
  const handleMouseUpGlobal = (e: MouseEvent) => {
    if (!dragStateRef.current.isDragging) return;

    // 如果是点击（没有移动或移动距离很小），则触发点击事件
    if (!dragStateRef.current.hasMoved && onClick) {
      onClick(position); // 传递当前位置
    }

    // 更新最后的位置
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

    // 重置状态
    dragStateRef.current.isDragging = false;
    setIsDragging(false);

    // 移除事件监听
    document.removeEventListener("mousemove", handleMouseMoveGlobal);
    document.removeEventListener("mouseup", handleMouseUpGlobal);
  };

  // 触摸事件处理
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || !ballRef.current) return;
    e.stopPropagation();

    const touch = e.touches[0];

    // 重置拖动状态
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

    // 计算移动距离
    const moveDistance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

    // 如果移动距离超过阈值，标记为已经移动
    if (moveDistance > 8) {
      // 触摸阈值稍大
      dragStateRef.current.hasMoved = true;
    }

    // 如果已经移动了，就更新位置
    if (dragStateRef.current.hasMoved) {
      const newX = dragStateRef.current.startX + deltaX;
      const newY = dragStateRef.current.startY + deltaY;

      // 边界检查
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

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!dragStateRef.current.isDragging) return;

    // 如果是点击（没有移动或移动距离很小），则触发点击事件
    if (!dragStateRef.current.hasMoved && onClick) {
      onClick(position); // 传递当前位置
    }

    // 重置状态
    dragStateRef.current.isDragging = false;
    setIsDragging(false);
  };

  // 清理事件监听
  useEffect(() => {
    return () => {
      document.removeEventListener("mousemove", handleMouseMoveGlobal);
      document.removeEventListener("mouseup", handleMouseUpGlobal);
    };
  }, []);

  const style: React.CSSProperties = {
    left: `${position.x}px`,
    top: `${position.y}px`,
    position: "fixed",
    cursor: isDragging ? "grabbing" : "grab",
    zIndex: 10000, // 高于 Drawer(1000) 和 Dock(1001)，低于 PokeChat(10001)
    transition: isDragging ? "none" : "left 0.15s ease, top 0.15s ease",
    userSelect: "none",
    WebkitUserSelect: "none",
    touchAction: "none", // 防止浏览器默认触摸行为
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

        {/* 三道光环 */}
        <div className={styles.orbitalRing}></div>
        <div className={`${styles.orbitalRing} ${styles.ring2}`}></div>
        <div className={`${styles.orbitalRing} ${styles.ring3}`}></div>

        {/* 消息图标 */}
        <div className={styles.pokeIcon}>
          <MessageFilled />
        </div>
      </div>
    </div>
  );
};

export default Poke;
