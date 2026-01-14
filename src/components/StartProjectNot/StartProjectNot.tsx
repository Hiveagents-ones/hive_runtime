import { useEffect, useState, useRef } from "react";
import { ArrowLeftOutlined, ArrowRightOutlined } from "@ant-design/icons";
import { Button, message } from "antd";
import { useNavigate, useLocation } from "react-router-dom";
import { projectApi } from "@/api";
import type { Message, Requirement } from "../../components";
import { normalizeAvatarUrl } from "@/lib/utils";
import type { RoleSuggestion } from "@/api";
import Loading from "@/components/Loading/Loading";
// import nextButton from "../../assets/next-button.png";
import logoNight from "../../assets/logo-night.png";
import "./StartProjectNot.css";

// 默认头像列表（来自 CloudFront CDN）
const DEFAULT_AVATARS = [
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_1.png",
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_2.png",
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_3.png",
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_4.png",
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_5.png",
  "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_7.png",
];

// 根据索引获取默认头像
const getDefaultAvatar = (index: number): string => {
  return DEFAULT_AVATARS[index % DEFAULT_AVATARS.length];
};

export interface StartProjectNotProps {
  className?: string;
  requirements: Requirement[];
  onComplete: (suggestions: RoleSuggestion[], projectId: number) => void;
}

interface AgentDisplay {
  id: string;
  duty: string;
  detail: string;
  name: string;
  agentNo: string;
  avatar: string;
  avatarLoading?: boolean;
  isMetaso: boolean; // 是否为秘塔生成的 Agent
}

/**
 * StartProjectNot - 团队组建页面（展示秘塔推荐的 Agent）
 */
export function StartProjectNot({
  requirements,
  onComplete,
}: StartProjectNotProps) {
  const navigate = useNavigate();
  const location = useLocation();

  const { messages = [] } = (location.state || {}) as {
    messages?: Message[];
  };

  // API 数据状态
  const [agents, setAgents] = useState<AgentDisplay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 保存完整的推荐数据和项目ID，用于传递给下一步
  const roleSuggestionsRef = useRef<RoleSuggestion[]>([]);
  const projectIdRef = useRef<number | null>(null);

  // 加载 Agent 建议数据
  useEffect(() => {
    async function fetchAgentSuggestions() {
      // 如果没有需求，不调用 API
      if (!requirements || requirements.length === 0) {
        setLoading(false);
        setError("没有需求数据，无法推荐 Agent");
        return;
      }

      try {
        setLoading(true);
        setError(null);

        // 1. 先创建一个项目
        const project = await projectApi.createProject({
          name: `项目 ${Date.now()}`,
          description: requirements.map((r) => r.content).join("\n"),
          phase: "team_building",
        });
        projectIdRef.current = project.id;

        // 2. 调用增强的 suggest-agents API
        const response = await projectApi.suggestAgentsEnhanced(project.id, {
          requirements: requirements.map((req) => ({
            id: String(req.id),
            content: req.content,
          })),
        });

        // 保存完整的推荐数据
        roleSuggestionsRef.current = response.suggestions;
        // 3. 转换为展示格式 - 显示秘塔 Agent（这是推荐页面，展示所有 Metaso Agent）
        const recommendedAgents: AgentDisplay[] = response.suggestions.map(
          (suggestion: RoleSuggestion, index: number) => ({
            id: suggestion.metasoAgent.agentId,
            duty: suggestion.metasoAgent.name,
            detail: suggestion.metasoAgent.description,
            name: suggestion.metasoAgent.name,
            agentNo: suggestion.metasoAgent.agentId,
            avatar: getDefaultAvatar(index),
            avatarLoading: false,
            isMetaso: true,
          })
        );
        setAgents(recommendedAgents);
        setLoading(false);
      } catch (err) {
        console.error("Failed to fetch agent suggestions:", err);
        setError("获取 Agent 建议失败，请重试");
        message.error("获取 Agent 建议失败");
        setLoading(false);
      }
    }

    fetchAgentSuggestions();
  }, [requirements]);

  const menuFun = () => {
    navigate("/", {
      state: { messages, requirements },
    });
  };

  const handleNextStep = () => {
    if (projectIdRef.current && roleSuggestionsRef.current.length > 0) {
      onComplete(roleSuggestionsRef.current, projectIdRef.current);
    }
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
              src={normalizeAvatarUrl(agent.avatar)}
              alt={agent.agentNo}
              className="avatar-img-not"
            />
          </div>
        </div>
        <div className="card-footer">
          <span className="ones-tag">
            {" "}
            <img src={logoNight} style={{ height: "22px", width: "26px" }} />
            ONES
          </span>
          <span className="agent-id">
            {agent.name}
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
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "400px",
        }}
      >
        {/* <Spin size="large" /> */}
        <Loading />
        <p style={{ marginTop: "16px", color: "var(--color-text-secondary)" }}>
          正在分析需求，生成 Agent 建议...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="StartProject-layout"
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "400px",
        }}
      >
        <p style={{ color: "var(--color-error)", fontSize: "16px" }}>{error}</p>
        <button
          onClick={() => navigate("/", { state: { messages, requirements } })}
          style={{ marginTop: "16px", cursor: "pointer" }}
        >
          返回需求页面
        </button>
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
      <div style={{ textAlign: "center" }}>
        <Button className="next-image" onClick={() => handleNextStep()}>
          <ArrowRightOutlined style={{ fontSize: "40px", color: "#739C4F" }} />
        </Button>
      </div>
    </div>
  );
}

export default StartProjectNot;
