import { useState, useRef, useEffect, useMemo } from "react";
import {
  Loading3QuartersOutlined,
  UserOutlined,
  DoubleRightOutlined,
} from "@ant-design/icons";
import { Avatar as AvataAnt, Progress } from "antd";
import { DndContext } from "@dnd-kit/core";
import type {
  WorkPreviewProps,
  WorkerPopupProps,
  TabItemProps,
  PreviewContainerProps,
} from "@/type/work";
import styles from "./Work.module.css";
import { projectApi, observabilityApi } from "@/api";
import { normalizeAvatarUrl } from "@/lib/utils";
import type { TeamMember } from "@/api";
import Loading from "@/components/Loading/Loading";
import { useProjectObservability } from "@/hooks/useProjectObservability";

// interface PreviewContainerProps {
//   sseProgress?: { phase?: string; currentAgent?: string; currentTask?: string; progressPercent?: number } | null;
//   sseAgentEvents?: { agentName: string; eventType?: string; message?: string; timestamp?: string }[];
//   agentName?: string;
// }

const PreviewContainer: React.FC<PreviewContainerProps> = ({
  sseProgress,
  sseAgentEvents,
  agentName,
}) => {
  // 确保 sseAgentEvents 是数组
  const events = Array.isArray(sseAgentEvents) ? sseAgentEvents : [];
  // 过滤当前 Agent 相关的事件
  const currentAgentEvents = agentName
    ? events.filter((e) => e.agentName === agentName)
    : events;

  // 获取当前进度
  const progressPercent = sseProgress?.progressPercent ?? 0;
  const currentTask = sseProgress?.currentTask || "等待任务分配...";
  const currentPhase = sseProgress?.phase || "初始化";

  return (
    <div className={styles.previewContainer}>
      <div className={styles.previewDetailBody}>
        <div className={styles.previewChat}>
          <div className={styles.chatItemBody}>
            <div className={styles.chatItemTitle}>思考历史:</div>
            <div className={styles.thinkBody}>
              <div className={styles.thinkItem}>
                <div className={styles.thinkIcon}>
                  <Loading3QuartersOutlined />
                </div>
                <div className={styles.thinkText}>
                  <div className={styles.thinkDesc}>
                    {currentAgentEvents.length > 0 ? (
                      currentAgentEvents.map((event, idx) => (
                        <div key={idx} style={{ marginBottom: "8px" }}>
                          <strong>[{event.eventType}]</strong>{" "}
                          {event.message || event.agentName}
                          {event.timestamp && (
                            <span
                              style={{
                                color: "#999",
                                fontSize: "12px",
                                marginLeft: "8px",
                              }}
                            >
                              {new Date(event.timestamp).toLocaleTimeString()}
                            </span>
                          )}
                        </div>
                      ))
                    ) : (
                      <>
                        首先接收输入，包括用户的需求描述、文本指令、页面设计稿或接口文档等。
                        对输入信息进行理解，制定建站任务的拆解规划。
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className={styles.chatItemBody}>
            <div className={styles.chatItemTitle}>任务板:</div>
            <div className={styles.taskList}>
              <div className={styles.taskItem}>
                <div className={styles.taskUserInfo}>
                  <div className={styles.userAvatar}>
                    <AvataAnt
                      style={{ backgroundColor: "#87d068" }}
                      icon={<UserOutlined />}
                    />
                  </div>

                  <div className={styles.userName}>{agentName || "Agent"}</div>
                  <div className={styles.userNo}>{currentPhase}</div>
                </div>
                <div className={styles.taskDetail}>
                  <div className={styles.taskDeyalItem}>{currentTask}</div>
                  <Progress
                    type="circle"
                    percent={progressPercent}
                    size={20}
                    strokeColor="#32a8a8"
                    trailColor="#d0f2f1"
                  />
                </div>
              </div>
            </div>
          </div>
          <div className={styles.chatItemBody}>
            <div className={styles.chatItemTitle}>协作历史:</div>
            <div className={styles.collaborationBody}>
              {currentAgentEvents.length > 0 ? (
                currentAgentEvents.slice(-5).map((event, idx) => (
                  <div className={styles.collaborationItem} key={idx}>
                    <div className={styles.collabAvatar}>
                      <AvataAnt
                        style={{
                          backgroundColor:
                            event.eventType === "agent_error"
                              ? "#ff4d4f"
                              : "#87d068",
                        }}
                        icon={<UserOutlined />}
                        size={45}
                      />
                    </div>
                    <div className={styles.collaborationDetail}>
                      <div className={styles.collabInfo}>
                        <div className={styles.collabJob}>
                          {event.agentName}
                        </div>
                        <div className={styles.collabName}>
                          {event.eventType}
                        </div>
                      </div>
                      <div className={styles.chatMessage}>
                        {event.message || "处理中..."}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className={styles.collaborationItem}>
                  <div className={styles.collabAvatar}>
                    <AvataAnt
                      style={{ backgroundColor: "#87d068" }}
                      icon={<UserOutlined />}
                      size={45}
                    />
                  </div>
                  <div className={styles.collaborationDetail}>
                    <div className={styles.collabInfo}>
                      <div className={styles.collabJob}>System</div>
                      <div className={styles.collabName}>Waiting</div>
                    </div>
                    <div className={styles.chatMessage}>等待任务开始...</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className={styles.currentBody}></div>
      </div>
    </div>
  );
};
const WorkerPopup: React.FC<WorkerPopupProps> = ({
  visible,
  position,
  workerInfo,
  onMouseEnter,
  onMouseLeave,
}) => {
  if (!visible || !workerInfo) return null;

  return (
    <div
      className={styles.workerPopup}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {/* 小三角 */}
      <div className={styles.popupArrow} />

      {/* 弹出框内容 */}
      <div className={styles.popupContent}>
        <div className={styles.workerHeader}>
          <div className={styles.workerAvatar}>
            {workerInfo.avatar ? (
              <AvataAnt src={normalizeAvatarUrl(workerInfo.avatar)} size={48} />
            ) : (
              <AvataAnt
                style={{ backgroundColor: "#87d068" }}
                icon={<UserOutlined />}
                size={48}
              />
            )}
          </div>
          <div className={styles.workerInfo}>
            <div className={styles.workerName}>
              {workerInfo.name}
              <span className={styles.workerPosition}>
                ({workerInfo.position})
              </span>
            </div>
          </div>
        </div>
        <div className={styles.workerDescription}>
          <div className={styles.descriptionText}>{workerInfo.description}</div>
        </div>
        {/* 添加分割线 */}
        <div className={styles.dividerLine} />
      </div>
    </div>
  );
};
// 根据status获取样式配置
const getTabStyleByStatus = (status: string) => {
  switch (status) {
    case "Error":
      return {
        bgColor: "#fdeae7",
        dotColor: "#ff4d4f",
      };
    case "Await":
      return {
        bgColor: "#f4e5ce",
        dotColor: "#c2c541",
      };
    case "Complete":
      return {
        bgColor: "#e0efc0",
        dotColor: "#6fbb75",
      };
    default:
      return {
        bgColor: "#ceebf4",
        dotColor: "#6cc7f5",
      };
  }
};

const onChange = (key: string) => {
  console.log(key);
};

// 将 TeamMember 转换为 TabItemProps
function convertToTabData(members: TeamMember[]): TabItemProps[] {
  return members.map((member) => ({
    id: member.id,
    label: member.agent.name,
    avatar: normalizeAvatarUrl(member.agent.avatar) || undefined,
    status: member.status,
    workerName: member.agent.name,
    workerPosition: member.role || member.agent.duty,
    workerDescription: `${member.agent.duty} - 每分钟成本: $${member.agent.costPerMin}`,
    workerDepartment: member.agent.agentNo,
  }));
}

const WorkPreview: React.FC<WorkPreviewProps> = ({
  onClosePage,
  projectId,
  agentId,
  sseAgentEvents = [],
  sseProgress,
  sseExecutionData: _sseExecutionData,
  executionRoundId: _executionRoundId,
}) => {
  const appRef = useRef<HTMLDivElement>(null);
  const [activeKey, setActiveKey] = useState("1");
  // 添加悬停状态
  const [hoveredTab, setHoveredTab] = useState<string | null>(null);
  // 添加弹出框位置状态
  const [popupPosition, setPopupPosition] = useState({ x: 0, y: 0 });
  const tabRefs = useRef<Record<string, HTMLDivElement | null>>({});
  // API 数据状态
  const [tabData, setTabData] = useState<TabItemProps[]>([]);
  const [loading, setLoading] = useState(true);
  // SSE Agent 状态映射（用于未来扩展）
  const [_agentStatusMap, setAgentStatusMap] = useState<
    Record<string, { status: string; message?: string }>
  >({});

  // 获取项目可观测性数据
  const observabilityData = useProjectObservability(
    projectId ?? 0,
    !!projectId
  );

  // 合并历史事件和SSE实时事件
  const historicalAgentEvents = useMemo(() => {
    if (
      !observabilityData.timelineEvents ||
      !observabilityData.timelineEvents.length
    )
      return [];
    return observabilityApi.timelineToAgentEvents(
      observabilityData.timelineEvents
    );
  }, [observabilityData.timelineEvents]);

  // 合并所有Agent事件（历史 + 实时）
  const allAgentEvents = useMemo(() => {
    const sseEvents = Array.isArray(sseAgentEvents) ? sseAgentEvents : [];
    return [...historicalAgentEvents, ...sseEvents];
  }, [historicalAgentEvents, sseAgentEvents]);

  // 监听 SSE Agent 事件，更新状态
  useEffect(() => {
    if (sseAgentEvents && sseAgentEvents.length > 0) {
      const statusMap: Record<string, { status: string; message?: string }> =
        {};
      sseAgentEvents.forEach((event) => {
        // 根据事件类型映射状态
        let status = "Running";
        if (event.eventType === "agent_started") {
          status = "Running";
        } else if (event.eventType === "agent_completed") {
          status = "Complete";
        } else if (event.eventType === "agent_error") {
          status = "Error";
        }
        statusMap[event.agentName] = {
          status,
          message: event.message,
        };
      });
      setAgentStatusMap(statusMap);

      // 同时更新 tabData 中的状态
      setTabData((prev) =>
        prev.map((tab) => {
          const sseStatus = statusMap[tab.label];
          if (sseStatus) {
            return { ...tab, status: sseStatus.status };
          }
          return tab;
        })
      );
    }
  }, [sseAgentEvents]);

  // 加载团队成员数据
  useEffect(() => {
    async function fetchData() {
      if (!projectId) {
        return;
      }
      try {
        setLoading(true);
        const teamMembers = await projectApi.getProjectTeam(projectId);
        const convertedData = convertToTabData(teamMembers);
        // console.log("convertedData:", convertedData);
        if (convertedData.length > 0) {
          if (agentId && agentId < 7) {
            setActiveKey(agentId.toString());
          } else {
            setActiveKey(convertedData[0].id.toString());
          }
        }
        setTabData(convertedData);
        // if (convertedData.length > 0) {
        //   setActiveKey(convertedData[0].id.toString());
        // }
      } catch (err) {
        console.error("Failed to fetch team members:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [agentId]);

  const handleChange = (key: string) => {
    setActiveKey(key);
    onChange(key);
  };

  // 鼠标悬停事件处理
  const handleMouseEnter = (key: string, _event: React.MouseEvent) => {
    setHoveredTab(key);
    const tabElement = tabRefs.current[key];
    if (tabElement) {
      const rect = tabElement.getBoundingClientRect();
      setPopupPosition({
        x: rect.left + rect.width / 2,
        y: rect.bottom,
      });
    }
  };

  const handleMouseLeave = () => {
    setHoveredTab(null);
  };

  // 获取tab数据时添加worker信息
  const tabItems = tabData.map((item) => {
    const style = getTabStyleByStatus(item.status);
    const isActive = activeKey === item.id.toString();

    return {
      key: item.id.toString(),
      label: item.label,
      children: (
        <PreviewContainer
          sseProgress={sseProgress}
          sseAgentEvents={allAgentEvents}
          agentName={item.label}
        />
      ),
      status: item.status,
      avatar: item.avatar,
      style,
      isActive,
      // 添加worker详细信息
      workerInfo: {
        name: item.workerName || `Worker ${item.id}`,
        position: item.workerPosition || "Frontend Developer",
        description:
          item.workerDescription || "This is a worker description...",
        department: item.workerDepartment || "Engineering",
        avatar: item.avatar,
      },
    };
  });

  const handlePageClose = () => {
    if (onClosePage) {
      onClosePage();
    }
  };

  return (
    <DndContext>
      {loading ? (
        <Loading />
      ) : (
        <div className={styles.workPreviewContainer} ref={appRef}>
          {/* sidebar */}
          <div className={styles.leftBody}>
            <div className={styles.previewSidebar} onClick={handlePageClose}>
              <DoubleRightOutlined />
            </div>
          </div>
          <div className={styles.previewWrapper}>
            <div className={styles.previewBody}>
              <div className={styles.customTabsContainer}>
                {/* 自定义标签栏 */}
                <div className={styles.customTabsHeader}>
                  {tabItems.map((item) => (
                    <div
                      key={item.key}
                      ref={(el) => {
                        tabRefs.current[item.key] = el;
                      }}
                      className={`${styles.customTab} ${
                        item.isActive ? styles.customTabActive : ""
                      }`}
                      style={{
                        backgroundColor: item.isActive
                          ? "#fff"
                          : item.style.bgColor,
                      }}
                      onClick={() => handleChange(item.key)}
                      onMouseEnter={(e) => handleMouseEnter(item.key, e)}
                      onMouseLeave={handleMouseLeave}
                    >
                      <div className={styles.tabLabelContent}>
                        <div
                          className={styles.tabAvatar}
                          // style={{
                          //   backgroundImage: `url(${item.avatar})`,
                          // }}
                        >
                          {item.avatar ? (
                            <AvataAnt
                              src={normalizeAvatarUrl(item.avatar)}
                              size={48}
                            />
                          ) : (
                            <AvataAnt
                              style={{ backgroundColor: "#87d068" }}
                              icon={<UserOutlined />}
                              size={34}
                            />
                          )}
                        </div>
                        <div
                          className={styles.tabDot}
                          style={{ backgroundColor: item.style.dotColor }}
                        />
                        <span
                          className={styles.tabText}
                          style={{
                            color: item.isActive ? "#268687" : "#80b2b3",
                            fontWeight: item.isActive ? 600 : "normal",
                          }}
                        >
                          {item.label}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* 内容区域 */}
                <div className={styles.tabsContent}>
                  {tabItems.map((item) => (
                    <div
                      key={item.key}
                      className={styles.tabPane}
                      style={{
                        display: item.isActive ? "block" : "none",
                      }}
                    >
                      <PreviewContainer
                        sseProgress={sseProgress}
                        sseAgentEvents={allAgentEvents}
                        agentName={item.label}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab弹出框 */}
      <WorkerPopup
        visible={!!hoveredTab}
        position={popupPosition}
        workerInfo={
          tabItems.find((item) => item.key === hoveredTab)?.workerInfo
        }
        onMouseEnter={() => setHoveredTab(hoveredTab)}
        onMouseLeave={() => setHoveredTab(null)}
      />
    </DndContext>
  );
};

export default WorkPreview;
