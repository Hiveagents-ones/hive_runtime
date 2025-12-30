// hooks/useDarkMode.ts
import { useEffect, useState } from "react";

/**
 * 检查用户主题偏好
 */
function getUserThemePreference(): "light" | "dark" | "system" {
  if (typeof window === "undefined") return "system";

  // 1. 检查localStorage
  const storedTheme = localStorage.getItem("theme") as "light" | "dark" | null;
  if (storedTheme) return storedTheme;

  // 2. 检查html类名
  const html = document.documentElement;
  if (html.classList.contains("theme-dark")) return "dark";
  if (html.classList.contains("theme-light")) return "light";

  return "system";
}

/**
 * 计算当前是否为深色模式
 */
function calculateIsDarkMode(): boolean {
  if (typeof window === "undefined") return false;

  const userPreference = getUserThemePreference();

  if (userPreference === "dark") return true;
  if (userPreference === "light") return false;

  // 跟随系统
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/**
 * 监听深色模式变化（系统和用户切换）
 * @returns {boolean} 是否为深色模式
 */
export function useDarkMode(): boolean {
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    return calculateIsDarkMode();
  });

  useEffect(() => {
    // 更新主题函数
    const updateTheme = () => {
      const newIsDark = calculateIsDarkMode();
      setIsDarkMode(newIsDark);
    };

    // 初始更新
    updateTheme();

    // 监听系统主题变化
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleSystemChange = (e: MediaQueryListEvent) => {
      const userPreference = getUserThemePreference();
      if (userPreference === "system") {
        setIsDarkMode(e.matches);
      }
    };

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener("change", handleSystemChange);
    } else {
      mediaQuery.addListener(handleSystemChange);
    }

    // 监听storage变化（用户手动切换或跨标签页）
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "theme") {
        updateTheme();
      }
    };
    window.addEventListener("storage", handleStorageChange);

    // 监听DOM类名变化
    const observer = new MutationObserver(updateTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => {
      if (mediaQuery.removeEventListener) {
        mediaQuery.removeEventListener("change", handleSystemChange);
      } else {
        mediaQuery.removeListener(handleSystemChange);
      }
      window.removeEventListener("storage", handleStorageChange);
      observer.disconnect();
    };
  }, []);

  return isDarkMode;
}
