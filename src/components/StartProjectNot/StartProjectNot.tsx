import { useEffect } from "react";
import { ArrowLeftOutlined, ArrowRightOutlined } from "@ant-design/icons";
import { Button } from "antd";
import { useNavigate, useLocation } from "react-router-dom";
import type { Message, Requirement } from "../../components";
import "./StartProjectNot.css";


export interface StartProjectNotProps {
  className?: string;
  handleConfirmMenu: () => void;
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
  const menuFun = () => {
    navigate("/homePage", {
      state: { messages, requirements },
    });
  };
  const menuFunNot = () => {
    handleConfirmMenu();
  };

  useEffect(() => {}, []);

  const agentList = [
    {
      id: 1,
      duty: "Technical Support Specialist",
      detail:
        "Overall project schedule monitoring, External communication (primary interface), Team performance evaluation",
      agentNo: "Agent No.X",
      avatar: "https://via.placeholder.com/120/FFCC70/FFFFFF?text=X", // 头像占位图（可替换实际图片）
    },
    {
      id: 2,
      duty: "Technical Support Specialist",
      detail:
        "Overall project schedule monitoring, External communication (primary interface), Team performance evaluation",
      agentNo: "Agent No.Z",
      avatar: "https://via.placeholder.com/120/FFCC70/FFFFFF?text=Z",
    },
  ];

  interface Agent {
    id: number;
    duty: string;
    detail: string;
    agentNo: string;
    avatar: string;
  }

  const AgentCard = ({ agent }: { agent: Agent }) => {
    return (
      <div className="agent-card">
        <div className="card-header">
          <div className="card-info">
            <p className="duty">
              <strong>Duty:</strong> {agent.duty}
            </p>
            <p className="detail">
              <strong>Detail:</strong> {agent.detail}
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
  return (
    <div className="StartProject-layout">
      <div className="StartProject-layout__chat">
        <h2 className="StartProject-layout__chat-title">
          <ArrowLeftOutlined
            style={{ fontSize: "24px", marginRight: "10px" }}
            onClick={menuFun}
          />
          <span style={{ fontSize: "20px" }}>Back to your demands</span>
        </h2>
        <h2 className="StartProject-layout__Project">Project 1 </h2>
        <div style={{ textAlign: "center", marginTop: "30px" }}>
          <div style={{ margin: "50px 0" }}>
            <span className="StartProject-layout-span-title">
              为了确保高质量的交付水平，我们将xxx part交由专属
              agent.x完成，他能更好的满足您的需求。
            </span>
          </div>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <div className="agent-list">
              {agentList.map((agent) => (
                <AgentCard key={agent.id} agent={agent} />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div style={{ textAlign: "center", marginTop: "30px" }}>
        {/* 底部箭头按钮 */}
        <div>
          {" "}
          <Button className="StartProject-layout-Button" onClick={menuFunNot}>
            <ArrowRightOutlined />
          </Button>{" "}
        </div>
      </div>
    </div>
  );
}

export default StartProjectNot;
