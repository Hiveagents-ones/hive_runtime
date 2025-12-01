"use client"

import React, { useCallback, useEffect, useState } from "react"
import { motion, useMotionTemplate, useMotionValue } from "motion/react"

import { cn } from "@/lib/utils"
import './MagicCard.css'

export interface MagicCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** 子元素 */
  children?: React.ReactNode
  /** 自定义类名 */
  className?: string
  /** 渐变光晕的大小（像素） */
  gradientSize?: number
  /** 渐变光晕的颜色 */
  gradientColor?: string
  /** 渐变光晕的透明度 (0-1) */
  gradientOpacity?: number
  /** 边框渐变起始颜色 */
  gradientFrom?: string
  /** 边框渐变结束颜色 */
  gradientTo?: string
}

/**
 * MagicCard 组件
 * 一个具有鼠标跟随聚光灯效果和悬停时边框高亮的卡片组件
 */
export function MagicCard({
  children,
  className,
  gradientSize = 200,
  gradientColor = "#37D4CF",
  gradientOpacity = 0.8,
  gradientFrom = "#14C9C9",
  gradientTo = "#5EDFD6",
  ...rest
}: MagicCardProps) {
  const [isHovering, setIsHovering] = useState(false)
  const mouseX = useMotionValue(-gradientSize)
  const mouseY = useMotionValue(-gradientSize)

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect()
      mouseX.set(e.clientX - rect.left)
      mouseY.set(e.clientY - rect.top)
    },
    [mouseX, mouseY]
  )

  const handlePointerEnter = useCallback(() => {
    setIsHovering(true)
  }, [])

  const handlePointerLeave = useCallback(() => {
    setIsHovering(false)
    mouseX.set(-gradientSize)
    mouseY.set(-gradientSize)
  }, [gradientSize, mouseX, mouseY])

  useEffect(() => {
    const handleGlobalPointerOut = (e: PointerEvent) => {
      if (!e.relatedTarget) {
        setIsHovering(false)
        mouseX.set(-gradientSize)
        mouseY.set(-gradientSize)
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState !== "visible") {
        setIsHovering(false)
        mouseX.set(-gradientSize)
        mouseY.set(-gradientSize)
      }
    }

    window.addEventListener("pointerout", handleGlobalPointerOut)
    window.addEventListener("blur", handlePointerLeave)
    document.addEventListener("visibilitychange", handleVisibility)

    return () => {
      window.removeEventListener("pointerout", handleGlobalPointerOut)
      window.removeEventListener("blur", handlePointerLeave)
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [handlePointerLeave, gradientSize, mouseX, mouseY])

  const borderBackground = useMotionTemplate`
    radial-gradient(${gradientSize}px circle at ${mouseX}px ${mouseY}px,
    ${gradientFrom},
    ${gradientTo},
    transparent 100%
    )
  `

  const spotlightBackground = useMotionTemplate`
    radial-gradient(${gradientSize}px circle at ${mouseX}px ${mouseY}px, ${gradientColor}, transparent 100%)
  `

  return (
    <div
      className={cn("magic-card", className)}
      onPointerMove={handlePointerMove}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      {...rest}
    >
      {/* 边框渐变层 */}
      <motion.div
        className="magic-card__border"
        style={{
          background: borderBackground,
          opacity: isHovering ? 1 : 0,
        }}
      />
      {/* 背景层 */}
      <div className="magic-card__bg" />
      {/* 聚光灯效果层 */}
      <motion.div
        className="magic-card__spotlight"
        style={{
          background: spotlightBackground,
          opacity: isHovering ? gradientOpacity : 0,
        }}
      />
      {/* 内容层 */}
      <div className="magic-card__content">{children}</div>
    </div>
  )
}

export default MagicCard
