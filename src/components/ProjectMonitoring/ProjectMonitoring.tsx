import { useState } from "react";
import { Card, Row, Col, Progress, Typography, Tag, Space, Drawer } from "antd";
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
// 定义任务项类型
interface TaskItem {
  type: "Complete" | "Error" | "Working" | "Await";
  title: string;
  start: string;
  time: string;
  avatar: string;
  agen: string;
  cost: string;
  progress: number;
  progressTotal: number;
}

// 模拟数据
const taskData: TaskItem[] = [
  {
    type: "Complete",
    start: "Complete",
    title: "FE",
    avatar: "https://picsum.photos/id/2/300/200", // 头像占位图（可替换实际图片）
    agen: "Agent No.2",
    time: "Time: 1h",
    cost: "Cost: $ 5",
    progress: 1,
    progressTotal: 4,
  },
  {
    type: "Error",
    start: "Error",
    title: "BE",
    agen: "Agent No.3",
    time: "Time: 1h 30mins",
    avatar: "https://picsum.photos/id/2/300/200", // 头像占位图（可替换实际图片）
    cost: "Cost: $ 55",
    progress: 15,
    progressTotal: 60,
  },
  {
    type: "Working",
    start: "Working",
    title: "PM",
    agen: "Agent No.5",
    time: "Time: 5mins",
    avatar: "https://picsum.photos/id/2/300/200", // 头像占位图（可替换实际图片）
    cost: "Cost: $ 27",
    progress: 2,
    progressTotal: 4,
  },
  {
    type: "Await",
    start: "Await",
    title: "QA",
    agen: "Agent No.4",
    time: "Time: 40mins",
    avatar: "https://picsum.photos/id/2/300/200", // 头像占位图（可替换实际图片）
    cost: "Cost: $ 46",
    progress: 0,
    progressTotal: 10,
  },
  {
    type: "Complete",
    start: "Complete",
    title: "FE",
    agen: "Agent No.6",
    time: "Time: 20mins",
    cost: "Cost: $ 5",
    avatar: "https://picsum.photos/id/2/300/200", // 头像占位图（可替换实际图片）
    progress: 2,
    progressTotal: 6,
  },
  {
    type: "Error",
    start: "Error",
    title: "BE",
    agen: "Agent No.7",
    avatar: "https://picsum.photos/id/2/300/200", // 头像占位图（可替换实际图片）
    time: "Time: 50mins",
    cost: "Cost: $ 155",
    progress: 10,
    progressTotal: 20,
  },
  {
    type: "Working",
    start: "Working",
    title: "PM",
    agen: "Agent No.8",
    avatar: "https://via.placeholder.com/120/FFCC70/FFFFFF?text=X", // 头像占位图（可替换实际图片）
    time: "Time: 2mins",
    cost: "Cost: $ 15",
    progress: 2,
    progressTotal: 4,
  },
  {
    type: "Await",
    start: "Await",
    title: "QA",
    agen: "Agent No.9",
    time: "Time: 20mins",
    avatar: "https://via.placeholder.com/120/FFCC70/FFFFFF?text=X", // 头像占位图（可替换实际图片）
    cost: "Cost: $ 1",
    progress: 2,
    progressTotal: 4,
  },
];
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
  // No props currently required
}
// 项目监控页面组件
export function ProjectMonitoring({}: ProjectMonitoringProps) {
  const [isFolderHovered, setIsFolderHovered] = useState<boolean>(false);
  const [isFolderClicked, setIsFolderClicked] = useState<boolean>(false);
  const [isRightHovered, setIsRightHovered] = useState<boolean>(false);
  const [isWorkOpen, setIsWorkOpen] = useState<boolean>(false);
  const [isWorkPreviewOpen, setIsWorkPreviewOpen] = useState<boolean>(false);

  const handleRightMouseEnter = () => {
    setIsRightHovered(true);
  };

  const handleRightMouseLeave = () => {
    setIsRightHovered(false);
  };

  const handleRightClick = () => {
    // 这里可以添加其他点击逻辑，比如跳转页面等
    console.log("右侧图标被点击");
    handleOpenWork();
  };

  const handleFolderClick = () => {
    setIsWorkPreviewOpen(true);
    console.log("左侧图标被点击");
  };

  const handleMouseEnter = () => {
    setIsFolderHovered(true);
  };

  const handleMouseLeave = () => {
    setIsFolderHovered(false);
  };

  // 关闭Work
  const handleCloseWork = () => {
    setIsWorkOpen(false);
    handleRightMouseLeave();
  };

  // 打开 Work
  const handleOpenWork = () => {
    console.log("true");

    setIsWorkOpen(true);
  };

  // 关闭WorkPreview
  const handleCloseWorkPreview = () => {
    setIsWorkPreviewOpen(false);
    setIsFolderClicked(false);
    handleMouseLeave();
  };
  const getTaskTag = (type: TaskItem["type"]) => {
    switch (type) {
      case "Complete":
        return <Tag color="success">{type}</Tag>;
      case "Error":
        return <Tag color="error">{type}</Tag>;
      case "Working":
        return <Tag color="info">{type}</Tag>;
      case "Await":
        return <Tag color="warning">{type}</Tag>;
      default:
        return <Tag>{type}</Tag>;
    }
  };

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
            <div style={{ fontSize: "64px", marginTop: "8px" }}>8</div>
          </div>
          <div className={cn("project-linear-Text")}>
            <Text strong style={{ fontSize: "30px" }}>
              Run Time
            </Text>
            <div style={{ fontSize: "64px", marginTop: "8px" }}>
              1<span style={{ fontSize: "30px" }}>h</span>16
              <span style={{ fontSize: "30px" }}>mins</span>
            </div>
          </div>
          <div className={cn("project-linear-Text")}>
            <Text strong style={{ fontSize: "30px" }}>
              Credits Usage
            </Text>
            <div style={{ fontSize: "64px", marginTop: "8px" }}>13,878</div>
          </div>
          <div className={cn("project-linear-Text")}>
            <Text strong style={{ fontSize: "30px" }}>
              Cost
            </Text>
            <div style={{ fontSize: "64px", marginTop: "8px" }}>
              <span style={{ fontSize: "22px", color: "#bfbdbd" }}>$</span>1,788
            </div>
          </div>
          <div className={cn("project-linear-Text")}>
            <Text strong style={{ fontSize: "30px" }}>
              Progress
            </Text>
            <Progress percent={77} strokeWidth={5} showInfo={false} />
            {/* <span style={{ fontSize: '20px', marginTop: '4px', display: 'block' }}>(77/100)</span> */}
          </div>
        </Row>
      </Card>

      {/* 任务列表卡片 */}
      <Row>
        {taskData.map((task, index) => (
          <Col className={cn("project-linear-Col")} key={index}>
            <div>
              <div
                className={cn(
                  "project-linear-progress",
                  task.start === "Complete"
                    ? "project-linear-progress-complete"
                    : task.start === "Error"
                    ? "project-linear-progress-error"
                    : task.start === "Working"
                    ? "project-linear-progress-working"
                    : "project-linear-progress-await"
                )}
                // onClick={() => onReplaceRow(record)}
                onClick={handleOpenWork}
              >
                {/* {getTaskTag(task.type)} */}
                {task.start}
                <RightOutlined />
              </div>
              <div className={cn("project-linear-Space")}>
                <div style={{ marginTop: "8px", fontSize: "14px" }}>
                  <Space align="center">
                    <span style={{ height: "40px", width: "40px" }}>
                      <Avatar src={task?.avatar} alt={task?.avatar} />
                    </span>
                    <Text className={cn("project-linear-task")}>
                      {task.title}
                    </Text>
                    |
                    <Text className={cn("project-linear-task")}>
                      {task.agen}
                    </Text>
                  </Space>
                </div>
                <div style={{ marginTop: "8px", fontSize: "14px" }}>
                  <Text className={cn("project-linear-task")}>{task.time}</Text>
                </div>
                <div style={{ marginTop: "4px", fontSize: "14px" }}>
                  <Text className={cn("project-linear-task")}>{task.cost}</Text>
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
                    // showInfo={false}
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
      {/* 工作页面 右侧滑出 */}
      <Drawer
        rootClassName={cn("project-drawer-custom")}
        open={isWorkOpen}
        closable={false}
        onClose={handleCloseWork}
      >
        <Work onClosePage={handleCloseWork} />
      </Drawer>
      {/* 工作预览页面 右侧滑出 */}
      <Drawer
        open={isWorkPreviewOpen}
        onClose={handleCloseWorkPreview}
        placement="left"
        closable={false}
        rootClassName={cn("project-drawer-custom")}
      >
        <WorkPreview onClosePage={handleCloseWorkPreview} />
      </Drawer>
    </div>
  );
}

export default ProjectMonitoring;
