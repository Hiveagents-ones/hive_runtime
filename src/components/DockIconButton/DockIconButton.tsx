"use client"

import type { ReactNode, ButtonHTMLAttributes } from "react"
import { cn } from "@/lib/utils"
import "./DockIconButton.css"

export interface DockIconButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Button icon content */
  children: ReactNode
  /** Custom class name */
  className?: string
  /** Accessible label for the button */
  "aria-label"?: string
}

/**
 * DockIconButton - A styled button for Dock icons
 * Matches the visual style of AnimatedThemeToggler
 */
export function DockIconButton({
  children,
  className,
  "aria-label": ariaLabel,
  ...props
}: DockIconButtonProps) {
  return (
    <button
      className={cn("dock-icon-btn", className)}
      aria-label={ariaLabel}
      {...props}
    >
      <div className="dock-icon-btn__content">{children}</div>
    </button>
  )
}

export default DockIconButton
