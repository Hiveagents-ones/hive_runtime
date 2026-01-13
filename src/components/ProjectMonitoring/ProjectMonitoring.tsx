import { useState, useEffect, useRef } from "react";
import {
  Card,
  Row,
  Progress,
  Typography,
  Space,
  Drawer,
  Spin,
  Button,
  Avatar,
} from "antd";
import {
  RightOutlined,
  UserOutlined,
  DownOutlined,
  UpOutlined,
} from "@ant-design/icons";
// import { Avatar } from "../Avatar";
import { cn, normalizeAvatarUrl } from "@/lib/utils";
import folderPart1 from "../../assets/folder-part1.png";
import folderPart2 from "../../assets/folder-part2.png";
import notebook from "../../assets/notebook.png";
import pen from "../../assets/pen.png";
import file from "../../assets/file.png";
import Work from "@/pages/Work/Work";
import WorkPreview from "@/pages/Work/WorkPreview";
import { projectApi } from "@/api";
import type { TeamMember, ProjectStats } from "@/api";
import type { ProgressProps } from "antd";
import type {
  ExecutionProgressEvent,
  AgentEvent,
  ArtifactEvent,
  ExecutionStatus,
} from "@/api/execution";
import type { ProjectDemandItemProps } from "@/type/projectMonitoring";
import "./ProjectMonitoring.css";
import { useAppContext } from "@/contexts/AppContext";
import { useNavigate } from "react-router-dom";
import demandItemIcon from "@/assets/demand-item-icon.png";
import demandBg from "@/assets/demand-bg.png";
import {
  projectDemandList,
  projectDemandTabList,
} from "@/data/MockProjectMonitoring";
import { useDarkMode } from "@/hook/useDarkMode";

const { Text } = Typography;

const twoColors: ProgressProps["strokeColor"] = {
  "0%": "#51ffff",
  "100%": "#44d187",
};
export interface Message {
  id: string;
  type: "user" | "assistant";
  content: string;
}

export interface Requirement {
  id: string;
  content: string;
  type: "需求" | "交付标准";
  deliveryStandards?: string[];
}

export interface ProjectMonitoringProps {
  projectId?: number;
  /** SSE 实时进度数据 */
  sseProgress?: ExecutionProgressEvent | null;
  /** SSE 执行状态 */
  sseStatus?:
    | "pending"
    | "running"
    | "completed"
    | "failed"
    | "cancelled"
    | null;
  /** SSE 连接状态 */
  isConnected?: boolean;
  /** 执行轮次 ID */
  executionRoundId?: string;
  /** SSE Agent 事件列表 */
  sseAgentEvents?: AgentEvent[];
  /** SSE Artifact 事件列表 */
  sseArtifacts?: ArtifactEvent[];
  /** SSE 执行数据 */
  sseExecutionData?: ExecutionStatus | null;
}

// 项目监控页面组件
export function ProjectMonitoring({
  sseProgress,
  sseStatus,
  isConnected,
  executionRoundId,
  sseAgentEvents = [],
  sseArtifacts = [],
  sseExecutionData,
}: ProjectMonitoringProps) {
  const isDarkMode = useDarkMode();
  // console.log("isDarkMode:", isDarkMode);

  const navigate = useNavigate();
  const { project } = useAppContext();
  const [isFolderHovered, setIsFolderHovered] = useState<boolean>(false);
  const [isFolderClicked, setIsFolderClicked] = useState<boolean>(false);
  const [isRightHovered, setIsRightHovered] = useState<boolean>(false);
  const [isWorkOpen, setIsWorkOpen] = useState<boolean>(false);
  const [isWorkPreviewOpen, setIsWorkPreviewOpen] = useState<boolean>(false);
  const [agentId, setAgentId] = useState<number | null>(null);
  // API 数据状态
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [stats, setStats] = useState<ProjectStats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [currentProjectId, setCurrentProjectId] = useState<number | null>(null);
  const [demandList, setDemandList] =
    useState<ProjectDemandItemProps[]>(projectDemandList);
  const [activeTabIndex, setActiveTabIndex] = useState<number>(0);
  const prevProjectIdRef = useRef<number | null>(null);

  // 当 project 变化时更新 projectId
  useEffect(() => {
    if (project?.id && project.id !== prevProjectIdRef.current) {
      setCurrentProjectId(project.id);
      prevProjectIdRef.current = project.id;
    }
  }, [project]);

  // 加载数据
  useEffect(() => {
    async function fetchData() {
      if (!currentProjectId) {
        // 如果没有项目 ID，停止加载状态
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        setError(null);

        // 并行获取团队成员和项目统计
        const promises: Promise<unknown>[] = [];
        promises.push(
          projectApi.getProjectTeam(currentProjectId).catch((err) => {
            console.warn("获取团队成员失败:", err);
            return []; // 返回空数组作为fallback
          })
        );
        promises.push(
          projectApi.getProjectStats(currentProjectId).catch((err) => {
            console.warn("获取项目统计失败:", err);
            return null; // 返回null作为fallback
          })
        );

        const [teamData, statsData] = await Promise.all(promises);

        setTeamMembers(teamData as TeamMember[]);
        setStats(statsData as ProjectStats | null);
      } catch (err) {
        console.error("Failed to fetch project data:", err);
        setError("加载数据失败");
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, [currentProjectId]);

  const handleRightMouseEnter = () => {
    setIsRightHovered(true);
  };

  const handleRightMouseLeave = () => {
    setIsRightHovered(false);
  };

  const handleRightNote = (id: number | null) => {
    // console.log("右侧图标被点击", id);
    setAgentId(id);
    setIsWorkPreviewOpen(true); // 右侧点击任务 → 打开 WorkPreview（团队成员/任务详情）
  };

  const handleFolderClick = () => {
    setIsFolderClicked(true);
    handleOpenWork(); // 左侧点击文件夹 → 打开 Work（文件树）
    // console.log("左侧图标被点击");
  };

  const handleMouseEnter = () => {
    setIsFolderHovered(true);
  };

  const handleMouseLeave = () => {
    setIsFolderHovered(false);
  };

  const handleCloseWork = () => {
    setIsWorkOpen(false);
    handleRightMouseLeave();
  };

  const handleOpenWork = () => {
    setIsWorkOpen(true);
    setIsFolderClicked(false);
    setIsFolderHovered(false);
  };

  const handleCloseWorkPreview = () => {
    setIsWorkPreviewOpen(false);
    setIsFolderClicked(false);
    handleMouseLeave();
  };

  const onToDelivery = () => {
    navigate("/delivery");
  };

  const showDemandDetail = (id: number) => {
    const updatedList = demandList.map((item) => {
      if (item.id === id) {
        return { ...item, showMore: !item.showMore };
      }
      return item;
    });
    setDemandList(updatedList);
  };

  const changeActiveTab = (index: number) => {
    setActiveTabIndex(index);
  };
  // 解析 runTime 字符串为显示格式
  const parseRunTime = (runTime: string) => {
    // 格式如 "1h16mins"
    const match = runTime.match(/(\d+)h(\d+)mins?/);
    if (match) {
      return { hours: match[1], minutes: match[2] };
    }
    // 尝试其他格式
    const hoursMatch = runTime.match(/(\d+)\s*h/);
    const minsMatch = runTime.match(/(\d+)\s*min/);
    return {
      hours: hoursMatch ? hoursMatch[1] : "0",
      minutes: minsMatch ? minsMatch[1] : "0",
    };
  };

  // 格式化数字为千分位
  const formatNumber = (num: number) => {
    return num.toLocaleString();
  };

  if (loading) {
    return (
      <div
        className={cn("project-linear")}
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "400px",
        }}
      >
        <Spin size="large" tip="加载中..." />
      </div>
    );
  }

  if (error) {
    return (
      <div
        className={cn("project-linear")}
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "400px",
        }}
      >
        <Text type="danger">{error}</Text>
      </div>
    );
  }

  const runTimeData = stats
    ? parseRunTime(stats.runTime)
    : { hours: "0", minutes: "0" };

  // 优先使用 SSE 实时进度数据
  const progressPercent =
    sseProgress?.progressPercent ??
    (stats ? Math.round((stats.progress / stats.progressTotal) * 100) : 0);

  // SSE 实时数据覆盖静态数据
  const displayProgress = sseProgress?.completedTasks ?? stats?.progress ?? 0;
  const displayProgressTotal =
    sseProgress?.totalTasks ?? stats?.progressTotal ?? 0;

  // 调试日志
  console.log("SSE 状态:", {
    sseStatus,
    isConnected,
    executionRoundId,
    sseProgress,
  });

  return (
    <div
      className={cn(
        "project-linear",
        isWorkOpen || isWorkPreviewOpen ? "blur-active" : ""
      )}
    >
      {/* 笔记本部分 */}
      <div
        className={cn(
          "project-notebook-body",
          isRightHovered ? "notebook-hover" : ""
        )}
        onMouseEnter={handleRightMouseEnter}
        onMouseLeave={handleRightMouseLeave}
        onClick={() => handleRightNote(null)}
      >
        <div className={cn("project-notebook-detail")}>
          <img
            src={notebook}
            className={cn("project-notebook-img")}
            alt="notebook"
          />
          <div className={cn("project-notebook-text1")}></div>
          <div className={cn("project-notebook-text2")}></div>
          <img
            src={pen}
            className={cn(
              "project-notebook-pen",
              isRightHovered ? "pen-writing" : ""
            )}
            alt="pen"
          />
        </div>
      </div>
      {/* 文件夹部分 */}
      {!isWorkOpen && !isWorkPreviewOpen && (
        <div
          className={cn(
            "project-folder-body",
            isFolderHovered ? "folder-hovered" : "",
            isFolderClicked ? "folder-clicked" : ""
          )}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onClick={handleFolderClick}
        >
          <div className={cn("project-folder-detail")}>
            <img src={folderPart2} className={cn("folder-bottom-img")} />
            <img src={file} className={cn("folder-file-img")} />
            <img src={file} className={cn("folder-file-img")} />
            <img src={file} className={cn("folder-file-img")} />
            <img src={folderPart1} className={cn("folder-top-img")} />
          </div>
        </div>
      )}

      <div className={cn("project-body")}>
        {/* 顶部统计卡片 */}
        <Card className={cn("project-linear-Card")}>
          <Row
            className={cn("project-linear-Row")}
            gutter={[20, 16]}
            align="middle"
          >
            <div className={cn("card-property")}>
              <Text strong className={cn("card-property-Text")}>
                数量
              </Text>
              <div className={cn("card-property-value")}>
                {stats?.memberCount ?? 0}
              </div>
            </div>
            <div className={cn("project-linear-Text")}>
              <Text strong className={cn("card-property-Text")}>
                运行时间
              </Text>
              <div className={cn("card-property-value")}>
                {runTimeData.hours}
                <span style={{ fontSize: "30px" }}>h</span>
                {runTimeData.minutes}
                <span style={{ fontSize: "30px" }}>mins</span>
              </div>
            </div>
            <div className={cn("project-linear-Text")}>
              <Text
                strong
                className={cn("card-property-Text")}
                style={{ whiteSpace: "nowrap", overflow: "hidden" }}
              >
                token使用情况
              </Text>
              <div className={cn("card-property-value")}>
                {formatNumber(stats?.creditsUsage ?? 0)}
              </div>
            </div>
            <div className={cn("project-linear-Text")}>
              <Text strong className={cn("card-property-Text")}>
                金额
              </Text>
              <div className={cn("card-property-value")}>
                <span style={{ fontSize: "22px", color: "#bfbdbd" }}>$</span>
                {Math.floor(Number(formatNumber(stats?.totalCost ?? 0)))}
              </div>
            </div>
            <div className={cn("project-linear-Text")}>
              <Text strong className={cn("card-property-Text")}>
                进度
              </Text>
              <div
                className={cn("card-propetry-progress")}
                style={{ whiteSpace: "nowrap", overflow: "hidden" }}
              >
                <Progress
                  percent={progressPercent}
                  strokeWidth={5}
                  showInfo={false}
                  strokeColor="var(--v-work-header-card-progress-bg-color)"
                  className={cn("card-propetry-progress-complete")}
                />
                <div className={cn("card-propetry-progress-value")}>
                  ({displayProgress} / {displayProgressTotal})
                </div>
              </div>
            </div>
          </Row>
        </Card>
        <div className={cn("project-detail")}>
          <div className={cn("project-detail-item", "project-tab-container")}>
            <div className={cn("project-tab-body")}>
              <div className={cn("project-tab-list")}>
                {projectDemandTabList.map((tab, index) => {
                  return (
                    <div
                      className={cn(
                        "project-tab-item",
                        activeTabIndex === index && "project-active-tab-item"
                      )}
                      key={index}
                      onClick={() => changeActiveTab(index)}
                    >
                      {tab.label}
                    </div>
                  );
                })}
              </div>
              <div className={cn("project-tab-detail-body")}>
                <div className={cn("progress-tan-progress-value")}>70%</div>
                <div className={cn("progress-tan-progress")}>
                  <Progress
                    percent={70}
                    strokeColor={twoColors}
                    strokeWidth={15}
                    showInfo={false}
                  />
                </div>
                <div className={cn("project-tab-value")}>
                  <div
                    className={cn(
                      "project-progress-shadow-container",
                      isDarkMode ? "project-progress-shadow-body" : ""
                    )}
                  />
                  {isDarkMode && (
                    <img src={demandBg} className={cn("project-demand-bg")} />
                  )}

                  <div className={cn("project-tab-value-container")}>
                    <div className={cn("project-tab-value-title")}>
                      需求完善情况：
                    </div>
                    <div className={cn("project-tab-demand-list")}>
                      {demandList.map((item, index) => {
                        return (
                          <div
                            className={cn("project-tab-demand-item")}
                            key={index}
                          >
                            <div
                              className={cn("project-tab-demand-item-header")}
                            >
                              <div
                                className={cn("project-tab-demand-item-title")}
                              >
                                <div
                                  className={cn("project-tab-demand-item-dot")}
                                />
                                <span>{item.title}</span>
                              </div>
                              <div
                                className={cn("project-tab-demand-item-status")}
                                onClick={() => showDemandDetail(item.id)}
                              >
                                {item.showMore ? (
                                  <UpOutlined />
                                ) : (
                                  <DownOutlined />
                                )}
                              </div>
                            </div>
                            {item.showMore && (
                              <div
                                className={cn("project-tab-demand-detail-list")}
                              >
                                {item.list.map((demand, k) => {
                                  return (
                                    <div
                                      className={cn(
                                        "project-tab-demand-detail-item"
                                      )}
                                      key={k}
                                    >
                                      <img
                                        src={demandItemIcon}
                                        className={cn(
                                          "project-tab-demand-detail-item-icon"
                                        )}
                                      />
                                      <span>{demand}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className={cn("project-detail-item", "project-angent-list")}>
            <Row
              style={{
                display: "flex",
                gap: "10px",
                width: "96%",
                margin: "0 auto",
              }}
            >
              {teamMembers.map((member) => (
                <div className={cn("project-linear-Col")} key={member.id}>
                  <div>
                    <div
                      className={cn(
                        "project-linear-progress",
                        member.status === "Complete"
                          ? "project-linear-progress-complete"
                          : member.status === "Error"
                          ? "project-linear-progress-error"
                          : member.status === "Working"
                          ? "project-linear-progress-working"
                          : "project-linear-progress-await"
                      )}
                      onClick={() => handleRightNote(member.id)}
                    >
                      <span
                        style={{
                          fontFamily: "Iowan Old Style",
                          color: "var(--color-text-heading)",
                          fontWeight: "bold",
                        }}
                      >
                        {" "}
                        {member.status === "Complete"
                          ? "已完成"
                          : member.status === "Error"
                          ? "报错"
                          : member.status === "Working"
                          ? "工作中"
                          : "等待中"}
                      </span>
                      <RightOutlined />
                    </div>
                    <div className={cn("project-linear-Space")}>
                      <Space align="center">
                        <span
                        // style={{
                        //   height: "2.5rem",
                        //   width: "2.5rem",
                        //   whiteSpace: "nowrap",
                        //   overflow: "hidden",
                        // }}
                        >
                          {member.agent?.avatar ? (
                            <Avatar
                              src={normalizeAvatarUrl(member.agent?.avatar)}
                              alt={member.agent?.name}
                            />
                          ) : (
                            <Avatar
                              style={{ backgroundColor: "#87d068" }}
                              icon={<UserOutlined />}
                            />
                          )}
                        </span>
                        <Text className={cn("project-linear-task")}>
                          {member.role}
                        </Text>
                        |
                        <Text className={cn("project-linear-task")}>
                          {member.agent?.agentNo ?? "N/A"}
                        </Text>
                      </Space>
                      <div
                        style={{ marginTop: "0.5rem", fontSize: "0.875rem" }}
                      >
                        <Text className={cn("project-linear-task")}>
                          时间: {member.timeSpent}
                        </Text>
                      </div>
                      <div
                        style={{ marginTop: "0.5rem", fontSize: "0.875rem" }}
                      >
                        <Text className={cn("project-linear-task")}>
                          花费: $ {Math.floor(member.cost)}
                        </Text>
                      </div>
                      <div className={cn("project-linear-div")}>
                        <Text
                          className={cn("project-linear-task")}
                          style={{
                            fontSize: "0.875rem",
                            marginTop: "0.25rem",
                            display: "block",
                          }}
                        >
                          进度:
                        </Text>
                        <Progress
                          percent={
                            (member.progress / member.progressTotal) * 100
                          }
                          style={{ width: "200px" }}
                          size="small"
                          format={() =>
                            `(${member.progress}/${member.progressTotal})`
                          }
                          strokeColor="var(--color-brand-primary-light)"
                          strokeWidth={5}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </Row>
          </div>
        </div>

        {/* Agent 列表卡片 */}

        <Button
          style={{ marginTop: "40px", position: "relative", zIndex: "10" }}
          onClick={onToDelivery}
        >
          前往交付页面
        </Button>
      </div>
      {/* 文件页面 左侧滑出 */}
      <Drawer
        rootClassName={cn("project-drawer-custom")}
        open={isWorkOpen}
        closable={false}
        onClose={handleCloseWork}
        placement="left"
      >
        <Work
          onClosePage={handleCloseWork}
          projectId={project?.id}
          sseArtifacts={sseArtifacts}
          executionRoundId={executionRoundId}
        />
      </Drawer>

      {/* 任务预览页面 右侧滑出 */}
      <Drawer
        open={isWorkPreviewOpen}
        onClose={handleCloseWorkPreview}
        closable={false}
        rootClassName={cn("project-drawer-custom")}
      >
        <WorkPreview
          onClosePage={handleCloseWorkPreview}
          projectId={project?.id}
          agentId={agentId}
          sseAgentEvents={sseAgentEvents}
          sseProgress={sseProgress}
          sseExecutionData={sseExecutionData}
          executionRoundId={executionRoundId}
        />
      </Drawer>
    </div>
  );
}

export default ProjectMonitoring;
