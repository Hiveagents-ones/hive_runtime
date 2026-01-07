import type { CSSProperties, ReactNode } from "react";

export interface AffixLogoProps {
  children?: ReactNode;
  // 位置配置
  position?: "bottom-right" | "bottom-left" | "top-right" | "top-left";
  offsetX?: number; // 水平偏移量（px）
  offsetY?: number; // 垂直偏移量（px）
  // Logo大小配置
  logoSize?: number; // Logo大小（px）
  // 定位类型
  positionType?: "fixed" | "absolute" | "relative";
  // 自定义样式
  className?: string;
  style?: CSSProperties;
}
