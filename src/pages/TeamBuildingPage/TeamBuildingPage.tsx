import { useState, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { message as antMessage } from "antd";
import { StartProject, StartProjectNot } from "../../components";
import type { Message, Requirement } from "../../components";
import { projectApi, executionApi, agentApi } from "@/api";
import type { RoleSuggestion } from "@/api";
import "./TeamBuildingPage.css";

export interface TeamBuildingPageProps {
  className?: string;
}

/**
 * TeamBuildingPage - 团队组建页（Agent 推荐 + 团队配置）
 */
export function TeamBuildingPage({ className }: TeamBuildingPageProps) {
  const navigate = useNavigate();
  const location = useLocation();

  // Get data from navigation state (including conversationId from HomePage)
  const { messages = [], requirements = [], conversationId } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
    conversationId?: number;
  };

  // Step state: false = StartProjectNot (推荐), true = StartProject (配置)
  const [showTeamConfig, setShowTeamConfig] = useState(false);
  const [isCreatingProject, setIsCreatingProject] = useState(false);

  // Store role suggestions from StartProjectNot for use in StartProject
  const [roleSuggestions, setRoleSuggestions] = useState<RoleSuggestion[]>([]);
  const [projectId, setProjectId] = useState<number | null>(null);

  // Go to team config step - receives data from StartProjectNot
  const handleConfirmRecommendation = useCallback((suggestions: RoleSuggestion[], projId: number) => {
    setRoleSuggestions(suggestions);
    setProjectId(projId);
    setShowTeamConfig(true);
  }, []);

  // Start project - start execution and navigate to monitoring page
  const handleStartProject = useCallback(async () => {
    if (isCreatingProject || !projectId) return;

    setIsCreatingProject(true);
    try {
      // 1. 先创建 TeamMember（基于 roleSuggestions）
      console.log("正在创建团队成员...", roleSuggestions.length, "个角色");
      for (const suggestion of roleSuggestions) {
        let agentId: number;

        if (suggestion.defaultIsMetaso) {
          // 创建 Metaso Agent
          console.log("创建 Metaso Agent:", suggestion.metasoAgent.name);
          const newAgent = await agentApi.createMetasoAgent({
            spec: suggestion.metasoAgent,
            projectId: projectId,
          });
          agentId = newAgent.id;
        } else if (suggestion.libraryAgent) {
          // 使用库中的 Agent
          agentId = suggestion.libraryAgent.agentId;
        } else {
          // 没有可用的 agent，跳过
          console.warn("跳过无可用 agent 的角色:", suggestion.role);
          continue;
        }

        // 创建 TeamMember
        await projectApi.addTeamMember(projectId, {
          agentId: agentId,
          role: suggestion.role,
        });
        console.log("已添加团队成员:", suggestion.role);
      }

      // 2. 更新项目阶段为工作阶段
      await projectApi.updateProject(projectId, {
        phase: "working",
        mainConversation: conversationId,
      });

      // 3. 构建需求文本
      const requirementText = requirements.map((r) => r.content).join("\n");

      // 4. 启动执行任务
      const executionResult = await executionApi.startExecution(projectId, {
        requirement: requirementText,
        maxRounds: 3,
        parallel: true,
        prMode: true,
        skipValidation: false,
        editMode: false,
      });

      console.log("执行已启动:", executionResult);

      // 兼容后端蛇形命名和前端驼峰命名
      const roundId = executionResult.executionRoundId
        || (executionResult as unknown as { execution_round_id: string }).execution_round_id;

      // 导航到监控页面
      // 使用 URL 参数传递 projectId（支持刷新恢复）
      // 使用 state 传递 executionRoundId（新执行需要立即订阅）
      navigate(`/monitoring/${projectId}`, {
        state: {
          messages,
          requirements,
          projectId,
          executionRoundId: roundId,
        },
      });
    } catch (error) {
      console.error("Failed to start project execution:", error);
      antMessage.error("启动项目执行失败，请重试");
    } finally {
      setIsCreatingProject(false);
    }
  }, [navigate, messages, requirements, conversationId, projectId, isCreatingProject, roleSuggestions]);

  // Back to recommendation step
  // const handleBackToRecommendation = useCallback(() => {
  //   setShowTeamConfig(false);
  // }, []);

  return (
    <div className={`team-building-page ${className || ""}`}>
      {showTeamConfig ? (
        <StartProject
          messages={messages}
          requirements={requirements}
          roleSuggestions={roleSuggestions}
          projectId={projectId!}
          ProgressBarFun={handleStartProject}
        />
      ) : (
        <StartProjectNot
          requirements={requirements}
          onComplete={handleConfirmRecommendation}
          // projectId={projectId}
        />
      )}
    </div>
  );
}

export default TeamBuildingPage;
