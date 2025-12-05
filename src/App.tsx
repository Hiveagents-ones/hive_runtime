import { useState, useCallback, useRef, useEffect } from "react";
import {
  Plus,
  Send,
  ChevronRight,
  ChevronLeft,
  FileSearch,
} from "lucide-react";
import {
  Header,
  AnimatedThemeToggler,
  Avatar,
  InteractiveGridPattern,
  MagicCard,
  InteractiveHoverButton,
  RainbowButton,
  ProjectMonitoring,
  StarProject,
  StarProjectNot,
  RequirementsLayout,
  Dock,
  DockIcon,
  ProgressBar,
} from "./components";
import { FilePreviewDemo } from "./pages/FilePreviewDemo";
import type {
  Message,
  Requirement,
} from "./components/RequirementsLayout/RequirementsLayout";
import "./App.css";

// TODO: Replace with actual API call
// Mock data for demonstration
const MOCK_MESSAGES: Message[] = [
  {
    id: "1",
    type: "user",
    content: "我要搭建一个商机库app。包括前端、后端和UI设计。",
  },
  {
    id: "2",
    type: "assistant",
    content:
      "好的，我了解了。您的具体需求是什么？我将为您整理后显示在右侧窗口。",
  },
  { id: "3", type: "user", content: "我要极简风格。主题颜色是黑白灰。" },
  {
    id: "4",
    type: "assistant",
    content: "好的！我已知晓您的需求。正在将您的需求添加进需求列表中。",
  },
  {
    id: "5",
    type: "user",
    content: "我还需要一个用户管理系统，可以进行用户的增删改查操作。",
  },
  {
    id: "6",
    type: "assistant",
    content:
      "明白了，我已经记录下您的用户管理系统需求。请问还有其他功能需要添加吗？",
  },
  { id: "7", type: "user", content: "需要数据导出功能，支持Excel和PDF格式。" },
  {
    id: "8",
    type: "assistant",
    content:
      "好的，数据导出功能已添加到需求列表。我会确保支持Excel和PDF两种格式。",
  },
  {
    id: "9",
    type: "user",
    content: "还要有权限管理，不同角色看到不同的数据。",
  },
  {
    id: "10",
    type: "assistant",
    content: "权限管理功能已记录。我会设计一套基于角色的访问控制系统（RBAC）。",
  },
  { id: "11", type: "user", content: "最后需要一个数据统计仪表盘。" },
  {
    id: "12",
    type: "assistant",
    content:
      "数据统计仪表盘已添加。所有需求已整理完毕，请查看右侧需求列表确认。",
  },
];

const MOCK_REQUIREMENTS: Requirement[] = [
  {
    id: "1",
    content: "用户需要搭建一款商机库app。",
    type: "需求",
    deliveryStandards: [
      "完整的商机管理功能",
      "支持商机创建、编辑、删除",
      "商机数据可视化展示",
    ],
  },
  {
    id: "2",
    content: "用户需要的风格样式为极简风格。",
    type: "需求",
    deliveryStandards: ["简洁的UI设计", "减少视觉噪音", "清晰的信息层级"],
  },
  {
    id: "3",
    content: "用户需要前端、后端以及UI设计。",
    type: "需求",
    deliveryStandards: ["React前端框架", "Node.js后端服务", "Figma UI设计稿"],
  },
  {
    id: "4",
    content: "用户需要用户管理系统。",
    type: "需求",
    deliveryStandards: ["用户增删改查功能", "用户信息管理", "用户状态管理"],
  },
  {
    id: "5",
    content: "用户需要数据导出功能。",
    type: "需求",
    deliveryStandards: [
      "支持Excel格式导出",
      "支持PDF格式导出",
      "自定义导出字段",
    ],
  },
  {
    id: "6",
    content: "用户需要权限管理系统。",
    type: "需求",
    deliveryStandards: [
      "基于角色的访问控制（RBAC）",
      "数据级别权限控制",
      "操作日志记录",
    ],
  },
  {
    id: "7",
    content: "用户需要数据统计仪表盘。",
    type: "需求",
    deliveryStandards: ["关键指标展示", "数据趋势图表", "自定义时间范围筛选"],
  },
  {
    id: "8",
    content: "用户希望系统具有良好的性能表现。",
    type: "需求",
    deliveryStandards: [
      "页面加载时间小于2秒",
      "支持大数据量分页加载",
      "前端资源优化",
    ],
  },
];

function App() {
  const [showRequirements, setShowRequirements] = useState(false);
  const [showProjectMonitoring, setShowProjectMonitoring] = useState(false);
  const [isWelcomeFading, setIsWelcomeFading] = useState(false);
  const [startProject, setStartProject] = useState(false);
  const [startProjectNot, setStartProjectNot] = useState(false);
  const [progrBar, setProgrBar] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [requirements, setRequirements] = useState<Requirement[]>([]);
  const [showFilePreviewDemo, setShowFilePreviewDemo] = useState(false);
  const mainContentRef = useRef<HTMLElement>(null);

  // TODO: Replace with actual API call

  // 项目监控页显示
  const projectDisplay = () => {
    setShowProjectMonitoring(true);
    setProgrBar(false);
    setShowRequirements(false);
  };

  const handleSendMessage = useCallback(async () => {
    if (!inputValue.trim()) return;

    // Start fade-out animation
    setIsWelcomeFading(true);

    // Add user message
    const userMessage: Message = {
      id: Date.now().toString(),
      type: "user",
      content: inputValue,
    };
    setMessages((prev) => [...prev, userMessage]);
    setInputValue("");

    // After fade-out animation, show requirements layout
    setTimeout(() => {
      setShowRequirements(true);

      // TODO: Call API to get formatted requirements
      // Simulating API response with mock data
      setMessages(MOCK_MESSAGES);
      setRequirements(MOCK_REQUIREMENTS);

      // Add assistant response
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        type: "assistant",
        content:
          "好的，我了解了。您的具体需求是什么？我将为您整理后显示在右侧窗口。",
      };
      setMessages((prev) => [...prev, assistantMessage]);
    }, 300);
  }, [inputValue]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSendMessage();
      }
    },
    [handleSendMessage]
  );

  const handleConfirmRequirements = useCallback(() => {
    setStartProject(false);
    setStartProjectNot(false);
  }, [requirements]);
  const ProgressBarFun = useCallback(() => {
    setProgrBar(true);
    setStartProject(false);
    setStartProjectNot(false);
  }, []);

  const handleConfirmMenu = useCallback(() => {
    setStartProjectNot(true);
  }, [requirements]);

  if (showFilePreviewDemo) {
    return <FilePreviewDemo onBack={() => setShowFilePreviewDemo(false)} />;
  }

  return (
    <div className="app">
      <Header
        onLogoClick={() => console.log("Logo clicked")}
        hidden={showRequirements}
        right={
          <>
            <button
              className="demo-link-btn"
              onClick={() => setShowFilePreviewDemo(true)}
              title="文件预览演示"
            >
              <FileSearch size={20} />
            </button>
            <AnimatedThemeToggler />
            <Avatar
              fallback="Meiko"
              onClick={() => console.log("Avatar clicked")}
            />
          </>
        }
      />

      {/* {startProject ?  <StarProject
              messages={messages}
              requirements={requirements}
              handleConfirmRequirements={handleConfirmRequirements}
            />  :<main ref={mainContentRef} className="main-content">
             */}
      {startProject ? (
        startProjectNot ? (
          <StarProject
            messages={messages}
            requirements={requirements}
            ProgressBarFun={ProgressBarFun}
            handleConfirmRequirements={handleConfirmRequirements}
          />
        ) : (
          <StarProjectNot
            handleConfirmRequirements={handleConfirmRequirements}
            handleConfirmMenu={handleConfirmMenu}
          />
        )
      ) : progrBar ? (
        <ProgressBar projectDisplay={projectDisplay} />
      ) : (
        <main ref={mainContentRef} className="main-content">
          {showRequirements && (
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
          )}

          <InteractiveGridPattern
            width={40}
            height={40}
            squares={[50, 30]}
            className="main-content-grid"
          />
          {/* 项目监控 */}
          {showProjectMonitoring && (
            <div className="requirements-container">
              <ProjectMonitoring
                messages={messages}
                requirements={requirements}
              />
            </div>
          )}
          
           {!showRequirements && (
          <div
            className={`welcome-message ${isWelcomeFading ? 'welcome-message--fading' : ''}`}
          >
            <h1 className="welcome-message__greeting">你好，meiko</h1>
            <p className="welcome-message__subtitle">今天需要我帮你做点什么吗？</p>
          </div>
        )}

        {/* Requirements Layout */}
        {showRequirements && (
          <div className="requirements-container">
            <RequirementsLayout
              messages={messages}
              requirements={requirements}
            />
          </div>
        )}

        {/* Confirm Button - appears above input when requirements are shown */}
        {showRequirements && (
          <div className="confirm-button-container">
            <InteractiveHoverButton onClick={()=>setStartProject(true)}>
              需求确认
            </InteractiveHoverButton>
          </div>
        )}

        {/* Input Area */}
      {  showProjectMonitoring ? "":  <div className="input-container">
          <MagicCard
            className="input-card"
            gradientSize={300}
            gradientColor="#37D4CF"
            gradientOpacity={0.15}
            gradientFrom="#14C9C9"
            gradientTo="#5EDFD6"
          >
            <div className="input-card__content">
              <textarea
                className="input-card__input"
                placeholder="请输入内容..."
                rows={1}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
              />
              <div className="input-card__actions">
                <button className="input-card__add-btn">
                  <Plus size={20} />
                </button>
                <div className="input-card__dots">
                  <span className="dot" />
                  <span className="dot" />
                  <span className="dot" />
                </div>
                <RainbowButton
                  className="input-card__submit-btn"
                  onClick={handleSendMessage}
                >
                  send
                  <Send size={16} />
                </RainbowButton>
              </div>
            </div>
          </MagicCard>
        </div>}
        </main>
      )}
    </div>
  );
}

export default App;
