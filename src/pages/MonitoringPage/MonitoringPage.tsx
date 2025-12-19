import { useState, useCallback, useRef, useEffect } from "react";
import { ChevronRight, ChevronLeft } from "lucide-react";
import {
  Avatar,
  AnimatedThemeToggler,
  ProjectMonitoring,
  ProgressBar,
  Dock,
  DockIcon,
  DockIconButton,
} from "../../components";
import Poke from "../../components/PokeBall/Poke";
import PokeChat from "../../components/PokeChat/PokeChat";
import {
  ClockCircleOutlined,
  SettingOutlined,
  HomeOutlined,
} from "@ant-design/icons";
import "./MonitoringPage.css";
import { useNavigate, useLocation } from "react-router-dom";
import type { Message, Requirement } from "../../components";
import { useAppContext } from "../../contexts/AppContext";
import { projectApi } from "@/api";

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
  const [pokePosition, setPokePosition] = useState<{
    x: number;
    y: number;
  }>({ x: 0, y: 0 });
  // 控制精灵球显示状态
  const [pokeVisible, setPokeVisible] = useState(true);

  const { setProject, project: globalProject } = useAppContext();

  // Loading state: true = showing progress bar, false = showing monitoring
  const [isLoading, setIsLoading] = useState(false);

  // Poke Chat 状态
  const [pokeChatVisible, setPokeChatVisible] = useState(false);
  const [pokeChatKey, setPokeChatKey] = useState(0);

  // Handle progress complete - show monitoring
  const handleProgressComplete = useCallback(() => {
    setIsLoading(false);
  }, []);

  // Poke Chat 处理函数
  const handleTogglePokeChat = useCallback(
    (position: { x: number; y: number }) => {
      const newVisible = !pokeChatVisible;
      setPokeChatVisible(newVisible);

      // 控制精灵球显示/隐藏
      setPokeVisible(!newVisible);

      if (!newVisible) {
        setPokeChatKey((prev) => prev + 1);
      }
      setPokePosition(position);
    },
    [pokeChatVisible]
  );

  // 修改PokeChat组件的onClose处理
  const handlePokeChatCompleteClose = useCallback(() => {
    setPokeChatVisible(false);
    setPokeVisible(true);
  }, []);

  const handlePokeClose = useCallback(() => {
    setPokeChatVisible(false);
    setPokeVisible(true);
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
  const handHome = useCallback(() => {
    navigate("/homePage", {
      state: { messages, requirements },
    });
  }, [navigate, messages, requirements]);

  const getAllProject = async () => {
    try {
      setIsLoading(true);
      const projects = await projectApi.getProjects();
      console.log("项目列表:", projects);
      // 将第一个项目保存到全局状态
      if (projects.length > 0) {
        const firstProject = projects[0];
        setProject(firstProject); // 使用封装的 setProject 函数
        console.log("已将第一个项目保存到全局状态:", firstProject.name);
      }
    } catch (error) {
      console.error("获取项目列表失败:", error);
    } finally {
      //  使用 finally 确保无论成功失败都会执行
      handleProgressComplete();
    }
  };

  useEffect(() => {
    getAllProject();
  }, []);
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
            <HomeOutlined
              style={{ color: "#4f4d4d" }}
              onClick={() => handHome()}
            />
          </DockIcon>
          <DockIcon>
            <SettingOutlined style={{ color: "#4f4d4d",fontSize:"22px" }} />
          </DockIcon>
          <DockIcon>
            <DockIconButton
              aria-label="History"
              onClick={() => handleOverview()}
            >
              <ClockCircleOutlined />
            </DockIconButton>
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
      <Poke onClick={handleTogglePokeChat} visible={pokeVisible} />

      {/* 全局 PokeChat 对话框 */}
      <PokeChat
        key={pokeChatKey}
        visible={true}
        showChat={pokeChatVisible}
        showRecord={false}
        onClose={handlePokeChatCompleteClose}
        onCloseChat={handlePokeClose}
        onMessageSend={handleMessageSend}
        onConfirmClick={handleConfirmClick}
        pokePosition={pokePosition}
        draggable={true} // 启用拖动
      />
      {/* {pokeChatVisible && (
        <PokeChat
          key={pokeChatKey}
          visible={true}
          showChat={true}
          showRecord={false}
          onClose={handlePokeChatClose}
          onMessageSend={handleMessageSend}
          onConfirmClick={handleConfirmClick}
          pokePosition={pokePosition}
        />
      )} */}
    </main>
  );
}

export default MonitoringPage;
