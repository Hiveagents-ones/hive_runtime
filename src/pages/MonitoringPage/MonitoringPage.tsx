import { useState, useCallback, useRef } from "react";
import { ChevronRight, ChevronLeft } from "lucide-react";
import {
  Avatar,
  AnimatedThemeToggler,
  InteractiveGridPattern,
  ProjectMonitoring,
  ProgressBar,
  Dock,
  DockIcon,
} from "../../components";
import "./MonitoringPage.css";

export interface MonitoringPageProps {
  className?: string;
}

/**
 * MonitoringPage - 工作监控页（进度条加载层 + 项目监控）
 */
export function MonitoringPage({ className }: MonitoringPageProps) {
  const mainContentRef = useRef<HTMLElement>(null);

  // Loading state: true = showing progress bar, false = showing monitoring
  const [isLoading, setIsLoading] = useState(true);

  // Handle progress complete - show monitoring
  const handleProgressComplete = useCallback(() => {
    setIsLoading(false);
  }, []);

  return (
    <main
      ref={mainContentRef}
      className={`monitoring-page ${className || ""}`}
    >
      <InteractiveGridPattern
        width={40}
        height={40}
        squares={[50, 30]}
        className="monitoring-page__grid"
      />

      {/* Floating Dock */}
      <Dock
        draggable
        dragConstraints={mainContentRef}
        collapsible
        defaultCollapsed
        collapsedIcon={<Avatar fallback="M" />}
        expandIcon={<ChevronRight size={18} />}
        collapseIcon={<ChevronLeft size={18} />}
        initialPosition={{ x: 20, y: 20 }}
        iconSize={40}
        iconMagnification={52}
        iconDistance={100}
      >
        <DockIcon>
          <Avatar fallback="M" className="dock-avatar" />
        </DockIcon>
        <DockIcon>
          <AnimatedThemeToggler />
        </DockIcon>
      </Dock>

      {/* Loading Progress Bar Overlay */}
      {isLoading && (
        <div className="monitoring-page__loading-overlay">
          <ProgressBar projectDisplay={handleProgressComplete} />
        </div>
      )}

      {/* Project Monitoring Content */}
      {!isLoading && (
        <div className="monitoring-page__content">
          <ProjectMonitoring />
        </div>
      )}
    </main>
  );
}

export default MonitoringPage;
