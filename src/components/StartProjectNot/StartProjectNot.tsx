import { useEffect, useState } from "react";
import { ArrowLeftOutlined, ArrowRightOutlined } from "@ant-design/icons";
import { Button, Spin } from "antd";
import { useNavigate, useLocation } from "react-router-dom";
import type { Message, Requirement } from "../../components";
import { agentApi } from "@/api";
import type { AgentListItem } from "@/api";
import nextButton from "../../assets/next-button.png";
import "./StartProjectNot.css";

export interface StartProjectNotProps {
  className?: string;
  handleConfirmMenu: () => void;
}

interface AgentDisplay {
  id: number;
  duty: string;
  detail: string;
  agentNo: string;
  avatar: string;
}

/**
 * StartProjectNot - 团队组建页面
 */
export function StartProjectNot({ handleConfirmMenu }: StartProjectNotProps) {
  const navigate = useNavigate();
  const location = useLocation();

  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };

  // API 数据状态
  const [agents, setAgents] = useState<AgentDisplay[]>([]);
  const [loading, setLoading] = useState(true);

  // 加载 Agent 数据
  useEffect(() => {
    async function fetchAgents() {
      try {
        setLoading(true);
        const agentsData = await agentApi.getAgents();

        // 选择前两个 Agent 作为推荐
        const recommendedAgents: AgentDisplay[] = agentsData
          .slice(0, 2)
          .map((agent: AgentListItem) => ({
            id: agent.id,
            duty: agent.duty,
            detail: `${agent.name} - 专业的${agent.duty}，能够高效完成相关任务。`,
            agentNo: agent.agentNo,
            avatar: agent.avatar,
          }));

        setAgents(recommendedAgents);
      } catch (err) {
        console.error("Failed to fetch agents:", err);
      } finally {
        setLoading(false);
      }
    }

    fetchAgents();
  }, []);

  const menuFun = () => {
    navigate("/homePage", {
      state: { messages, requirements },
    });
  };

  const menuFunNot = () => {
    handleConfirmMenu();
  };

  const AgentCard = ({ agent }: { agent: AgentDisplay }) => {
    return (
      <div className="agent-card">
        <div className="card-header">
          <div className="card-info">
            <p className="duty">
              <strong>岗位:</strong> {agent.duty}
            </p>
            <p className="detail">
              <strong>详细:</strong> {agent.detail}
            </p>
          </div>
          <div className="card-avatar">
            <img
              src={agent.avatar}
              alt={agent.agentNo}
              className="avatar-img"
            />
          </div>
        </div>
        <div className="card-footer">
          <span className="ones-tag">ONES</span>
          <span className="agent-id">
            {agent.agentNo}
            <br />
            <small>Powered by META SOTA</small>
          </span>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div
        className="StartProject-layout"
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "400px",
        }}
      >
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div className="StartProject-layout">
      <div className="StartProject-layout__chat">
        <h2 className="StartProject-layout__chat-title">
          <ArrowLeftOutlined
            style={{ fontSize: "24px", marginRight: "10px" }}
            onClick={menuFun}
          />
          <span style={{ fontSize: "20px" }}>回到需求页面</span>
        </h2>
        <h2 className="StartProject-layout__Project">项目 1</h2>
        <div style={{ textAlign: "center", marginTop: "30px" }}>
          <div style={{ margin: "50px 0" }}>
            <span className="StartProject-layout-span-title">
              为了确保高质量的交付水平，我们将此部分交由专属 Agent
              完成，他们能更好的满足您的需求。
            </span>
          </div>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <div className="agent-list">
              {agents.map((agent) => (
                <AgentCard key={agent.id} agent={agent} />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div style={{ margin:'0 auto', marginTop: "30px" }}>
        <img src={nextButton} alt="Logo" className="next-image " onClick={menuFunNot}/>
      </div>
      {/* <div style={{ textAlign: "center", marginTop: "30px" }}>
        <div>
          <Button className="StartProject-layout-Button" onClick={menuFunNot}>
            <ArrowRightOutlined />
          </Button>
        </div>
      </div> */}
    </div>
  );
}

export default StartProjectNot;
