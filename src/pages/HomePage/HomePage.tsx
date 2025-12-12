import { useState, useCallback, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Send } from "lucide-react";
import {
  InteractiveGridPattern,
  MagicCard,
  InteractiveHoverButton,
  RainbowButton,
  RequirementsLayout,
} from "../../components";
import { Button, Upload, Image } from "antd";
import type { GetProp, UploadFile, UploadProps } from "antd";
import { useAppContext } from "../../contexts/AppContext";
import type { Message, Requirement } from "../../components";

type FileType = Parameters<GetProp<UploadProps, "beforeUpload">>[0];
const getBase64 = (file: FileType): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });

import "./HomePage.css";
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

export interface HomePageProps {
  className?: string;
}

/**
 * HomePage - 首页（欢迎 + 需求整理）
 */
export function HomePage({ className }: HomePageProps) {
  const navigate = useNavigate();
  const { setHeaderHidden } = useAppContext();
  const [showRequirements, setShowRequirements] = useState(false);
  const [requirementsVisible, setRequirementsVisible] = useState(false);
  const [isWelcomeFading, setIsWelcomeFading] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [requirements, setRequirements] = useState<Requirement[]>([]);
  const mainContentRef = useRef<HTMLElement>(null);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState("");
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  // 当显示需求时，先隐藏header，等渐隐完成后再显示需求内容
  useEffect(() => {
    if (showRequirements) {
      // 先隐藏header
      setHeaderHidden(true);
      // 等header渐隐完成后（300ms），再显示需求内容
      const timer = setTimeout(() => {
        setRequirementsVisible(true);
      }, 300);
      return () => clearTimeout(timer);
    } else {
      setRequirementsVisible(false);
      setHeaderHidden(false);
    }
  }, [showRequirements, setHeaderHidden]);

  const handlePreview = async (file: UploadFile) => {
    if (!file.url && !file.preview) {
      file.preview = await getBase64(file.originFileObj as FileType);
    }

    setPreviewImage(file.url || (file.preview as string));
    setPreviewOpen(true);
  };

  const handleChange: UploadProps["onChange"] = ({ fileList: newFileList }) =>
    setFileList(newFileList);
  // 组件卸载时恢复header
  useEffect(() => {
    return () => setHeaderHidden(false);
  }, [setHeaderHidden]);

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

    setTimeout(() => {
      setShowRequirements(true);

      setMessages(MOCK_MESSAGES);
      setRequirements(MOCK_REQUIREMENTS);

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
    navigate("/team", {
      state: { messages, requirements },
    });
  }, [navigate, messages, requirements]);

  return (
    <main
      ref={mainContentRef}
      className={`home-page ${
        showRequirements ? "home-page--full-height" : ""
      } ${className || ""}`}
    >
      <InteractiveGridPattern
        width={40}
        height={40}
        squares={[50, 30]}
        className="home-page__grid"
      />

      {/* Welcome Message */}
      {!showRequirements && (
        <div
          className={`welcome-message ${
            isWelcomeFading ? "welcome-message--fading" : ""
          }`}
        >
          <h1 className="welcome-message__greeting">你好，meiko</h1>
          <p className="welcome-message__subtitle">
            今天需要我帮你做点什么吗？
          </p>
        </div>
      )}

      {/* Requirements Layout - 等header渐隐后再渐现 */}
      {showRequirements && (
        <div
          className={`requirements-container ${
            requirementsVisible ? "requirements-container--visible" : ""
          }`}
        >
          <RequirementsLayout messages={messages} requirements={requirements} />
        </div>
      )}

      {/* Confirm Button - appears above input when requirements are shown */}
      {showRequirements && (
        <div
          className={`confirm-button-container ${
            requirementsVisible ? "confirm-button-container--visible" : ""
          }`}
        >
          <InteractiveHoverButton onClick={handleConfirmRequirements}>
            需求确认
          </InteractiveHoverButton>
        </div>
      )}

      {/* Input Area */}
      <div className="input-container">
        {!showRequirements && (
          <div style={{ margin: "15px 60px" }}>
            <Button className="HomePage-button">上传文档</Button>
            <Button className="HomePage-button">读取记忆</Button>
            <Button className="HomePage-button">社区论坛</Button>
            <Button className="HomePage-button">无数据来源</Button>
          </div>
        )}

        {previewImage && (
          <Image
            wrapperStyle={{ display: "none" }}
            preview={{
              visible: previewOpen,
              onVisibleChange: (visible) => setPreviewOpen(visible),
              afterOpenChange: (visible) => !visible && setPreviewImage(""),
            }}
            src={previewImage}
          />
        )}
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
              <Upload
                // action="https://660d2bd96ddfa2943b33731c.mockapi.io/api/upload"
                listType="picture"
                fileList={fileList}
                onPreview={handlePreview}
                onChange={handleChange}
                style={{ border: "none" }}
              >
                <div>
                  <button className="input-card__add-btn">
                    <Plus size={20} />
                  </button>
                </div>
              </Upload>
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
      </div>
    </main>
  );
}

export default HomePage;
