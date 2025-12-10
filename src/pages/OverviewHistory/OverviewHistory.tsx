import  { useEffect, useRef } from "react";
import * as echarts from "echarts";
import {  Tabs, Progress, Row } from "antd";
import "antd/dist/reset.css";
import "./OverviewHistory.css";
import {
  TeamOutlined,
  HourglassOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
// 项目数据类型
interface Project {
  title: string;
  cover: string;
  agents: number;
  workingAgents: number;
  runtime: string;
  credits: string;
  progress: number;
}

// 配额数据类型
interface UsageQuota {
  runtime: string;
  creditsUsed: number;
  creditsRemaining: number;
}

// 任务统计类型
interface TaskStats {
  doing: number;
  done: number;
  todo: number;
}
export interface OverviewHistoryProps {
  className?: string;
}
export function OverviewHistory({ className }: OverviewHistoryProps) {
  // 饼图容器Ref
  const pieChartRef = useRef<HTMLDivElement>(null);

  // 模拟后端数据
  const taskStats: TaskStats = { doing: 30, done: 60, todo: 10 };
  const usageQuota: UsageQuota = {
    runtime: "155d 3h 20mins",
    creditsUsed: 1138,
    creditsRemaining: 19762.63,
  };
  const projects: Project[] = [
    {
      title: "Performs intelligent web search",
      cover: "https://picsum.photos/id/1/300/200",
      agents: 7,
      workingAgents: 4,
      runtime: "2h 45 mins",
      credits: "27,455",
      progress: 50,
    },
    {
      title: "Generates a 5s video",
      cover: "https://picsum.photos/id/2/300/200",
      agents: 5,
      workingAgents: 2,
      runtime: "1h 2 mins",
      credits: "1,712",
      progress: 90,
    },
    {
      title: "Schedules a task",
      cover: "https://picsum.photos/id/3/300/200",
      agents: 6,
      workingAgents: 6,
      runtime: "30 mins",
      credits: "1,145",
      progress: 50,
    },
  ];

  // 初始化饼图
  useEffect(() => {
    if (!pieChartRef.current) return;
    const chart = echarts.init(pieChartRef.current);
    chart.setOption({
      tooltip: { trigger: "item" },
      series: [
        {
          name: "Project Tasks",
          type: "pie",
          radius: "80%",
          // radius: ["40%", "70%"],
          data: [
            { value: taskStats.doing, name: "doing" },
            { value: taskStats.done, name: "done" },
            { value: taskStats.todo, name: "to Do" },
          ],
          label: { show: true,position:'inside', },
          labelLine: { show: false },
          itemStyle:{
            color:(params:any)=>{
              if(params.name  === "doing"){
                return "#6f6f6f"
              }else if(params.name  === "done"){
                return "#d4d1d1ff"
              }else{
                return '#747996'
              }
            }
          }
        },
      ],
      legend: {
        orient: "vertical",
        right: 10,
        top: "center",
        formatter: (name: string) =>
          `${name}: ${
            name === "doing"
              ? taskStats.doing
              : name === "done"
              ? taskStats.done
              : taskStats.todo
          }`,
      },
    });
    return () => chart.dispose();
  }, [taskStats]);

  return (
    <div className="overview">
       {/* <InteractiveGridPattern
        width={40}
        height={40}
        squares={[50, 30]}
        className="monitoring-page__grid"
      /> */}
      {/* 数据概览区域 */}
      <h3 className="overview-h3">My data</h3>

      <div style={{ margin: "20px auto", width: "1380px" }}>
        <Row>
          {/* 饼图卡片 */}
          <div className="overview-pie">
            <div className="overview-project">project：</div>
            <div style={{ height: "200px" }}>
              <div style={{ height: "152px" }} ref={pieChartRef} />
              <div className="overview-total">
                total: {taskStats.doing + taskStats.done + taskStats.todo}
              </div>
            </div>
          </div>

          {/* 配额卡片 */}
          <div className="overview-card">
            <div className="overview-Usage">
              <div style={{ marginBottom: "15px " }}>Usage Quota</div>
              <div>Run time: {usageQuota.runtime}</div>
              <div>credits usage: {usageQuota.creditsUsed} credits</div>
              <div>
                remaining credits: {usageQuota.creditsRemaining} credits
              </div>
              <Progress percent={30} size="small" showInfo={false}/>
              <button className="overview-button">Add More Credits</button>
              <div className="overview-Usage-Details">Usage Details</div>
            </div>
          </div>
        </Row>
      </div>

      {/* 项目列表区域 */}
      <div>
        <div className="overview-project-list">
          <div>
            Sort by:{" "}
            <select defaultValue="default">
              <option value="default">Default Order</option>
            </select>
          </div>
          <Tabs defaultActiveKey="all" size="small"  className="overview-project-Tabs">
            <Tabs.TabPane tab="All Projects" key="all" />
            <Tabs.TabPane tab="To Do" key="todo" />
            <Tabs.TabPane tab="Doing" key="doing" />
            <Tabs.TabPane tab="Done" key="done" />
          </Tabs>
        </div>

        <Row>
          {projects.map((project, idx) => (
            <div key={idx} className="overview-project-content">
              <img
                src={project.cover}
                alt={project.title}
                className="overview-project-img"
              />
              <div style={{ padding: "20px" }}>
                <h4 className="overview-project-h4">{project.title}</h4>
                <div className="overview-project-agents">
                  {project.workingAgents} agents working currently
                </div>
                <div className="overview-project-span">
                  <span><TeamOutlined style={{fontSize:"22px"}}/> {project.agents}</span>
                  <span style={{margin:'0 30px'}}><HourglassOutlined style={{fontSize:"22px"}}/> {project.runtime}</span>
                  <span><ThunderboltOutlined style={{fontSize:"22px"}}/>{project.credits}  credits</span>
                </div>
                <Progress
                  percent={project.progress}
                  size="small"
                  className="overview-project-Progress"
                />
              </div>
            </div>
          ))}
        </Row>
      </div>
    </div>
  );
}

export default OverviewHistory;
