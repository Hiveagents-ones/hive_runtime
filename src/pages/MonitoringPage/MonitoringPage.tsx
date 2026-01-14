import { useState, useCallback, useRef, useEffect } from "react";
import { message } from "antd";
import { ProjectMonitoring, ProgressBar } from "../../components";
import Poke from "../../components/PokeBall/Poke";
import PokeChat from "../../components/PokeChat/PokeChat";
import "./MonitoringPage.css";
import { useLocation, useParams, useNavigate } from "react-router-dom";
import type { Message, Requirement } from "../../components";
import { useAppContext } from "../../contexts/AppContext";
import { projectApi } from "@/api";
import { getLatestExecutionRound, getExecutionRound } from "@/api/execution";
import { useExecutionStream } from "@/hooks/useExecutionStream";
import type {
  ExecutionStatus,
  AgentEvent,
  ArtifactEvent,
} from "@/api/execution";

export interface MonitoringPageProps {
  className?: string;
}

/**
 * MonitoringPage - 工作监控页（进度条加载层 + 项目监控）
 *
 * 支持三种数据来源（按优先级）：
 * 1. state.executionRoundId：来自新执行跳转，直接使用 SSE 订阅
 * 2. URL 参数 projectId：从历史页面跳转，自动获取该项目最新执行记录
 * 3. state.projectId：兼容旧模式
 *
 * 刷新页面时：
 * - 如果 URL 有 projectId，会自动恢复数据
 * - 如果只有 state，数据会丢失（需要返回重新进入）
 */
export function MonitoringPage({ className }: MonitoringPageProps) {
  const mainContentRef = useRef<HTMLElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { projectId: urlProjectId } = useParams<{ projectId?: string }>();
  const { executionRoundId: stateExecutionRoundId, projectId: stateProjectId } =
    (location.state || {}) as {
      messages?: Message[];
      requirements?: Requirement[];
      executionRoundId?: string;
      projectId?: number;
    };

  // Resolve projectId from URL or state
  const projectId = urlProjectId ? parseInt(urlProjectId, 10) : stateProjectId;

  // Track resolved executionRoundId (may be resolved from projectId)
  const [resolvedExecutionRoundId, setResolvedExecutionRoundId] = useState<
    string | undefined
  >(stateExecutionRoundId);

  // Fetch latest execution round when we have projectId but no executionRoundId
  useEffect(() => {
    async function fetchLatestExecution() {
      if (stateExecutionRoundId) {
        // Check if the execution from state is already completed
        try {
          const round = await getExecutionRound(stateExecutionRoundId);
          console.log("Execution from state:", stateExecutionRoundId, "status:", round.status);
          if (round.status === 'completed') {
            console.log("Execution already completed (auto-jump disabled)");
            // 暂时禁用自动跳转
            // navigate("/delivery", { state: { executionRoundId: stateExecutionRoundId, projectId } });
            // return;
          }
        } catch (error) {
          console.error("Failed to check execution status:", error);
        }
        setResolvedExecutionRoundId(stateExecutionRoundId);
        return;
      }

      if (projectId) {
        try {
          console.log("Fetching latest execution for project:", projectId);
          const latestRound = await getLatestExecutionRound(projectId);
          if (latestRound) {
            console.log("Found latest execution:", latestRound.id, "status:", latestRound.status);
            // 如果已执行完成，直接跳转到交付页面（暂时禁用）
            if (latestRound.status === 'completed') {
              console.log("Execution already completed (auto-jump disabled)");
              // navigate("/delivery", { state: { executionRoundId: latestRound.id, projectId } });
              // return;
            }
            setResolvedExecutionRoundId(latestRound.id);
          } else {
            console.log("No execution found for project:", projectId);
            setResolvedExecutionRoundId(undefined);
          }
        } catch (error) {
          console.error("Failed to fetch latest execution:", error);
          setResolvedExecutionRoundId(undefined);
        }
      }
    }

    fetchLatestExecution();
  }, [projectId, stateExecutionRoundId, navigate]);

  // Use resolved executionRoundId
  const executionRoundId = resolvedExecutionRoundId;
  const [pokePosition, setPokePosition] = useState<{ x: number; y: number }>({
    x: 20,
    y: 100,
  });
  const [pokeVisible, setPokeVisible] = useState(true);
  const { setProject } = useAppContext();
  const [isLoading, setIsLoading] = useState(!!executionRoundId); // 有 executionRoundId 时默认加载中
  const [pokeChatVisible, setPokeChatVisible] = useState(false);
  const [pokeChatKey, setPokeChatKey] = useState(0);

  // SSE 实时数据（当有 executionRoundId 时使用）
  const [_sseExecutionData, setSseExecutionData] =
    useState<ExecutionStatus | null>(null);
  const [_sseAgentEvents, setSseAgentEvents] = useState<AgentEvent[]>([]);
  const [_sseArtifacts, setSseArtifacts] = useState<ArtifactEvent[]>([]);

  // 使用 useExecutionStream hook 订阅 SSE
  const {
    status: sseStatus,
    progress: sseProgress,
    executionData,
    isConnected,
    agentEvents,
    artifacts,
  } = useExecutionStream(executionRoundId ?? null, {
    onCompleted: (data) => {
      console.log("执行完成:", data);
      setSseExecutionData(data);
      setTimeout(() => {
        setIsLoading(false);
      }, 3000);
      message.success("项目执行完成");
      // 跳转到交付页面（暂时禁用自动跳转）
      // setTimeout(() => {
      //   navigate("/delivery", { state: { executionRoundId: data.id || executionRoundId, projectId } });
      // }, 1500);
    },
    onFailed: (data) => {
      console.error("执行失败:", data);
      setSseExecutionData(data);
      setTimeout(() => {
        setIsLoading(false);
      }, 3000);
      message.error(data.errorMessage || "项目执行失败");
    },
    onProgress: (data) => {
      console.log("执行进度:", data);
    },
    onAgentStart: (data) => {
      console.log("Agent 开始:", data.agentName);
      setSseAgentEvents((prev) => [...prev, data]);
    },
    onAgentComplete: (data) => {
      console.log("Agent 完成:", data.agentName);
      setSseAgentEvents((prev) => [...prev, data]);
    },
    onArtifactCreated: (data) => {
      console.log("工件创建:", data.fileName);
      setSseArtifacts((prev) => [...prev, data]);
    },
  });

  // 同步 SSE 数据到状态
  useEffect(() => {
    if (executionData) {
      setSseExecutionData(executionData);
    }
  }, [executionData]);

  useEffect(() => {
    if (agentEvents.length > 0) {
      setSseAgentEvents(agentEvents);
    }
  }, [agentEvents]);

  useEffect(() => {
    if (artifacts.length > 0) {
      setSseArtifacts(artifacts);
    }
  }, [artifacts]);

  // SSE 连接成功后关闭 loading，显示工作监控页面
  useEffect(() => {
    if (isConnected) {
      // SSE 连接成功后，关闭 loading 显示 ProjectMonitoring
      setTimeout(() => {
        setIsLoading(false);
      }, 2000);
    }
  }, [isConnected]);

  const handleProgressComplete = useCallback(() => {
    setTimeout(() => {
      setIsLoading(false);
    }, 2000);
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

  const loadProject = async () => {
    try {
      // 只在没有 executionRoundId 时设置 loading（避免覆盖 SSE 的 loading 状态）
      if (!executionRoundId) {
        setIsLoading(true);
      }

      // 如果有 projectId（从 URL 参数或 state），获取该特定项目
      if (projectId) {
        console.log("获取项目详情:", projectId);
        const projectDetail = await projectApi.getProject(projectId);
        setProject(projectDetail);
        console.log("已将项目保存到全局状态:", projectDetail.name);
      } else {
        // 没有 projectId 时，fallback 到获取项目列表
        const projects = await projectApi.getProjects();
        console.log("项目列表:", projects);
        if (projects.length > 0) {
          const firstProject = projects[0];
          setProject(firstProject);
          console.log("已将第一个项目保存到全局状态:", firstProject.name);
        }
      }
    } catch (error) {
      console.error("获取项目失败:", error);
    } finally {
      // 只在没有 executionRoundId 时关闭 loading
      // 有 executionRoundId 时由 SSE 状态控制
      if (!executionRoundId) {
        handleProgressComplete();
      }
    }
  };

  useEffect(() => {
    loadProject();
  }, [projectId, executionRoundId]);

  // 更新精灵球初始位置
  useEffect(() => {
    if (mainContentRef.current) {
      // const rect = mainContentRef.current.getBoundingClientRect();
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
        <ProgressBar
          projectDisplay={handleProgressComplete}
          progress={sseProgress?.progressPercent ?? 0}
          phase={sseProgress?.phase}
          currentAgent={sseProgress?.currentAgent}
          currentTask={sseProgress?.currentTask}
        />
      )}
      {/* Project Monitoring Content */}
      {!isLoading && (
        <div className="monitoring-page__content">
          <ProjectMonitoring
            executionRoundId={executionRoundId}
            sseProgress={sseProgress}
            sseStatus={sseStatus}
            isConnected={isConnected}
            sseAgentEvents={agentEvents}
            sseArtifacts={artifacts}
            sseExecutionData={executionData}
          />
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
