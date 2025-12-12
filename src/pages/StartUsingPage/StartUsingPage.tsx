import { Button } from "antd";
import { useState, useCallback, useEffect } from "react";
import logoDay from "../../assets/logo-day.png";
import logoNight from "../../assets/logo-night.png";
import { useNavigate, useLocation } from "react-router-dom";
import type { Message, Requirement } from "../../components";
import { AnimatedThemeToggler } from "../../components";
import "./StartUsingPage.css"; // 样式文件

/**
 * StartUsingPage - 首页
 */
export interface StartUsingPageProps {}
export function StartUsingPage({}: StartUsingPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [isDark, setIsDark] = useState(false);
  const defaultLogo = isDark ? logoNight : logoDay;
  const theme = isDark ? "dark" : "light";
  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };
  useEffect(() => {
    const updateTheme = () => {
      setIsDark(document.documentElement.classList.contains("theme-dark"));
    };

    updateTheme();

    const observer = new MutationObserver(updateTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => observer.disconnect();
  }, []);
  const handleLogin = useCallback(() => {
    navigate("/login", {
      state: { messages, requirements },
    });
  }, [navigate, messages, requirements]);

  return (
    <div className="page-container">
      {/* // <div className={`header header--${theme} ${hidden ? 'header--hidden' : ''} ${className}`} > */}

      {/* 左侧区域 */}
      <div className="left-section">
        <div className="logo">ONCS</div>
        <div className="debug-text">
          <p style={{ fontWeight: "bold" }}>帮我调试</p>
          <p>为什么链表在反转后显示为空</p>
        </div>
      </div>
      <div style={{position:'fixed',top:'30px',right:'30px'}}><AnimatedThemeToggler /></div>
      {/* 右侧区域 */}
      <div className="right-section">
        <div className="content-wrapper">
          <h2
            style={{
              fontWeight: "bold",
              fontSize: "30px",
              color: "var(--color-text-heading)",
            }}
          >
            开始使用
          </h2>
          <Button
            type="primary"
            className="start-btn"
            onClick={() => handleLogin()}
          >
            登录
          </Button>
        </div>

        <div className="footer">
          <div className="start-image-page">
            <img src={defaultLogo} alt="Logo" className="start-image" />
          </div>
          <span>使用条款</span> |<span>隐私政策</span>
        </div>
      </div>
    </div>
  );
}

export default StartUsingPage;
