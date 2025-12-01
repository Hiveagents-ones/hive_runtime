"use client"

import React, {
  useRef,
  useState,
  useEffect,
  type PropsWithChildren,
  type HTMLAttributes,
  type ReactNode,
} from "react"
import {
  motion,
  useMotionValue,
  useTransform,
  useSpring,
  type MotionValue,
  type PanInfo,
} from "motion/react"

import { cn } from "@/lib/utils"
import "./Dock.css"

const DEFAULT_MAGNIFICATION = 60
const DEFAULT_DISTANCE = 140
const DEFAULT_SIZE = 40

export interface DockPosition {
  x: number
  y: number
}

export interface DockProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onDrag'> {
  /** 图标的默认大小（像素） */
  iconSize?: number
  /** 鼠标悬停时图标的放大大小（像素） */
  iconMagnification?: number
  /** 放大效果的影响距离（像素） */
  iconDistance?: number
  /** Dock 的方向 */
  direction?: "top" | "middle" | "bottom"
  /** 是否支持折叠功能 */
  collapsible?: boolean
  /** 受控模式：是否折叠 */
  collapsed?: boolean
  /** 非受控模式：默认是否折叠 */
  defaultCollapsed?: boolean
  /** 折叠状态改变时的回调 */
  onCollapsedChange?: (collapsed: boolean) => void
  /** 折叠时显示的图标/头像（必须在 collapsible 为 true 时提供） */
  collapsedIcon?: ReactNode
  /** 展开按钮的图标 */
  expandIcon?: ReactNode
  /** 收起按钮的图标 */
  collapseIcon?: ReactNode
  /** 是否可拖拽 */
  draggable?: boolean
  /** 拖拽约束的容器 (CSS 选择器或 RefObject) */
  dragConstraints?: React.RefObject<HTMLElement | null> | { top?: number; left?: number; right?: number; bottom?: number }
  /** 拖拽结束时的回调 */
  onDragEnd?: (position: DockPosition) => void
  /** 初始位置 */
  initialPosition?: DockPosition
}

export interface DockIconProps extends HTMLAttributes<HTMLDivElement> {
  /** 图标的大小（像素），会覆盖 Dock 的 iconSize */
  size?: number
  /** 放大后的大小（像素），会覆盖 Dock 的 iconMagnification */
  magnification?: number
  /** 放大效果的影响距离（像素），会覆盖 Dock 的 iconDistance */
  distance?: number
  /** 禁用放大效果 */
  disableMagnification?: boolean
  /** 内部使用：鼠标 X 位置 */
  mouseX?: MotionValue<number>
}

// Context 用于在 Dock 和 DockIcon 之间共享状态
interface DockContextValue {
  mouseX: MotionValue<number>
  iconSize: number
  iconMagnification: number
  iconDistance: number
}

const DockContext = React.createContext<DockContextValue | null>(null)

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
)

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
)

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
  ...props
}: PropsWithChildren<DockProps>) {
  const mouseX = useMotionValue(Infinity)
  const [internalCollapsed, setInternalCollapsed] = useState(defaultCollapsed)
  const [isDragging, setIsDragging] = useState(false)
  // 保存当前位置，用于折叠/展开时保持位置
  const [currentPosition, setCurrentPosition] = useState<DockPosition | undefined>(initialPosition)
  const dockRef = useRef<HTMLDivElement>(null)

  // 支持受控和非受控模式
  const isCollapsed = controlledCollapsed ?? internalCollapsed

  // 获取元素相对于 offset parent 的位置
  const getPositionRelativeToParent = (element: HTMLElement): DockPosition => {
    const offsetParent = element.offsetParent as HTMLElement | null
    const rect = element.getBoundingClientRect()

    if (offsetParent) {
      const parentRect = offsetParent.getBoundingClientRect()
      return {
        x: rect.left - parentRect.left,
        y: rect.top - parentRect.top,
      }
    }

    // 如果没有 offset parent，使用视口坐标
    return {
      x: rect.left,
      y: rect.top,
    }
  }

  const handleToggle = () => {
    // 在切换前保存当前位置（相对于 offset parent）
    if (dockRef.current) {
      const position = getPositionRelativeToParent(dockRef.current)
      setCurrentPosition(position)
    }
    const newCollapsed = !isCollapsed
    if (controlledCollapsed === undefined) {
      setInternalCollapsed(newCollapsed)
    }
    onCollapsedChange?.(newCollapsed)
  }

  const handleDragStart = () => {
    setIsDragging(true)
  }

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    _info: PanInfo
  ) => {
    setIsDragging(false)
    // 只调用外部回调，不更新内部位置状态
    // 位置由 motion 的 transform 管理，只在切换折叠状态时才需要保存
    if (onDragEnd && dockRef.current) {
      const newPosition = getPositionRelativeToParent(dockRef.current)
      onDragEnd(newPosition)
    }
  }

  const renderChildren = () => {
    return React.Children.map(children, (child) => {
      if (React.isValidElement(child)) {
        return child
      }
      return child
    })
  }

  // 拖拽相关的 props
  const dragProps = draggable
    ? {
        drag: true as const,
        dragMomentum: false,
        dragElastic: 0.1,
        dragConstraints: dragConstraints,
        onDragStart: handleDragStart,
        onDragEnd: handleDragEnd,
        whileDrag: { scale: 1.02, cursor: "grabbing" },
      }
    : {}

  // 位置样式（使用保存的当前位置）
  const positionStyle = currentPosition
    ? {
        position: "absolute" as const,
        left: currentPosition.x,
        top: currentPosition.y,
      }
    : draggable
    ? { position: "absolute" as const }
    : {}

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
        style={positionStyle}
        {...dragProps}
        {...props}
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
        >
          {expandIcon}
        </button>
      </motion.div>
    )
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
        style={positionStyle}
        {...dragProps}
        {...props}
      >
        {renderChildren()}
        {/* 收起按钮 */}
        {collapsible && (
          <button
            className="dock-toggle-btn"
            onClick={handleToggle}
            aria-label="收起 Dock"
          >
            {collapseIcon}
          </button>
        )}
      </motion.div>
    </DockContext.Provider>
  )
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
  ...props
}: PropsWithChildren<DockIconProps>) {
  const ref = useRef<HTMLDivElement>(null)
  const context = React.useContext(DockContext)

  // 使用外部传入的值或 context 中的值或默认值
  const finalSize = size ?? context?.iconSize ?? DEFAULT_SIZE
  const finalMagnification =
    magnification ?? context?.iconMagnification ?? DEFAULT_MAGNIFICATION
  const finalDistance = distance ?? context?.iconDistance ?? DEFAULT_DISTANCE
  const defaultMouseX = useMotionValue(Infinity)
  const mouseX = externalMouseX ?? context?.mouseX ?? defaultMouseX

  const distanceCalc = useTransform(mouseX, (val: number) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 }
    return val - bounds.x - bounds.width / 2
  })

  const targetSize = disableMagnification ? finalSize : finalMagnification

  const sizeTransform = useTransform(
    distanceCalc,
    [-finalDistance, 0, finalDistance],
    [finalSize, targetSize, finalSize]
  )

  const scaleSize = useSpring(sizeTransform, {
    mass: 0.1,
    stiffness: 150,
    damping: 12,
  })

  return (
    <motion.div
      ref={ref}
      style={{
        width: scaleSize,
        height: scaleSize,
      }}
      className={cn("dock-icon", className)}
      {...props}
    >
      {children}
    </motion.div>
  )
}

/**
 * DockSeparator 组件
 * Dock 中的分隔符
 */
export function DockSeparator({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("dock-separator", className)} {...props} />
}

Dock.displayName = "Dock"
DockIcon.displayName = "DockIcon"
DockSeparator.displayName = "DockSeparator"

export default Dock
