"use client"

import React, { useState, useEffect, useRef, useCallback } from "react"
import { cn } from "@/lib/utils"
import "./InteractiveGridPattern.css"

interface InteractiveGridPatternProps extends React.SVGProps<SVGSVGElement> {
  width?: number
  height?: number
  squares?: [number, number]
  className?: string
  squaresClassName?: string
}

export function InteractiveGridPattern({
  width = 40,
  height = 40,
  squares = [24, 24],
  className,
  squaresClassName,
  ...props
}: InteractiveGridPatternProps) {
  const [horizontal, vertical] = squares
  const [hoveredSquare, setHoveredSquare] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!svgRef.current) return

    const rect = svgRef.current.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top

    // 检查鼠标是否在 SVG 范围内
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) {
      setHoveredSquare(null)
      return
    }

    const col = Math.floor(x / width)
    const row = Math.floor(y / height)

    if (col >= 0 && col < horizontal && row >= 0 && row < vertical) {
      const index = row * horizontal + col
      setHoveredSquare(index)
    } else {
      setHoveredSquare(null)
    }
  }, [width, height, horizontal, vertical])

  const handleMouseLeave = useCallback(() => {
    setHoveredSquare(null)
  }, [])

  useEffect(() => {
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseleave', handleMouseLeave)

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseleave', handleMouseLeave)
    }
  }, [handleMouseMove, handleMouseLeave])

  return (
    <svg
      ref={svgRef}
      width={width * horizontal}
      height={height * vertical}
      className={cn(
        "interactive-grid-pattern",
        className
      )}
      {...props}
    >
      {Array.from({ length: horizontal * vertical }).map((_, index) => {
        const x = (index % horizontal) * width
        const y = Math.floor(index / horizontal) * height
        return (
          <rect
            key={index}
            x={x}
            y={y}
            width={width}
            height={height}
            className={cn(
              "interactive-grid-square",
              hoveredSquare === index && "interactive-grid-square--hovered",
              squaresClassName
            )}
          />
        )
      })}
    </svg>
  )
}
