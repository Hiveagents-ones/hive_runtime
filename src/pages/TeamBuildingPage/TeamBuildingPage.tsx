import { useState, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { StartProject, StartProjectNot } from "../../components";
import type { Message, Requirement } from "../../components";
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

  // Get data from navigation state
  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };

  // Step state: false = StartProjectNot (推荐), true = StartProject (配置)
  const [showTeamConfig, setShowTeamConfig] = useState(false);

  // Back to home page
  const handleBackToRequirements = useCallback(() => {
    navigate("/", { state: { messages, requirements } });
  }, [navigate, messages, requirements]);

  // Go to team config step
  const handleConfirmRecommendation = useCallback(() => {
    setShowTeamConfig(true);
  }, []);

  // Start project - navigate to monitoring page
  const handleStartProject = useCallback(() => {
    navigate("/monitoring", {
      state: { messages, requirements },
    });
  }, [navigate, messages, requirements]);

  // Back to recommendation step
  const handleBackToRecommendation = useCallback(() => {
    setShowTeamConfig(false);
  }, []);

  return (
    <div className={`team-building-page ${className || ""}`}>
      {showTeamConfig ? (
        <StartProject
          messages={messages}
          requirements={requirements}
          handleConfirmRequirements={handleBackToRecommendation}
          ProgressBarFun={handleStartProject}
        />
      ) : (
        <StartProjectNot
          handleConfirmRequirements={handleBackToRequirements}
          handleConfirmMenu={handleConfirmRecommendation}
        />
      )}
    </div>
  );
}

export default TeamBuildingPage;
