import lodingIcon from "../../../src/assets/loding-icon.png";
// import { LightRays } from "../../components";
import "./ProgressBar.css";

// 进度组件 Props 类型
export interface ProgressBarProps {
  /** 当前进度百分比（0-100），来自 SSE 实时数据 */
  progress?: number;
  /** 执行阶段描述 */
  phase?: string;
  /** 当前正在执行的 Agent 名称 */
  currentAgent?: string;
  /** 当前任务描述 */
  currentTask?: string;
  /** 兼容旧接口：初始进度 @deprecated 使用 progress */
  initialProgress?: number;
  /** 兼容旧接口：完成回调 @deprecated 使用父组件控制 */
  projectDisplay?: () => void;
}

export function ProgressBar({
  progress = 0,
  phase,
  currentAgent,
  currentTask,
  initialProgress,
  projectDisplay,
}: ProgressBarProps) {
  // 兼容旧接口：如果传入了 initialProgress 但没传 progress，使用 initialProgress
  console.log("initialProgress",initialProgress);
  
  const displayProgress = progress > 0 ? progress : (initialProgress ?? 0);
  // 如果使用旧模式（传入了 projectDisplay），当进度达到 100% 时调用
  if (projectDisplay && displayProgress >= 100) {
    projectDisplay();
  }

  // 动态生成进度描述
  const getProgressMessage = () => {
    if (phase) {
      return phase;
    }
    if (displayProgress < 30) {
      return "正在为各 Agent 分派第一轮任务......";
    }
    if (displayProgress < 70) {
      return "正在准备进入协作工作状态......";
    }
    return "AI 团队已准备就绪，即将进入工作界面";
  };
console.log("displayProgress",displayProgress);

  // 获取当前 Agent 显示文本
  const getAgentMessage = () => {
    if (currentAgent) {
      return `当前 Agent: ${currentAgent}`;
    }
    return "";
  };

  // 获取当前任务显示文本
  const getTaskMessage = () => {
    if (currentTask) {
      return currentTask;
    }
    return "";
  };

  return (
    <div className="progress-container">
      <div className="page-mask"></div>
      {/* 圆形进度条 */}
      <div className="circle-progress">
        <div
          className="circle-progress-fill"
          style={{
            background: `conic-gradient(#fff ${displayProgress}%, rgba(255,255,255,0.2) ${displayProgress}%)`,
          }}
        >
          <span className="progress-text">{displayProgress}%</span>
        </div>
      </div>
      <div className="progress-content">
        {/* 显示 SSE 实时进度信息 */}
        <div className="progress-phase">{getProgressMessage()}</div>
        {currentAgent && <div className="progress-agent">{getAgentMessage()}</div>}
        {currentTask && <div className="progress-task">{getTaskMessage()}</div>}
        {/* 如果没有 SSE 数据，显示默认提示 */}
        {!phase && !currentAgent && !currentTask && (
          <>
            <div>正在为各 Agent 分派第一轮任务......</div>
            <div>正在准备进入协作工作状态......</div>
            <div>
              <img src={lodingIcon} alt="" />
              AI 团队已准备就绪，即将进入工作界面
              <img src={lodingIcon} alt="" />
            </div>
          </>
        )}
      </div>
      {/* 线性进度条 */}
      <div className="linear-progress">
        <div
          className="linear-progress-fill"
          style={{ width: `${displayProgress}%` }}
        />
      </div>
    </div>
  );
}

export default ProgressBar;
