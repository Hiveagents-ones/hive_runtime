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
  const [pokePosition, setPokePosition] = useState<{ x: number; y: number }>({
    x: 20,
    y: 100,
  });
  const [pokeVisible, setPokeVisible] = useState(true);
  const { setProject, project: globalProject } = useAppContext();
  const [isLoading, setIsLoading] = useState(false);
  const [pokeChatVisible, setPokeChatVisible] = useState(false);
  const [pokeChatKey, setPokeChatKey] = useState(0);

  const handleProgressComplete = useCallback(() => {
    setIsLoading(false);
  }, []);

  const handleTogglePokeChat = useCallback(
    (position: { x: number; y: number }) => {
      const newVisible = !pokeChatVisible;

      if (newVisible) {
        // 设置对话框位置为点击位置
        setPokePosition(position);
        setPokeChatVisible(true);
        // 隐藏精灵球
        setPokeVisible(false);
      } else {
        // 关闭对话框时，精灵球在对话框位置附近出现
        // 我们将在 onCloseChat 回调中处理
        setPokeChatVisible(false);
      }

      if (!newVisible) {
        setPokeChatKey((prev) => prev + 1);
      }
    },
    [pokeChatVisible]
  );

  const handlePokeChatClose = useCallback(
    (clickPosition?: { x: number; y: number }) => {
      console.log("PokeChat关闭，点击位置:", clickPosition);

      if (clickPosition) {
        // 确保精灵球位置在屏幕内
        const ballWidth = 80; // 精灵球宽度
        const ballHeight = 80; // 精灵球高度
        const screenWidth = window.innerWidth;
        const screenHeight = window.innerHeight;

        // 计算精灵球应该在点击位置的左上角（而不是中心）
        // 这样看起来更像是从点击位置出现的
        let targetX = clickPosition.x - ballWidth / 2;
        let targetY = clickPosition.y - ballHeight / 2;

        // 边界检查
        const safeX = Math.max(0, Math.min(screenWidth - ballWidth, targetX));
        const safeY = Math.max(0, Math.min(screenHeight - ballHeight, targetY));

        console.log("设置精灵球位置:", safeX, safeY);
        setPokePosition({ x: safeX, y: safeY });
      }

      setPokeChatVisible(false);
      // 立即显示精灵球（在点击位置）
      setTimeout(() => {
        setPokeVisible(true);
      }, 10);
    },
    []
  );

  const handlePokeChatCompleteClose = useCallback(() => {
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
      if (projects.length > 0) {
        const firstProject = projects[0];
        setProject(firstProject);
        console.log("已将第一个项目保存到全局状态:", firstProject.name);
      }
    } catch (error) {
      console.error("获取项目列表失败:", error);
    } finally {
      handleProgressComplete();
    }
  };

  useEffect(() => {
    getAllProject();
  }, []);

  // 更新精灵球初始位置
  useEffect(() => {
    if (mainContentRef.current) {
      const rect = mainContentRef.current.getBoundingClientRect();
      setPokePosition({
        x: 20,
        y: window.innerHeight - 100 - 20,
      });
    }
  }, []);

  // 确保精灵球位置在屏幕内
  useEffect(() => {
    if (pokeVisible && pokePosition) {
      const ballWidth = 80; // 精灵球宽度
      const ballHeight = 80; // 精灵球高度
      const screenWidth = window.innerWidth;
      const screenHeight = window.innerHeight;

      const safeX = Math.max(
        0,
        Math.min(screenWidth - ballWidth, pokePosition.x)
      );
      const safeY = Math.max(
        0,
        Math.min(screenHeight - ballHeight, pokePosition.y)
      );

      if (safeX !== pokePosition.x || safeY !== pokePosition.y) {
        setPokePosition({ x: safeX, y: safeY });
      }
    }
  }, [pokePosition, pokeVisible]);

  return (
    <main ref={mainContentRef} className={`monitoring-page ${className || ""}`}>
      {/* {!isLoading && (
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
            <DockIconButton aria-label="Settings">
              <HomeOutlined
                style={{ color: "#4f4d4d", fontSize: "20px" }}
                onClick={() => handHome()}
              />
            </DockIconButton>
          </DockIcon>

          <DockIcon>
            <DockIconButton aria-label="Settings">
              <SettingOutlined />
            </DockIconButton>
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
      )} */}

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
      <Poke
        onClick={handleTogglePokeChat}
        visible={pokeVisible}
        initialPosition={pokePosition}
      />

      {/* 全局 PokeChat 对话框 */}
      <PokeChat
        key={pokeChatKey}
        visible={true}
        showChat={pokeChatVisible}
        showRecord={false}
        onClose={handlePokeChatCompleteClose}
        onCloseChat={handlePokeChatClose}
        onMessageSend={handleMessageSend}
        onConfirmClick={handleConfirmClick}
        pokePosition={pokePosition}
        draggable={true}
      />
    </main>
  );
}

export default MonitoringPage;
