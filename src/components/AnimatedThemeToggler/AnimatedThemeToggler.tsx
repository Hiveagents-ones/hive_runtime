"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Moon, Sun } from "lucide-react"
import { flushSync } from "react-dom"

import { cn } from "@/lib/utils"
import "./AnimatedThemeToggler.css"

interface AnimatedThemeTogglerProps
  extends React.ComponentPropsWithoutRef<"button"> {
  /** Animation duration in milliseconds */
  duration?: number
  /** Callback when theme changes */
  onThemeChange?: (isDark: boolean) => void
  /** Initial theme state */
  defaultDark?: boolean
}

export function AnimatedThemeToggler({
  className,
  duration = 400,
  onThemeChange,
  defaultDark = false,
  ...props
}: AnimatedThemeTogglerProps) {
  const [isDark, setIsDark] = useState(defaultDark)
  const buttonRef = useRef<HTMLButtonElement>(null)

  // Sync with document class on mount
  useEffect(() => {
    const updateTheme = () => {
      const dark = document.documentElement.classList.contains("theme-dark")
      setIsDark(dark)
    }

    updateTheme()

    const observer = new MutationObserver(updateTheme)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    })

    return () => observer.disconnect()
  }, [])

  const toggleTheme = useCallback(async () => {
    if (!buttonRef.current) return

    const newTheme = !isDark

    // Check if View Transitions API is supported
    if (document.startViewTransition) {
      await document.startViewTransition(() => {
        flushSync(() => {
          setIsDark(newTheme)
          document.documentElement.classList.toggle("theme-dark", newTheme)
          localStorage.setItem("theme", newTheme ? "dark" : "light")
          onThemeChange?.(newTheme)
        })
      }).ready

      const { top, left, width, height } = buttonRef.current.getBoundingClientRect()
      const x = left + width / 2
      const y = top + height / 2
      const maxRadius = Math.hypot(
        Math.max(left, window.innerWidth - left),
        Math.max(top, window.innerHeight - top)
      )

      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${maxRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration,
          easing: "ease-in-out",
          pseudoElement: "::view-transition-new(root)",
        }
      )
    } else {
      // Fallback for browsers without View Transitions API
      setIsDark(newTheme)
      document.documentElement.classList.toggle("theme-dark", newTheme)
      localStorage.setItem("theme", newTheme ? "dark" : "light")
      onThemeChange?.(newTheme)
    }
  }, [isDark, duration, onThemeChange])

  return (
    <button
      ref={buttonRef}
      className={cn("theme-toggler", className)}
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      {...props}
    >
      <span className="theme-toggler__sr-only">Toggle theme</span>
      <div className="theme-toggler__icons">
        <Sun
          className={cn(
            "theme-toggler__icon theme-toggler__icon--sun",
            isDark && "theme-toggler__icon--hidden"
          )}
        />
        <Moon
          className={cn(
            "theme-toggler__icon theme-toggler__icon--moon",
            !isDark && "theme-toggler__icon--hidden"
          )}
        />
      </div>
    </button>
  )
}

export default AnimatedThemeToggler
