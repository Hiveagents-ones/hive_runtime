import type { CSSProperties, FC } from "react";
import type { AffixLogoProps } from "@/type/affixLogo";
import styles from "./AffixLogo.module.css";
import logoImg from "@/assets/logo.svg";

const AffixLogo: FC<AffixLogoProps> = ({
  children,
  position = "bottom-right",
  offsetX = 10,
  offsetY = 10,
  logoSize = 20,
  positionType = "fixed",
  className = "",
  style = {},
}) => {
  // 根据位置参数计算样式
  const getPositionStyle = (): CSSProperties => {
    const positionStyles: Record<string, CSSProperties> = {
      "bottom-right": {
        bottom: `${offsetY}px`,
        right: `${offsetX}px`,
      },
      "bottom-left": {
        bottom: `${offsetY}px`,
        left: `${offsetX}px`,
      },
      "top-right": {
        top: `${offsetY}px`,
        right: `${offsetX}px`,
      },
      "top-left": {
        top: `${offsetY}px`,
        left: `${offsetX}px`,
      },
    };

    return {
      ...positionStyles[position],
      position: positionType,
    };
  };

  return (
    <div className={`${styles.wrapper} ${className}`} style={style}>
      {/* 渲染子内容 */}
      {children}

      {/* Logo */}
      <div className={styles.affixLogoContainer} style={getPositionStyle()}>
        <img
          src={logoImg}
          alt="logo"
          className={styles.logo}
          style={{ width: `${logoSize}px`, height: `${logoSize}px` }}
        />
      </div>
    </div>
  );
};

export default AffixLogo;
