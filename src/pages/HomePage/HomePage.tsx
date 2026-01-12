import { useState, useCallback, useRef, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Plus, Send, Brain, Loader2, MessageSquarePlus } from "lucide-react";
import {
  MagicCard,
  InteractiveHoverButton,
  RainbowButton,
  RequirementsLayout,
  HeaderSearch,
  HeaderDock,
} from "../../components";
import { BorderBeam } from "@/components/ui/border-beam";
import {
  Button,
  Upload,
  Image,
  Card,
  Typography,
  Popover,
  message as antMessage,
} from "antd";
import type { GetProp, UploadFile, UploadProps } from "antd";
import { useAppContext } from "../../contexts/AppContext";
import type { Message, Requirement } from "../../components";
import { conversationApi } from "@/api";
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

// 四个按钮对应的对话配置（硬编码）
const CONVERSATION_CONFIG = {
  upload_doc: {
    id: 1,
    label: "上传文档",
    firstMessage:
      "你好，我们公司要组建一次团建，详细资料已上传。请你定制蛋糕名牌，联系旅行社，出具完整规划方案以及真实报价。",
  },
  memory: {
    id: 2,
    label: "读取记忆",
    firstMessage:
      "你好，请参照去年的团建方案帮我出具今年的团建方案。时间改为10月底，地点改为阳澄湖，去吃螃蟹。经费扩增至2.5w。其余需求保持不变。",
  },
  community: {
    id: 3,
    label: "社区论坛",
    firstMessage:
      "你好，请你从社区中查找有关团建方案的信息。我们公司要组建一次团建，去崇明岛。",
  },
  no_data: {
    id: 4,
    label: "无数据来源",
    firstMessage:
      "你好，我是我们公司的行政部门，临近年底，我们需要组建一场年会作为团建。大概有50人参与团建，预算在1.5-w2w左右。基本节目包括前往崇明岛露营烧烤+k歌+户外台球。上海市区出发。晚宴需要定制名牌，定制公司蛋糕。需要你定制蛋糕名牌，联系旅行社，出具完整规划方案以及真实报价。",
  },
} as const;

type ConversationType = keyof typeof CONVERSATION_CONFIG;

// 上传文档模式的假文件列表
const MOCK_FILES: UploadFile[] = [
  {
    uid: "mock-1",
    name: "公司组织架构.pdf",
    status: "done",
    size: 2.5 * 1024 * 1024, // 2.5MB
  },
  {
    uid: "mock-2",
    name: "2024年团建活动预算书.pdf",
    status: "done",
    size: 1.8 * 1024 * 1024, // 1.8MB
  },
  {
    uid: "mock-3",
    name: "员工名单.csv",
    status: "done",
    size: 0.5 * 1024 * 1024, // 0.5MB
  },
  {
    uid: "mock-4",
    name: "往期团建方案汇总.zip",
    status: "done",
    size: 15 * 1024 * 1024, // 15MB
  },
];

// 记忆项类型
interface MemoryItem {
  id: string;
  title: string;
  date: string;
}

// 获取去年同一天的日期字符串
const getLastYearSameDay = (): string => {
  const today = new Date();
  const lastYear = new Date(today);
  lastYear.setFullYear(today.getFullYear() - 1);
  return lastYear.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
};

// 读取记忆模式的假记忆列表
const MOCK_MEMORIES: MemoryItem[] = [
  {
    id: "memory-1",
    title: "Memory",
    date: getLastYearSameDay(),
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
  const location = useLocation();
  const routeState = location.state || {};
  const routeMessages = routeState.messages || [];
  const routeRequirements = routeState.requirements || [];

  const { setHeaderHidden } = useAppContext();
  const [showRequirements, setShowRequirements] = useState(false);
  const [requirementsVisible, setRequirementsVisible] = useState(false);
  const [isWelcomeFading, setIsWelcomeFading] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [requirements, setRequirements] = useState<Requirement[]>([]);
  const [_loading, setLoading] = useState(false);
  // 当前对话 ID（实时对话模式）
  const [conversationId, setConversationId] = useState<number | null>(null);
  // 发送消息中状态
  const [isSending, setIsSending] = useState(false);
  // 正在流式传输的需求索引
  const [streamingRequirementIndex, setStreamingRequirementIndex] = useState<
    number | null
  >(null);
  // 存储正在流式传输的需求的原始 JSON 内容
  const streamingRequirementJsonRef = useRef<Map<number, string>>(new Map());
  const mainContentRef = useRef<HTMLElement>(null);
  const inputContainerRef = useRef<HTMLDivElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState("");
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  // 当前选中的对话类型（点击按钮后设置）
  const [_selectedConversationType, setSelectedConversationType] =
    useState<ConversationType | null>(null);
  void _selectedConversationType; // Reserved for future use
  // 控制输入框内容淡入淡出动画
  const [isContentFading, setIsContentFading] = useState(false);
  // 是否显示 Agent Group（用于动画控制）
  const [showAgentGroup, setShowAgentGroup] = useState(false);
  // Agent Group 淡出动画状态
  const [isGroupFading, setIsGroupFading] = useState(false);
  // 记忆列表状态（读取记忆模式时显示）
  const [memoryList, setMemoryList] = useState<MemoryItem[]>([]);

  const getContent = () => {
    return (
      <div>
        <div className="agent-content">
          <img
            style={{ height: "50px", width: "50px" }}
            src="https://d26rgfbarpilag.cloudfront.net/avatars/Frame_1.png"
            // className="avatar__image"
          />{" "}
          <span
            style={{
              height: "45px",
              width: "90px",
              lineHeight: "45px",
              backgroundColor: "var(--color-brand-primary-lightest)",
              textAlign: "center",
              borderRadius: "10px",
              color: "var(--color-brand-primary-dark)",
            }}
          >
            @作者id
          </span>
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
  // 监听路由传参，同步到组件状态
  useEffect(() => {
    // 仅在路由传参有数据时更新，避免覆盖原有状态
    if (routeMessages.length === 0 || !routeMessages) {
      setShowRequirements(false);
    } else {
      setShowRequirements(true);
      if (routeMessages.length > 0) {
        setMessages(routeMessages);
        // setMessages((prev) => [...prev, ...routeMessages]); // 合并数据，也可直接替换为 setMessages(routeMessages)
      }
      if (routeRequirements.length > 0) {
        setRequirements(routeRequirements);
        // setRequirements((prev) => [...prev, ...routeRequirements]); // 合并数据，也可直接替换为 setRequirements(routeRequirements)
      }
    }
  }, [routeMessages, routeRequirements]); // 依赖路由传参，确保参数变化时重新执行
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

  // 监听输入框容器高度变化，动态更新 CSS 变量
  useEffect(() => {
    const inputContainer = inputContainerRef.current;
    const mainContent = mainContentRef.current;
    if (!inputContainer || !mainContent) return;

    const updateHeight = () => {
      const height = inputContainer.offsetHeight + 24; // 加上底部间距
      mainContent.style.setProperty("--input-container-height", `${height}px`);
    };

    // 初始化
    updateHeight();

    // 监听高度变化
    const resizeObserver = new ResizeObserver(updateHeight);
    resizeObserver.observe(inputContainer);

    return () => resizeObserver.disconnect();
  }, []);

  // 按钮点击处理：填充输入框并记录对话类型（带动画）
  const handleButtonClick = useCallback(
    (type: ConversationType) => {
      const config = CONVERSATION_CONFIG[type];
      const willShowGroup = type === "community";
      const currentShowGroup = showAgentGroup;
      // 根据模式决定是否显示假文件
      const newFileList = type === "upload_doc" ? MOCK_FILES : [];
      // 根据模式决定是否显示记忆列表
      const newMemoryList = type === "memory" ? MOCK_MEMORIES : [];

      // 如果 group 显示状态会变化，执行动画
      if (willShowGroup !== currentShowGroup) {
        // 1. 先淡出内容和 group（如果有）
        setIsContentFading(true);
        if (currentShowGroup) {
          setIsGroupFading(true);
        }

        // 2. 等淡出完成后，更新状态（触发宽度变化）
        setTimeout(() => {
          setInputValue(config.firstMessage);
          setSelectedConversationType(type);
          setShowAgentGroup(willShowGroup);
          setIsGroupFading(false);
          // 更新文件列表：上传文档模式显示假文件，其他模式清除
          setFileList(newFileList);
          // 更新记忆列表：读取记忆模式显示记忆卡片，其他模式清除
          setMemoryList(newMemoryList);

          // 3. 等宽度变化完成后，淡入内容
          setTimeout(() => {
            setIsContentFading(false);
          }, 400); // 等待宽度变化动画
        }, 200); // 等待淡出动画
      } else {
        // group 状态不变，直接更新
        setInputValue(config.firstMessage);
        setSelectedConversationType(type);
        // 更新文件列表：上传文档模式显示假文件，其他模式清除
        setFileList(newFileList);
        // 更新记忆列表：读取记忆模式显示记忆卡片，其他模式清除
        setMemoryList(newMemoryList);
      }
    },
    [showAgentGroup]
  );

  // 流式响应内容引用（用于实时更新）
  const streamingContentRef = useRef<string>("");

  // 实时清理流式内容，过滤掉 JSON 和内部标记
  const cleanStreamingContent = (content: string): string => {
    let cleaned = content;
    // 移除内部标记标题
    cleaned = cleaned.replace(/#{1,3}\s*第[一二]部分[：:]\s*对话内容\s*/g, "");
    cleaned = cleaned.replace(
      /#{1,3}\s*第[一二]部分[：:]\s*需求\s*JSON[\s\S]*/gi,
      ""
    );
    cleaned = cleaned.replace(/#{1,3}\s*对话内容\s*\n?/g, "");
    cleaned = cleaned.replace(/#{1,3}\s*需求\s*JSON[\s\S]*/gi, "");
    // 移除 JSON 代码块（包括不完整的）
    cleaned = cleaned.replace(/```json[\s\S]*?```/g, "");
    cleaned = cleaned.replace(/```json[\s\S]*/g, ""); // 不完整的 JSON 块
    cleaned = cleaned.replace(/```\s*\{[\s\S]*?```/g, "");
    cleaned = cleaned.replace(/```\s*\{[\s\S]*/g, ""); // 不完整的代码块
    return cleaned.trim();
  };

  const handleSendMessage = useCallback(async () => {
    if (!inputValue.trim() || isSending) return;

    const messageContent = inputValue.trim();

    setIsSending(true);
    streamingContentRef.current = "";

    if (messages.length === 0) {
      setIsWelcomeFading(true);
      setTimeout(() => {
        setShowRequirements(true);
      }, 300);
    }

    const tempUserMessage: Message = {
      id: `temp-user-${Date.now()}`,
      type: "user",
      content: messageContent,
    };
    // Add placeholder for streaming assistant message
    const tempAssistantMessage: Message = {
      id: `temp-assistant-${Date.now()}`,
      type: "assistant",
      content: "",
    };
    setMessages((prev) => [...prev, tempUserMessage, tempAssistantMessage]);
    setInputValue("");
    // 重置文件和记忆列表
    setFileList([]);
    setMemoryList([]);
    setSelectedConversationType(null);

    setLoading(true);
    try {
      let currentConversationId = conversationId;

      // 如果没有对话，先创建一个（不关联 Project，等需求确认后再创建 Project）
      if (!currentConversationId) {
        const newConversation = await conversationApi.createConversation({
          // 不传 projectId，后续需求确认后再创建 Project 并关联
          title: messageContent.slice(0, 50), // 使用消息前50字作为标题
        });
        currentConversationId = newConversation.id;
        setConversationId(currentConversationId);
      }

      // 辅助函数：从原始 JSON 字符串中解析需求数据
      const parseRequirementFromJson = (
        rawJson: string
      ): { content: string; type: string; deliveryStandards: string[] } => {
        // 尝试提取 content 字段
        let content = "";
        const contentMatch = rawJson.match(
          /"content"\s*:\s*"((?:[^"\\]|\\.)*)"/
        );
        if (contentMatch) {
          content = contentMatch[1]
            .replace(/\\"/g, '"')
            .replace(/\\n/g, "\n")
            .replace(/\\\\/g, "\\");
        }

        // 尝试提取 type 字段
        let type = "requirement";
        const typeMatch = rawJson.match(/"type"\s*:\s*"([^"]*)"/);
        if (typeMatch) {
          type = typeMatch[1];
        }

        // 尝试提取 delivery_standards 数组
        const deliveryStandards: string[] = [];
        const dsMatch = rawJson.match(
          /"delivery_standards"\s*:\s*\[([\s\S]*?)(?:\]|$)/
        );
        if (dsMatch) {
          const dsContent = dsMatch[1];
          // 匹配所有完整的字符串
          const stringMatches = dsContent.matchAll(/"((?:[^"\\]|\\.)*)"/g);
          for (const match of stringMatches) {
            deliveryStandards.push(
              match[1]
                .replace(/\\"/g, '"')
                .replace(/\\n/g, "\n")
                .replace(/\\\\/g, "\\")
            );
          }
        }

        return { content, type, deliveryStandards };
      };

      // 调用流式 chat API
      await conversationApi.chatStream(currentConversationId, messageContent, {
        onToken: (token) => {
          // 累积原始 token
          streamingContentRef.current += token;
          // 实时清理并显示（过滤掉 JSON 和内部标记）
          const cleanedContent = cleanStreamingContent(
            streamingContentRef.current
          );
          // 更新流式消息内容 - 创建新对象以触发 React 重新渲染
          setMessages((prev) => {
            return prev.map((msg) =>
              msg.id === tempAssistantMessage.id
                ? { ...msg, content: cleanedContent }
                : msg
            );
          });
        },
        onRequirementStart: (data) => {
          console.log("data", data);

          // 新需求开始 - 创建一个空的流式需求
          // const newReq: Requirement = {
          //   id: `streaming-${Date.now()}-${data.index}`,
          //   content: "",
          //   type: "需求",
          //   deliveryStandards: [],
          //   isStreaming: true,
          //   rawJson: "",
          // };
          // streamingRequirementJsonRef.current.set(data.index, "");
          // setStreamingRequirementIndex(data.index);
          // setRequirements((prev) => [...prev, newReq]);
        },
        onRequirementToken: (data) => {
          // 流式 token - 追加到原始 JSON 并更新解析后的内容
          const currentJson =
            streamingRequirementJsonRef.current.get(data.index) || "";
          const newJson = currentJson + data.content;
          streamingRequirementJsonRef.current.set(data.index, newJson);

          // 解析当前 JSON 内容
          const parsed = parseRequirementFromJson(newJson);

          // 更新需求
          setRequirements((prev) => {
            return prev.map((req) => {
              if (req.id.endsWith(`-${data.index}`) && req.isStreaming) {
                return {
                  ...req,
                  content: parsed.content,
                  type: parsed.type === "requirement" ? "需求" : "交付标准",
                  deliveryStandards: parsed.deliveryStandards,
                  rawJson: newJson,
                };
              }
              return req;
            });
          });
        },
        onRequirementEnd: (data) => {
          // 需求流式传输完成 - 标记为非流式
          setRequirements((prev) => {
            return prev.map((req) => {
              if (req.id.endsWith(`-${data.index}`) && req.isStreaming) {
                return {
                  ...req,
                  isStreaming: false,
                };
              }
              return req;
            });
          });
          streamingRequirementJsonRef.current.delete(data.index);
          setStreamingRequirementIndex(null);
        },
        onRequirement: (data) => {
          // 单个需求事件（旧版兼容） - 逐条动态添加到需求列表
          const newReq: Requirement = {
            id: `streaming-${Date.now()}-${data.index}`,
            content: data.requirement.content,
            type: data.requirement.type === "requirement" ? "需求" : "交付标准",
            deliveryStandards: data.requirement.deliveryStandards || [],
          };
          setRequirements((prev) => {
            // 检查是否已存在相同 index 的需求（避免重复）
            const exists = prev.some((r) => r.id.endsWith(`-${data.index}`));
            if (exists) {
              return prev;
            }
            return [...prev, newReq];
          });
        },
        onRequirements: (data) => {
          // 批量需求事件（兼容旧逻辑）
          if (data.requirements && data.requirements.length > 0) {
            const formattedRequirements: Requirement[] = data.requirements.map(
              (req, idx) => ({
                id: `streaming-${Date.now()}-${idx}`,
                content: req.content,
                type: req.type === "requirement" ? "需求" : "交付标准",
                deliveryStandards: req.deliveryStandards || [],
              })
            );
            setRequirements(formattedRequirements);
          }
        },
        onDone: (data) => {
          // 转换消息格式
          const userMsg: Message = {
            id: data.userMessage.id.toString(),
            type: "user",
            content: data.userMessage.content,
          };
          const assistantMsg: Message = {
            id: data.assistantMessage.id.toString(),
            type: "assistant",
            content: data.assistantMessage.content,
          };

          // 更新消息列表（替换临时消息）
          setMessages((prev) => {
            // 移除临时消息
            const filtered = prev.filter(
              (m) =>
                m.id !== tempUserMessage.id && m.id !== tempAssistantMessage.id
            );
            return [...filtered, userMsg, assistantMsg];
          });

          // 合并需求列表
          const newRequirements = data.requirementsCreated || [];

          if (newRequirements.length > 0) {
            // 转换需求格式并合并
            const formattedRequirements: Requirement[] = newRequirements.map(
              (req) => ({
                id: req.id.toString(),
                content: req.content,
                type: req.type === "requirement" ? "需求" : "交付标准",
                deliveryStandards:
                  req.deliveryStandards?.map((ds) =>
                    typeof ds === "string" ? ds : ds.content
                  ) || [],
              })
            );

            setRequirements((prev) => {
              // 按 ID 去重，新的覆盖旧的
              const map = new Map(prev.map((r) => [r.id, r]));
              formattedRequirements.forEach((r) => map.set(r.id, r));
              return Array.from(map.values());
            });
          }

          setLoading(false);
          setIsSending(false);
        },
        onError: (error) => {
          console.error("Stream error:", error);
          antMessage.error("发送消息失败，请稍后重试");
          // 更新流式消息为错误提示 - 创建新对象以触发 React 重新渲染
          setMessages((prev) => {
            return prev.map((msg) =>
              msg.id === tempAssistantMessage.id
                ? { ...msg, content: "抱歉，发送消息时出现错误，请稍后重试。" }
                : msg
            );
          });
          setLoading(false);
          setIsSending(false);
        },
      });
    } catch (err) {
      console.error("Failed to send message:", err);
      antMessage.error("发送消息失败，请稍后重试");
      // 显示错误提示消息 - 创建新对象以触发 React 重新渲染
      setMessages((prev) => {
        return prev.map((msg) =>
          msg.id.startsWith("temp-assistant-")
            ? { ...msg, content: "抱歉，发送消息时出现错误，请稍后重试。" }
            : msg
        );
      });
      setLoading(false);
      setIsSending(false);
    }
  }, [
    inputValue,
    isSending,
    messages.length,
    conversationId,
    showRequirements,
  ]);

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
      state: { messages, requirements, conversationId },
    });
  }, [navigate, messages, requirements, conversationId]);

  // 新建对话
  const handleNewConversation = useCallback(() => {
    // 重置所有对话相关状态
    setConversationId(null);
    setMessages([]);
    setRequirements([]);
    setInputValue("");
    setShowRequirements(false);
    setRequirementsVisible(false);
    setIsSending(false);
    setIsWelcomeFading(false);
    setFileList([]);
    setMemoryList([]);
    setSelectedConversationType(null);
    setShowAgentGroup(false);
  }, []);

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
      {/* Welcome Message */}
      {!showRequirements && (
        <>
          <HeaderSearch />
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
        </>
      )}

      {/* Requirements Layout - 等header渐隐后再渐现 */}
      {showRequirements && (
        <>
          <HeaderDock />
          <div
            className={`requirements-container ${
              requirementsVisible ? "requirements-container--visible" : ""
            }`}
          >
            <RequirementsLayout
              messages={messages}
              requirements={requirements}
              streamingRequirementIndex={streamingRequirementIndex}
            />
          </div>
        </>
      )}

      {/* Confirm Button - appears above input when requirements are shown */}
      {showRequirements && (
        <div
          className={`confirm-button-container ${
            requirementsVisible ? "confirm-button-container--visible" : ""
          }`}
        >
          <InteractiveHoverButton
            onClick={handleConfirmRequirements}
            disabled={isSending}
          >
            {isSending ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              "需求确认"
            )}
          </InteractiveHoverButton>
        </div>
      )}

      {/* Input Area */}
      <div ref={inputContainerRef} className="input-container">
        {!showRequirements && (
          <div style={{ margin: "15px 60px" }}>
            <Button
              className="HomePage-button"
              onClick={() => handleButtonClick("upload_doc")}
            >
              上传文档
            </Button>
            <Button
              className="HomePage-button"
              onClick={() => handleButtonClick("memory")}
            >
              读取记忆
            </Button>
            <Button
              className="HomePage-button"
              onClick={() => handleButtonClick("community")}
            >
              社区论坛
            </Button>
            <Button
              className="HomePage-button"
              onClick={() => handleButtonClick("no_data")}
            >
              无数据来源
            </Button>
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
        <div className="input-flex-container">
          <MagicCard
            className={`input-card ${
              !showAgentGroup ? "input-card--expanded" : ""
            } ${
              fileList.length > 0 || memoryList.length > 0
                ? "input-card--has-files"
                : ""
            }`}
            gradientSize={300}
            gradientColor="#37D4CF"
            gradientOpacity={0.15}
            gradientFrom="#14C9C9"
            gradientTo="#5EDFD6"
          >
            <div
              className={`input-card__content ${
                isContentFading ? "input-card__content--fading" : ""
              }`}
            >
              {fileList.length > 0 && (
                <>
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
                  <div className="transverse-line"></div>
                </>
              )}

              {memoryList.length > 0 && (
                <>
                  <div className="file-list-container">
                    {memoryList.map((memory) => (
                      <div key={memory.id} className="memory-card">
                        <BorderBeam
                          size={60}
                          duration={4}
                          colorFrom="#14C9C9"
                          colorTo="#9c40ff"
                          borderWidth={2}
                        />
                        <div className="memory-item">
                          <div className="memory-icon">
                            <Brain size={40} strokeWidth={1.5} />
                          </div>
                          <div className="memory-info">
                            <div className="memory-title">{memory.title}</div>
                            <div className="memory-date">{memory.date}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="transverse-line"></div>
                </>
              )}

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
                <button
                  className="input-card__add-btn"
                  onClick={handleNewConversation}
                  title="新建对话"
                >
                  <MessageSquarePlus size={20} />
                </button>
                <div className="input-card__dots">
                  <span className="dot" />
                  <span className="dot" />
                  <span className="dot" />
                </div>
                <RainbowButton
                  className="input-card__submit-btn"
                  onClick={handleSendMessage}
                  disabled={isSending}
                >
                  {isSending ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                    </>
                  ) : (
                    <>
                      send
                      <Send size={16} />
                    </>
                  )}
                </RainbowButton>
              </div>
            </div>
          </MagicCard>

          {/* Agent Group 卡片 - 仅在选择"社区论坛"时显示 */}
          {showAgentGroup && (
            <MagicCard
              className={`agent-input-card ${
                isGroupFading ? "agent-input-card--fading" : ""
              }`}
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
                  content={getContent()}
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
          )}
        </div>
      </div>
    </main>
  );
}

export default HomePage;
