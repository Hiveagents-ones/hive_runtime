"use client";

import React, {
  useRef,
  useState,
  useEffect,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import {
  motion,
  useMotionValue,
  useTransform,
  useSpring,
  type MotionValue,
  type PanInfo,
} from "motion/react";

import { cn } from "@/lib/utils";
import "./Dock.css";

const DEFAULT_MAGNIFICATION = 60;
const DEFAULT_DISTANCE = 140;
const DEFAULT_SIZE = 40;

export interface DockPosition {
  x: number;
  y: number;
}

export interface DockProps {
  /** 子元素 */
  children?: ReactNode;
  /** 自定义类名 */
  className?: string;
  /** 图标的默认大小（像素） */
  iconSize?: number;
  /** 鼠标悬停时图标的放大大小（像素） */
  iconMagnification?: number;
  /** 放大效果的影响距离（像素） */
  iconDistance?: number;
  /** Dock 的方向 */
  direction?: "top" | "middle" | "bottom";
  /** 是否支持折叠功能 */
  collapsible?: boolean;
  /** 受控模式：是否折叠 */
  collapsed?: boolean;
  /** 非受控模式：默认是否折叠 */
  defaultCollapsed?: boolean;
  /** 折叠状态改变时的回调 */
  onCollapsedChange?: (collapsed: boolean) => void;
  /** 折叠时显示的图标/头像（必须在 collapsible 为 true 时提供） */
  collapsedIcon?: ReactNode;
  /** 展开按钮的图标 */
  expandIcon?: ReactNode;
  /** 收起按钮的图标 */
  collapseIcon?: ReactNode;
  /** 是否可拖拽 */
  draggable?: boolean;
  /** 拖拽约束的容器 (CSS 选择器或 RefObject) */
  dragConstraints?:
    | React.RefObject<HTMLElement | null>
    | { top?: number; left?: number; right?: number; bottom?: number };
  /** 拖拽结束时的回调 */
  onDragEnd?: (position: DockPosition) => void;
  /** 初始位置 */
  initialPosition?: DockPosition;
}

export interface DockIconProps {
  /** 子元素 */
  children?: ReactNode;
  /** 自定义类名 */
  className?: string;
  /** 图标的大小（像素），会覆盖 Dock 的 iconSize */
  size?: number;
  /** 放大后的大小（像素），会覆盖 Dock 的 iconMagnification */
  magnification?: number;
  /** 放大效果的影响距离（像素），会覆盖 Dock 的 iconDistance */
  distance?: number;
  /** 禁用放大效果 */
  disableMagnification?: boolean;
  /** 内部使用：鼠标 X 位置 */
  mouseX?: MotionValue<number>;
}

// Context 用于在 Dock 和 DockIcon 之间共享状态
interface DockContextValue {
  mouseX: MotionValue<number>;
  iconSize: number;
  iconMagnification: number;
  iconDistance: number;
}

const DockContext = React.createContext<DockContextValue | null>(null);

// 默认展开图标
const DefaultExpandIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="15 18 9 12 15 6" />
  </svg>
);

// 默认收起图标
const DefaultCollapseIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="9 18 15 12 9 6" />
  </svg>
);

/**
 * Dock 组件
 * 一个类似 macOS 的 Dock 栏，支持鼠标悬停放大效果、折叠功能和拖拽功能
 */
export function Dock({
  children,
  className,
  iconSize = DEFAULT_SIZE,
  iconMagnification = DEFAULT_MAGNIFICATION,
  iconDistance = DEFAULT_DISTANCE,
  direction = "bottom",
  collapsible = false,
  collapsed: controlledCollapsed,
  defaultCollapsed = false,
  onCollapsedChange,
  collapsedIcon,
  expandIcon = <DefaultExpandIcon />,
  collapseIcon = <DefaultCollapseIcon />,
  draggable = false,
  dragConstraints,
  onDragEnd,
  initialPosition,
}: DockProps) {
  const mouseX = useMotionValue(Infinity);
  const [internalCollapsed, setInternalCollapsed] = useState(defaultCollapsed);
  const [isDragging, setIsDragging] = useState(false);
  // 保存当前位置
  const [currentPosition, setCurrentPosition] = useState<DockPosition>(() => {
    if (initialPosition) {
      return initialPosition;
    }
    // 默认位置
    return { x: 20, y: 20 };
  });

  const dockRef = useRef<HTMLDivElement>(null);
  const [dockSize, setDockSize] = useState({
    collapsed: { width: 0, height: 0 },
    expanded: { width: 0, height: 0 },
  });
  const [isMounted, setIsMounted] = useState(false);
  const [isExpanding, setIsExpanding] = useState(false);

  // 支持受控和非受控模式
  const isCollapsed = controlledCollapsed ?? internalCollapsed;

  // 监听组件大小变化
  useEffect(() => {
    if (dockRef.current) {
      const updateSize = () => {
        const rect = dockRef.current!.getBoundingClientRect();
        if (isCollapsed) {
          setDockSize((prev) => ({
            ...prev,
            collapsed: { width: rect.width, height: rect.height },
          }));
        } else {
          setDockSize((prev) => ({
            ...prev,
            expanded: { width: rect.width, height: rect.height },
          }));
        }
      };

      updateSize();
      setIsMounted(true);

      // 监听窗口大小变化
      window.addEventListener("resize", updateSize);
      return () => window.removeEventListener("resize", updateSize);
    }
  }, [isCollapsed]);

  // 获取约束容器
  const getContainerElement = (): HTMLElement => {
    if (
      dragConstraints &&
      "current" in dragConstraints &&
      dragConstraints.current
    ) {
      return dragConstraints.current;
    }
    return document.documentElement;
  };

  // 智能调整位置 - 确保展开时不会超出边界
  const getSmartPosition = (
    x: number,
    y: number,
    isCollapsedMode: boolean
  ): DockPosition => {
    const container = getContainerElement();
    const containerRect = container.getBoundingClientRect();

    // 使用实际或预估的尺寸
    const currentWidth = isCollapsedMode
      ? dockSize.collapsed.width
      : dockSize.expanded.width;
    const currentHeight = isCollapsedMode
      ? dockSize.collapsed.height
      : dockSize.expanded.height;

    // 如果尺寸为0（未测量），使用预估尺寸
    const width = currentWidth > 0 ? currentWidth : isCollapsedMode ? 120 : 400;
    const height = currentHeight > 0 ? currentHeight : 56;

    // 计算最大可移动范围
    const maxX = Math.max(0, containerRect.width - width);
    const maxY = Math.max(0, containerRect.height - height);

    let safeX = Math.max(0, Math.min(x, maxX));
    let safeY = Math.max(0, Math.min(y, maxY));

    // 特殊处理：如果从右侧边缘展开，调整到左侧显示
    if (!isCollapsedMode && isCollapsed) {
      const margin = 20; // 安全边距
      if (safeX + width > containerRect.width - margin) {
        safeX = containerRect.width - width - margin;
      }
      if (safeY + height > containerRect.height - margin) {
        safeY = containerRect.height - height - margin;
      }
    }

    return { x: safeX, y: safeY };
  };

  // 计算拖拽约束
  const calculateDragConstraints = () => {
    const container = getContainerElement();
    const containerRect = container.getBoundingClientRect();

    // 如果提供了自定义约束，直接使用
    if (dragConstraints) {
      return dragConstraints;
    }

    const width = isCollapsed
      ? dockSize.collapsed.width
      : dockSize.expanded.width;
    const height = isCollapsed
      ? dockSize.collapsed.height
      : dockSize.expanded.height;

    // 计算默认约束：不能拖出容器
    return {
      top: 0,
      left: 0,
      right: Math.max(0, containerRect.width - width),
      bottom: Math.max(0, containerRect.height - height),
    };
  };

  const handleToggle = async () => {
    if (isExpanding) return;

    setIsExpanding(true);

    if (dockRef.current && isMounted) {
      // 获取当前安全位置
      const container = getContainerElement();
      const containerRect = container.getBoundingClientRect();
      const rect = dockRef.current.getBoundingClientRect();

      let x = rect.left - containerRect.left;
      let y = rect.top - containerRect.top;

      // 确保切换前的位置是安全的
      const safePosition = getSmartPosition(x, y, isCollapsed);
      setCurrentPosition(safePosition);
    }

    const newCollapsed = !isCollapsed;

    // 短暂延迟确保位置更新
    setTimeout(() => {
      if (controlledCollapsed === undefined) {
        setInternalCollapsed(newCollapsed);
      }
      onCollapsedChange?.(newCollapsed);
      setIsExpanding(false);
    }, 50);
  };

  const handleDragStart = () => {
    setIsDragging(true);
  };

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    _info: PanInfo
  ) => {
    setIsDragging(false);

    if (onDragEnd && dockRef.current && isMounted) {
      const container = getContainerElement();
      const containerRect = container.getBoundingClientRect();
      const rect = dockRef.current.getBoundingClientRect();

      // 计算相对于容器的位置
      const x = rect.left - containerRect.left;
      const y = rect.top - containerRect.top;

      // 确保最终位置安全
      const safePosition = getSmartPosition(x, y, isCollapsed);
      setCurrentPosition(safePosition);
      onDragEnd(safePosition);
    }
  };

  const renderChildren = () => {
    return React.Children.map(children, (child) => {
      if (React.isValidElement(child)) {
        return child;
      }
      return child;
    });
  };

  // 获取当前位置样式
  const getPositionStyle = (): React.CSSProperties => {
    if (!draggable) return {};

    const safePosition = getSmartPosition(
      currentPosition.x,
      currentPosition.y,
      isCollapsed
    );

    return {
      position: "fixed" as const,
      left: `${safePosition.x}px`,
      top: `${safePosition.y}px`,
      zIndex: 1000,
      transform: "none",
    };
  };

  // 拖拽相关的 props
  const dragProps = draggable
    ? {
        drag: true as const,
        dragMomentum: false,
        dragElastic: 0,
        dragConstraints: calculateDragConstraints(),
        onDragStart: handleDragStart,
        onDragEnd: handleDragEnd,
        whileDrag: { scale: 1.02, cursor: "grabbing" },
        dragTransition: { power: 0, timeConstant: 0 },
      }
    : {};

  // 折叠状态的渲染
  if (collapsible && isCollapsed) {
    return (
      <motion.div
        key="dock-collapsed"
        ref={dockRef}
        initial={false}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.2 }}
        className={cn(
          "dock dock--collapsed",
          draggable && "dock--draggable",
          isDragging && "dock--dragging",
          className
        )}
        style={getPositionStyle()}
        {...dragProps}
      >
        {/* 用户头像/图标 */}
        {collapsedIcon && (
          <div className="dock-collapsed-icon">{collapsedIcon}</div>
        )}
        {/* 展开按钮 */}
        <button
          className="dock-toggle-btn"
          onClick={handleToggle}
          aria-label="展开 Dock"
          type="button"
          disabled={isExpanding}
        >
          {expandIcon}
        </button>
      </motion.div>
    );
  }

  return (
    <DockContext.Provider
      value={{ mouseX, iconSize, iconMagnification, iconDistance }}
    >
      <motion.div
        key="dock-expanded"
        ref={dockRef}
        initial={false}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.2 }}
        onMouseMove={(e) => !isDragging && mouseX.set(e.pageX)}
        onMouseLeave={() => mouseX.set(Infinity)}
        className={cn(
          "dock",
          direction === "top" && "dock--top",
          direction === "middle" && "dock--middle",
          direction === "bottom" && "dock--bottom",
          draggable && "dock--draggable",
          isDragging && "dock--dragging",
          className
        )}
        style={getPositionStyle()}
        {...dragProps}
      >
        {renderChildren()}
        {/* 收起按钮 */}
        {collapsible && (
          <button
            className="dock-toggle-btn"
            onClick={handleToggle}
            aria-label="收起 Dock"
            type="button"
            disabled={isExpanding}
          >
            {collapseIcon}
          </button>
        )}
      </motion.div>
    </DockContext.Provider>
  );
}

/**
 * DockIcon 组件
 * Dock 中的单个图标，支持鼠标悬停放大效果
 */
export function DockIcon({
  children,
  className,
  size,
  magnification,
  distance,
  disableMagnification = false,
  mouseX: externalMouseX,
}: DockIconProps) {
  const ref = useRef<HTMLDivElement>(null);
  const context = React.useContext(DockContext);

  // 使用外部传入的值或 context 中的值或默认值
  const finalSize = size ?? context?.iconSize ?? DEFAULT_SIZE;
  const finalMagnification =
    magnification ?? context?.iconMagnification ?? DEFAULT_MAGNIFICATION;
  const finalDistance = distance ?? context?.iconDistance ?? DEFAULT_DISTANCE;
  const defaultMouseX = useMotionValue(Infinity);
  const mouseX = externalMouseX ?? context?.mouseX ?? defaultMouseX;

  const distanceCalc = useTransform(mouseX, (val: number) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return val - bounds.x - bounds.width / 2;
  });

  const targetSize = disableMagnification ? finalSize : finalMagnification;

  const sizeTransform = useTransform(
    distanceCalc,
    [-finalDistance, 0, finalDistance],
    [finalSize, targetSize, finalSize]
  );

  const scaleSize = useSpring(sizeTransform, {
    mass: 0.1,
    stiffness: 150,
    damping: 12,
  });

  return (
    <motion.div
      ref={ref}
      style={{
        width: scaleSize,
        height: scaleSize,
        minWidth: finalSize,
        minHeight: finalSize,
      }}
      className={cn("dock-icon", className)}
    >
      {children}
    </motion.div>
  );
}

/**
 * DockSeparator 组件
 * Dock 中的分隔符
 */
export function DockSeparator({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("dock-separator", className)} {...props} />;
}

Dock.displayName = "Dock";
DockIcon.displayName = "DockIcon";
DockSeparator.displayName = "DockSeparator";

export default Dock;
