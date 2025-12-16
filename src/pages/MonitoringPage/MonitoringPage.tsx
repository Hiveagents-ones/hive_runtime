import { useState, useCallback, useRef } from "react";
import { ChevronRight, ChevronLeft } from "lucide-react";
import {
  Avatar,
  AnimatedThemeToggler,
  ProjectMonitoring,
  ProgressBar,
  Dock,
  DockIcon,
} from "../../components";
import Poke from "../../components/PokeBall/Poke";
import PokeChat from "../../components/PokeChat/PokeChat";
import { ClockCircleOutlined, SettingOutlined } from "@ant-design/icons";
import "./MonitoringPage.css";
import { useNavigate, useLocation } from "react-router-dom";
import type { Message, Requirement } from "../../components";
export interface MonitoringPageProps {
  className?: string;
}

/**
 * MonitoringPage - 工作监控页（进度条加载层 + 项目监控）
 */
export function MonitoringPage({ className }: MonitoringPageProps) {
  const mainContentRef = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };

  // Loading state: true = showing progress bar, false = showing monitoring
  const [isLoading, setIsLoading] = useState(true);

  // Poke Chat 状态
  const [pokeChatVisible, setPokeChatVisible] = useState(false);
  const [pokeChatKey, setPokeChatKey] = useState(0);

  // Handle progress complete - show monitoring
  const handleProgressComplete = useCallback(() => {
    setIsLoading(false);
  }, []);

  // Poke Chat 处理函数
  const handleTogglePokeChat = useCallback(() => {
    if (!pokeChatVisible) {
      setPokeChatKey((prev) => prev + 1);
    }
    setPokeChatVisible(!pokeChatVisible);
  }, [pokeChatVisible]);

  const handlePokeChatClose = useCallback(() => {
    setPokeChatVisible(false);
  }, []);

  const handleMessageSend = useCallback((content: string) => {
    console.log("发送消息:", content);
  }, []);

  const handleConfirmClick = useCallback(() => {
    console.log("确认需求按钮被点击");
  }, []);

  const handleOverview = useCallback(() => {
    navigate("/overviewHistory", {
      state: { messages, requirements },
    });
  }, [navigate, messages, requirements]);
  return (
    <main ref={mainContentRef} className={`monitoring-page ${className || ""}`}>
      {!isLoading && (
        <Dock
          className="app-dock"
          draggable
          dragConstraints={mainContentRef}
          collapsible
          defaultCollapsed
          collapsedIcon={<Avatar fallback="M" />}
          expandIcon={<ChevronRight size={18} />}
          collapseIcon={<ChevronLeft size={18} />}
          initialPosition={{ x: 20, y: 20 }}
          iconSize={40}
          iconMagnification={52}
          iconDistance={100}
        >
          <DockIcon>
            <Avatar fallback="M" className="dock-avatar" />
          </DockIcon>
          <DockIcon>
            <SettingOutlined style={{ color: "#4f4d4d" }} />
          </DockIcon>
          <DockIcon>
            <ClockCircleOutlined
              style={{ color: "#4f4d4d" }}
              onClick={() => handleOverview()}
            />
          </DockIcon>
          <DockIcon>
            <AnimatedThemeToggler />
          </DockIcon>
        </Dock>
      )}

      {/* Loading Progress Bar Overlay */}
      {isLoading && (
        <div className="monitoring-page__loading-overlay">
          <ProgressBar projectDisplay={handleProgressComplete} />
        </div>
      )}

      {/* Project Monitoring Content */}
      {!isLoading && (
        <div className="monitoring-page__content">
          <ProjectMonitoring />
        </div>
      )}

      {/* 全局 Poke 精灵球 */}
      <Poke onClick={handleTogglePokeChat} />

      {/* 全局 PokeChat 对话框 */}
      {pokeChatVisible && (
        <PokeChat
          key={pokeChatKey}
          visible={true}
          showChat={true}
          showRecord={false}
          onClose={handlePokeChatClose}
          onMessageSend={handleMessageSend}
          onConfirmClick={handleConfirmClick}
        />
      )}
    </main>
  );
}

export default MonitoringPage;
