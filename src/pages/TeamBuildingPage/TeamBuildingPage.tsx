import { useState, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { message as antMessage } from "antd";
import { StartProject, StartProjectNot } from "../../components";
import type { Message, Requirement } from "../../components";
import { projectApi } from "@/api";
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

  // Start project - update Project phase and navigate to monitoring page
  const handleStartProject = useCallback(async () => {
    if (isCreatingProject || !projectId) return;

    setIsCreatingProject(true);
    try {
      // 更新项目阶段为工作阶段
      await projectApi.updateProject(projectId, {
        phase: "working",
        mainConversation: conversationId,
      });

      // 导航到监控页面，带上 projectId
      navigate("/monitoring", {
        state: { messages, requirements, projectId },
      });
    } catch (error) {
      console.error("Failed to update project:", error);
      antMessage.error("启动项目失败，请重试");
    } finally {
      setIsCreatingProject(false);
    }
  }, [navigate, messages, requirements, conversationId, projectId, isCreatingProject]);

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
        />
      )}
    </div>
  );
}

export default TeamBuildingPage;
