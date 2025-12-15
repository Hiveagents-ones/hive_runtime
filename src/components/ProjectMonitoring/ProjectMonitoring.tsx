import { useState, useEffect } from "react";
import {
  Card,
  Row,
  Col,
  Progress,
  Typography,
  Space,
  Drawer,
  Spin,
} from "antd";
import { RightOutlined } from "@ant-design/icons";
import { Avatar } from "../Avatar";
import "./ProjectMonitoring.css";
const { Text } = Typography;
import { cn } from "@/lib/utils";
import projectIcon from "../../assets/project-right-icon.png";
import folderPart1 from "../../assets/folder-part1.png";
import folderPart2 from "../../assets/folder-part2.png";
import notebook from "../../assets/notebook.png";
import pen from "../../assets/pen.png";
import file from "../../assets/file.png";
import Work from "@/pages/Work/Work";
import WorkPreview from "@/pages/Work/WorkPreview";
import { projectApi } from "@/api";
import type { Task, ProjectStats } from "@/api";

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
}

// 项目监控页面组件
export function ProjectMonitoring({ projectId = 3 }: ProjectMonitoringProps) {
  const [isFolderHovered, setIsFolderHovered] = useState<boolean>(false);
  const [isFolderClicked, setIsFolderClicked] = useState<boolean>(false);
  const [isRightHovered, setIsRightHovered] = useState<boolean>(false);
  const [isWorkOpen, setIsWorkOpen] = useState<boolean>(false);
  const [isWorkPreviewOpen, setIsWorkPreviewOpen] = useState<boolean>(false);

  // API 数据状态
  const [tasks, setTasks] = useState<Task[]>([]);
  const [stats, setStats] = useState<ProjectStats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // 加载数据
  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        setError(null);

        const [tasksData, statsData] = await Promise.all([
          projectApi.getProjectTasks(projectId),
          projectApi.getProjectStats(projectId),
        ]);

        setTasks(tasksData);
        setStats(statsData);
      } catch (err) {
        console.error("Failed to fetch project data:", err);
        setError("加载数据失败");
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, [projectId]);

  const handleRightMouseEnter = () => {
    setIsRightHovered(true);
  };

  const handleRightMouseLeave = () => {
    setIsRightHovered(false);
  };

  const handleRightClick = () => {
    console.log("右侧图标被点击");
    setIsWorkPreviewOpen(true); // 右侧点击任务 → 打开 WorkPreview（团队成员/任务详情）
  };

  const handleFolderClick = () => {
    setIsFolderClicked(true);
    handleOpenWork(); // 左侧点击文件夹 → 打开 Work（文件树）
    console.log("左侧图标被点击");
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
  };

  const handleCloseWorkPreview = () => {
    setIsWorkPreviewOpen(false);
    setIsFolderClicked(false);
    handleMouseLeave();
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
  const progressPercent = stats
    ? Math.round((stats.progress / stats.progressTotal) * 100)
    : 0;

  return (
    <div className={cn("project-linear")}>
      {/* 笔记本部分 */}
      <div
        className={cn(
          "project-notebook-body",
          isRightHovered ? "notebook-hover" : ""
        )}
        onMouseEnter={handleRightMouseEnter}
        onMouseLeave={handleRightMouseLeave}
        onClick={handleRightClick}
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

      {/* 顶部统计卡片 */}
      <Card className={cn("project-linear-Card")}>
        <Row
          className={cn("project-linear-Row")}
          gutter={[20, 16]}
          align="middle"
        >
          <div style={{ padding: "0 20px", width: "300px" }}>
            <Text strong style={{ fontSize: "30px" }}>
              Member
            </Text>
            <div style={{ fontSize: "64px", marginTop: "8px" }}>
              {stats?.memberCount ?? 0}
            </div>
          </div>
          <div className={cn("project-linear-Text")}>
            <Text strong style={{ fontSize: "30px" }}>
              Run Time
            </Text>
            <div style={{ fontSize: "64px", marginTop: "8px" }}>
              {runTimeData.hours}
              <span style={{ fontSize: "30px" }}>h</span>
              {runTimeData.minutes}
              <span style={{ fontSize: "30px" }}>mins</span>
            </div>
          </div>
          <div className={cn("project-linear-Text")}>
            <Text strong style={{ fontSize: "30px" }}>
              Credits Usage
            </Text>
            <div style={{ fontSize: "64px", marginTop: "8px" }}>
              {formatNumber(stats?.creditsUsage ?? 0)}
            </div>
          </div>
          <div className={cn("project-linear-Text")}>
            <Text strong style={{ fontSize: "30px" }}>
              Cost
            </Text>
            <div style={{ fontSize: "64px", marginTop: "8px" }}>
              <span style={{ fontSize: "22px", color: "#bfbdbd" }}>$</span>
              {formatNumber(stats?.totalCost ?? 0)}
            </div>
          </div>
          <div className={cn("project-linear-Text")}>
            <Text strong style={{ fontSize: "30px" }}>
              Progress
            </Text>
            <Progress
              percent={progressPercent}
              strokeWidth={5}
              showInfo={false}
            />
          </div>
        </Row>
      </Card>

      {/* 任务列表卡片 */}
      <Row>
        {tasks.map((task) => (
          <Col className={cn("project-linear-Col")} key={task.id}>
            <div>
              <div
                className={cn(
                  "project-linear-progress",
                  task.status === "Complete"
                    ? "project-linear-progress-complete"
                    : task.status === "Error"
                    ? "project-linear-progress-error"
                    : task.status === "Working"
                    ? "project-linear-progress-working"
                    : "project-linear-progress-await"
                )}
                onClick={handleRightClick}
              >
                {task.status}
                <RightOutlined />
              </div>
              <div className={cn("project-linear-Space")}>
                <div style={{ marginTop: "8px", fontSize: "14px" }}>
                  <Space align="center">
                    <span style={{ height: "40px", width: "40px" }}>
                      <Avatar src={task.agent?.avatar} alt={task.agent?.name} />
                    </span>
                    <Text className={cn("project-linear-task")}>
                      {task.title.split(" | ")[0]}
                    </Text>
                    |
                    <Text className={cn("project-linear-task")}>
                      {task.agent?.agentNo ?? "N/A"}
                    </Text>
                  </Space>
                </div>
                <div style={{ marginTop: "8px", fontSize: "14px" }}>
                  <Text className={cn("project-linear-task")}>
                    Time: {task.timeSpent}
                  </Text>
                </div>
                <div style={{ marginTop: "4px", fontSize: "14px" }}>
                  <Text className={cn("project-linear-task")}>
                    Cost: $ {task.cost}
                  </Text>
                </div>
                <div className={cn("project-linear-div")}>
                  <Text
                    className={cn("project-linear-task")}
                    style={{
                      fontSize: "14px",
                      marginTop: "4px",
                      display: "block",
                    }}
                  >
                    Progress:
                  </Text>
                  <Progress
                    percent={(task.progress / task.progressTotal) * 100}
                    style={{ width: "200px" }}
                    size="small"
                    strokeWidth={5}
                  />
                </div>
              </div>
            </div>
          </Col>
        ))}
      </Row>

      {/* 文件页面 左侧滑出 */}
      <Drawer
        rootClassName={cn("project-drawer-custom")}
        open={isWorkOpen}
        closable={false}
        onClose={handleCloseWork}
        placement="left"
      >
        <Work onClosePage={handleCloseWork} />
      </Drawer>

      {/* 任务预览页面 右侧滑出 */}
      <Drawer
        open={isWorkPreviewOpen}
        onClose={handleCloseWorkPreview}
        closable={false}
        rootClassName={cn("project-drawer-custom")}
      >
        <WorkPreview onClosePage={handleCloseWorkPreview} />
      </Drawer>
    </div>
  );
}

export default ProjectMonitoring;
