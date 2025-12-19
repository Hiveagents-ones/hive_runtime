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
import { Button, Upload, Image, Card, Typography, Popover } from "antd";
import type { GetProp, UploadFile, UploadProps } from "antd";
import { useAppContext } from "../../contexts/AppContext";
import type { Message, Requirement } from "../../components";
import { conversationApi, requirementApi } from "@/api";
import { FilePdfOutlined, FileTextOutlined } from "@ant-design/icons";
import fiveIcon from "../../assets/five-icon.png";
type FileType = Parameters<GetProp<UploadProps, "beforeUpload">>[0];
const getBase64 = (file: FileType): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });

import "./HomePage.css";
const { Text, Link } = Typography;
// 默认会话ID（用于加载已有数据）
const DEFAULT_CONVERSATION_ID = 5;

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
  const [_loading, setLoading] = useState(false);
  const mainContentRef = useRef<HTMLElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState("");
  const [fileList, setFileList] = useState<UploadFile[]>([]);

  const getContent = (param: string) => {
    return (
      <div>
        <div className="agent-content">
          {" "}
          <img
            style={{ height: "50px", width: "50px" }}
            src="http://192.168.110.228:8000/static/avatars/Frame_1.png"
            // className="avatar__image"
          />{" "}
          <span>@作者id</span>
        </div>
        <p className="agent-content-one">该智能体团队能完成哪些任务？</p>
        <p className="title-home">
          团建策划智能体团队是一支由多个专业 AI Agent
          组成的协作团队，能够从用户的一句话需求出发，自动完成团建活动的整体策划与执行支持。它可以通过对话澄清活动目标与约束条件，拆解任务并分配给不同职能的智能体，协同完成主题创意、活动流程设计、文案输出、物料设计、供应商匹配、报价核算与下单生产等工作；在关键节点主动与用户确认方案与费用，并最终交付完整的团建策划方案以及线下寄送的活动物料，实现从“想法”到“落地执行”的一站式团建策划体验。
        </p>
        <div>
          <p className="home-review">预览:</p>
          <div style={{ textAlign: "center" }}>
            <Image
              preview={true}
              width={344}
              height={221}
              src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png"
            />
            <p className="Image-review">更多内容 →</p>
            {/* <PDFViewer /> */}
          </div>
        </div>
      </div>
    );
  };

  // 定义文件类型与图标映射
  const fileIconMap: Record<string, React.ReactNode> = {
    pdf: (
      <FilePdfOutlined
        style={{ color: "#d9363e", height: "40px", fontSize: "40px" }}
      />
    ),
    csv: (
      <FileTextOutlined
        style={{ color: "#00b42a", height: "40px", fontSize: "40px" }}
      />
    ),
    zip: (
      <FileTextOutlined
        style={{ color: "#86909c", height: "40px", fontSize: "40px" }}
      />
    ),
    // 可扩展其他文件类型
  };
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

    // 从 API 加载真实数据
    setLoading(true);
    try {
      // 获取会话详情（包含消息）和需求列表
      const [conversationData, requirementsData] = await Promise.all([
        conversationApi.getConversation(DEFAULT_CONVERSATION_ID),
        requirementApi.getRequirements({
          conversation: DEFAULT_CONVERSATION_ID,
        }),
      ]);

      // 转换消息格式
      const apiMessages: Message[] = conversationData.messages.map((msg) => ({
        id: msg.id.toString(),
        type: msg.type as "user" | "assistant",
        content: msg.content,
      }));

      // 转换需求格式
      const apiRequirements: Requirement[] = requirementsData.map((req) => ({
        id: req.id.toString(),
        content: req.content,
        type: req.type === "requirement" ? "需求" : "交付标准",
        deliveryStandards: req.deliveryStandards.map((ds) => ds.content),
      }));

      setTimeout(() => {
        setShowRequirements(true);
        setMessages(apiMessages);
        setRequirements(apiRequirements);
      }, 300);
    } catch (err) {
      console.error("Failed to fetch conversation data:", err);
      // 显示错误提示消息
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        type: "assistant",
        content: "抱歉，加载数据时出现错误，请稍后重试。",
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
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

  //删除上传的文件
  const handleRemove = (file: UploadFile) => {
    setFileList(fileList.filter((item) => item.uid !== file.uid));
  };
  // 自定义文件列表项渲染
  const renderFileItem = (file: UploadFile) => {
    // 获取文件后缀名
    const fileType = file.name?.split(".").pop()?.toLowerCase() || "";
    // 匹配对应图标，无匹配则用默认文本图标
    const fileIcon = fileIconMap[fileType] || (
      <FileTextOutlined style={{ fontSize: "40px" }} />
    );

    return (
      <div className="file-item">
        <div className="file-icon">{fileIcon}</div>
        <div className="file-info">
          <div className="file-name">{file.name}</div>
          {/* <div className="file-size">{file.size && `${(file.size / 1024 / 1024).toFixed(1)}MB`}</div> */}
          <div className="file-status">
            {file.status === "uploading" &&
              file.percent &&
              `${file.percent}% uploaded`}
            {file.status === "error" ? (
              <span className="error-text">Upload failed, try again</span>
            ) : (
              <div className="file-size">
                {file.size && `${(file.size / 1024 / 1024).toFixed(1)}MB`}
              </div>
            )}
          </div>
        </div>

        <div className="file-close" onClick={() => handleRemove(file)}>
          ×
        </div>
      </div>
    );
  };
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
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <MagicCard
            className="input-card"
            gradientSize={300}
            gradientColor="#37D4CF"
            gradientOpacity={0.15}
            gradientFrom="#14C9C9"
            gradientTo="#5EDFD6"
          >
            <div className="input-card__content">
              <div className="file-list-container">
                {fileList.map((file) => (
                  <div
                    key={file.uid}
                    className={`file-card ${
                      file.status === "error" ? "error-card" : ""
                    }`}
                  >
                    {renderFileItem(file)}
                  </div>
                ))}
              </div>
              {fileList.length > 0 && <div className="transverse-line"></div>}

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
                  showUploadList={false}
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

          <MagicCard
            className="agent-input-card"
            gradientColor="#37D4CF"
            gradientOpacity={0.15}
            gradientFrom="#14C9C9"
            gradientTo="#5EDFD6"
          >
            <Card className="agent-group-card">
              <div className="icon-group">
                <img src={fiveIcon} className="agent-icon" />
              </div>

              <Text className="group-name">Agent Group name</Text>
              <Popover
                placement="leftTop"
                title={
                  <div
                    style={{
                      marginLeft: "20px",
                      color: "var(--color-brand-primary-dark)",
                      fontSize: "26px",
                      textAlign: "center",
                    }}
                  >
                    团建策划智能体团队
                  </div>
                }
                content={getContent("text")}
                overlayInnerStyle={{
                  padding: "20px 0 0 0",
                  backgroundColor: "var(--color-bg-card)",
                }}
                trigger="click"
                styles={{
                  root: {
                    width: "754px",
                    height: "657px",
                  },
                }}
              >
                <Link className="learn-more" href="#">
                  Learn More →
                </Link>
              </Popover>
            </Card>
          </MagicCard>
        </div>
      </div>
    </main>
  );
}

export default HomePage;
