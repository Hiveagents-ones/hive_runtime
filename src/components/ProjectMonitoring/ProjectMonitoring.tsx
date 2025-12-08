import { Card, Row, Col, Progress, Typography, Tag } from "antd";
import {
  ClockCircleOutlined,
  RightOutlined,
  DollarOutlined,
} from "@ant-design/icons";
import "./ProjectMonitoring.css";
const {  Text } = Typography;
import { cn } from "@/lib/utils";
// 定义任务项类型
interface TaskItem {
  type: "Complete" | "Error" | "Working" | "Await";
  title: string;
  start: string;
  time: string;
  cost: string;
  progress: number;
  progressTotal: number;
}

// 模拟数据
const taskData: TaskItem[] = [
  {
    type: "Complete",
    start: "Complete",
    title: "FE_1 Agent No.2",
    time: "Time: 1h",
    cost: "Cost: $ 5",
    progress: 1,
    progressTotal: 4,
  },
  {
    type: "Error",
    start: "Error",
    title: "BE_1 Agent No.3",
    time: "Time: 1h 30mins",
    cost: "Cost: $ 55",
    progress: 15,
    progressTotal: 60,
  },
  {
    type: "Working",
    start: "Working",
    title: "PM_1 Agent No.5",
    time: "Time: 5mins",
    cost: "Cost: $ 27",
    progress: 2,
    progressTotal: 4,
  },
  {
    type: "Await",
    start: "Await",
    title: "QA_1 Agent No.4",
    time: "Time: 40mins",
    cost: "Cost: $ 46",
    progress: 0,
    progressTotal: 10,
  },
  {
    type: "Complete",
    start: "Complete",
    title: "FE_1 Agent No.6",
    time: "Time: 20mins",
    cost: "Cost: $ 5",
    progress: 2,
    progressTotal: 6,
  },
  {
    type: "Error",
    start: "Error",
    title: "BE_1 Agent No.7",
    time: "Time: 50mins",
    cost: "Cost: $ 155",
    progress: 10,
    progressTotal: 20,
  },
  {
    type: "Working",
    start: "Working",
    title: "PM_1 Agent No.8",
    time: "Time: 2mins",
    cost: "Cost: $ 15",
    progress: 2,
    progressTotal: 4,
  },
  {
    type: "Await",
    start: "Await",
    title: "QA_1 Agent No.9",
    time: "Time: 20mins",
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
    <div style={{ padding: "20px", width: "1598px",margin:'0px auto',marginTop:'50px' }}>
      {/* <Title level={4} style={{ marginBottom: '20px' }}>工作页面_项目监控</Title> */}

      {/* 顶部统计卡片 */}
      <Card
        style={{
          margin: "20px 0",
          border: "1px solid #d1cfcfff",
          borderRadius: "20px",
          boxShadow:
            "0 2px 8px 10px rgba(34, 34, 34, 0.1),0 10px 8px rgba(55, 51, 51, 0.1),0 -3px 6px rgba(0,0,0, 0.1)",
          height: "256px",
        }}
      >
        <Row
          gutter={[20, 16]}
          align="middle"
          style={{ height: "200px", textAlign: "center", lineHeight: "70px" }}
        >
          <div style={{ padding: "0 20px", width: "300px" }}>
            <Text strong style={{ fontSize: "30px" }}>
              Member
            </Text>
            <div style={{ fontSize: "64px", marginTop: "8px" }}>8</div>
          </div>
          <div
            style={{
              padding: "0 20px",
              width: "300px",
              borderLeft: "1px solid #bbb8b8ff",
            }}
          >
            <Text strong style={{ fontSize: "30px" }}>
              Run Time
            </Text>
            <div style={{ fontSize: "64px", marginTop: "8px" }}>
              1<span style={{ fontSize: "30px" }}>h</span>16
              <span style={{ fontSize: "30px" }}>mins</span>
            </div>
          </div>
          <div
            style={{
              padding: "0 20px",
              width: "300px",
              borderLeft: "1px solid #bbb8b8ff",
            }}
          >
            <Text strong style={{ fontSize: "30px" }}>
              Credits Usage
            </Text>
            <div style={{ fontSize: "64px", marginTop: "8px" }}>13,878</div>
          </div>
          <div
            style={{
              padding: "0 20px",
              width: "300px",
              borderLeft: "1px solid #bbb8b8ff",
            }}
          >
            <Text strong style={{ fontSize: "30px" }}>
              Cost
            </Text>
            <div style={{ fontSize: "64px", marginTop: "8px" }}>
              <span style={{ fontSize: "22px", color: "#bfbdbd" }}>$</span>1,788
            </div>
          </div>
          <div
            style={{
              padding: "0 20px",
              width: "300px",
              borderLeft: "1px solid #bbb8b8ff",
            }}
          >
            <Text strong style={{ fontSize: "30px" }}>
              Progress
            </Text>
            <Progress percent={77} showInfo={false} />
            {/* <span style={{ fontSize: '20px', marginTop: '4px', display: 'block' }}>(77/100)</span> */}
          </div>
        </Row>
      </Card>

      {/* 任务列表卡片 */}
      <Row>
        {taskData.map((task, index) => (
          <Col
            key={index}
            style={{
              width: "340px",
              margin: "24px",
              borderRadius: "10px",
              boxShadow:
                "0 2px 8px 10px rgba(34, 34, 34, 0.1),0 10px 8px rgba(55, 51, 51, 0.1),0 -3px 6px rgba(0,0,0, 0.1)",
            }}
          >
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
              >
                {/* {getTaskTag(task.type)} */}
                {task.start}
                <RightOutlined  />
              </div>
              <div style={{ padding: "30px" }}>
                <Text strong>{task.title}</Text>
                <div style={{ marginTop: "8px", fontSize: "12px" }}>
                  <Text>
                    <ClockCircleOutlined style={{ fontSize: "12px" }} />{" "}
                    {task.time}
                  </Text>
                </div>
                <div style={{ marginTop: "4px", fontSize: "12px" }}>
                  <Text>
                    <DollarOutlined style={{ fontSize: "12px" }} /> {task.cost}
                  </Text>
                </div>
                <div style={{ marginTop: "8px" }}>
                   <Text
                    style={{
                      fontSize: "12px",
                      marginTop: "4px",
                      display: "block",
                    }}
                  >
                    Progress:
                  </Text>
                  <Progress
                    percent={(task.progress / task.progressTotal) * 100}
                    // showInfo={false}
                    size="small"
                    strokeWidth={6}
                  />
                  {/* <Text
                    style={{
                      fontSize: "12px",
                      marginTop: "4px",
                      display: "block",
                    }}
                  >
                   {task.progress}/{task.progressTotal}
                  </Text> */}
                </div>
              </div>
            </div>
          </Col>
        ))}
      </Row>
    </div>
  );
}

export default ProjectMonitoring;
