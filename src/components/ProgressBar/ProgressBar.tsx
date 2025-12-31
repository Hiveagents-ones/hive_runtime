import { useState, useEffect, useRef } from "react";
import lodingIcon from "../../../src/assets/loding-icon.png";
// import { LightRays } from "../../components";
import "./ProgressBar.css";

// 进度组件 Props 类型
export interface ProgressBarProps {
  initialProgress?: number; // 初始进度（默认0）
  duration?: number; // 自动增长的持续时间（毫秒，默认2000）
  projectDisplay: () => void;
}

export function ProgressBar({
  initialProgress = 0,
  duration = 2000,
  projectDisplay,
}: ProgressBarProps) {
  const [progress, setProgress] = useState<number>(initialProgress);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 模拟后端接口请求（实际项目替换为真实接口）
  const fetchData = async () => {
    try {
      // 模拟接口延迟（实际项目用 axios/fetch 调用真实接口）
      await new Promise((resolve) => setTimeout(resolve, duration));
      // 接口返回成功后，进度直接到100%
      setProgress(100);
      projectDisplay();
    } catch (error) {
      console.error("接口请求失败:", error);
    }
  };

  // 自动增长进度（模拟加载中）
  useEffect(() => {
    // 启动自动增长（从 initialProgress 到 90% 左右，留10%等接口返回）
    let current = initialProgress;
    const step = (90 - initialProgress) / (duration / 50); // 每50ms更新一次
    timerRef.current = setInterval(() => {
      current += step;
      if (current < 90) {
        setProgress(Math.round(current));
      }
    }, 50);

    // 调用接口
    fetchData();

    // 组件卸载时清除定时器
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [initialProgress, duration, projectDisplay]);

  return (
    <div className="progress-container">
      <div className="page-mask"></div>
      {/* <div className="relative h-[400px] w-full overflow-hidden rounded-xl border">
        <LightRays />
      </div> */}
      {/* 圆形进度条 */}
      <div className="circle-progress">
        <div
          className="circle-progress-fill"
          style={{
            background: `conic-gradient(#fff ${progress}%, rgba(255,255,255,0.2) ${progress}%)`,
          }}
        >
          <span className="progress-text">{progress}%</span>
        </div>
      </div>
      <div className="progress-content">
        <div>正在为各 Agent 分派第一轮任务......</div>
        <div>正在准备进入协作工作状态......</div>
        <div>
          <img src={lodingIcon} />
          AI 团队已准备就绪，即将进入工作界面
          <img src={lodingIcon} />
        </div>
      </div>
      {/* 线性进度条 */}
      <div className="linear-progress">
        <div
          className="linear-progress-fill"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}

export default ProgressBar;
