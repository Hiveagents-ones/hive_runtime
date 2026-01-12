import { useState, useRef, useEffect, useCallback } from "react";
import {
  ChevronRight,
  ChevronDown,
  ChevronsUpDown,
  ChevronsDownUp,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";
import { Avatar } from "../Avatar";
import "./RequirementsLayout.css";

// Types
export interface Message {
  id: string;
  type: "user" | "assistant";
  content: string;
}

export interface Requirement {
  id: string;
  content: string;
  type: "需求" | "交付标准";
  deliveryStandards?: string[];
  isStreaming?: boolean; // Whether this requirement is currently being streamed
  rawJson?: string; // Raw JSON string being accumulated during streaming
}

export interface RequirementsLayoutProps {
  messages: Message[];
  requirements: Requirement[];
  streamingRequirementIndex?: number | null; // Index of requirement currently being streamed
  className?: string;
}

/**
 * RequirementsLayout - 需求展示页面布局组件
 * 左侧为聊天区域，右侧为需求列表（可展开查看交付标准）
 */
export function RequirementsLayout({
  messages,
  requirements,
  streamingRequirementIndex,
  className,
}: RequirementsLayoutProps) {
  const [expandedRequirements, setExpandedRequirements] = useState<Set<string>>(
    new Set()
  );
  const [messagesAtBottom, setMessagesAtBottom] = useState(true);
  const [messagesAtTop, setMessagesAtTop] = useState(true);
  const [requirementsAtBottom, setRequirementsAtBottom] = useState(true);
  const [requirementsAtTop, setRequirementsAtTop] = useState(true);

  // Track the previously streaming requirement to collapse it when done
  const prevStreamingIndexRef = useRef<number | null>(null);

  const messagesRef = useRef<HTMLDivElement>(null);
  const requirementsRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Auto-expand streaming requirement, collapse when done
  useEffect(() => {
    // If we have a streaming requirement, expand it
    if (
      streamingRequirementIndex !== null &&
      streamingRequirementIndex !== undefined
    ) {
      const streamingReq = requirements[streamingRequirementIndex];
      if (streamingReq) {
        setExpandedRequirements((prev) => {
          const next = new Set(prev);
          next.add(streamingReq.id);
          return next;
        });
      }
      prevStreamingIndexRef.current = streamingRequirementIndex;
    }
    // If streaming just finished (was streaming, now not), collapse the previous one
    else if (prevStreamingIndexRef.current !== null) {
      const prevReq = requirements[prevStreamingIndexRef.current];
      if (prevReq) {
        setExpandedRequirements((prev) => {
          const next = new Set(prev);
          next.delete(prevReq.id);
          return next;
        });
      }
      prevStreamingIndexRef.current = null;
    }
  }, [streamingRequirementIndex, requirements]);

  // Auto-expand panel when any requirement is expanded
  const isExpanded = expandedRequirements.size > 0;

  // Hide requirements panel when no requirements
  const hasRequirements = requirements.length > 0;

  const checkScrollPosition = useCallback(
    (
      element: HTMLElement | null,
      setAtBottom: (value: boolean) => void,
      setAtTop: (value: boolean) => void
    ) => {
      if (!element) return;
      const { scrollTop, scrollHeight, clientHeight } = element;
      const isAtBottom = scrollHeight - scrollTop - clientHeight < 10;
      const isAtTop = scrollTop < 10;
      setAtBottom(isAtBottom);
      setAtTop(isAtTop);
    },
    []
  );

  useEffect(() => {
    const messagesEl = messagesRef.current;
    const requirementsEl = requirementsRef.current;

    const handleMessagesScroll = () =>
      checkScrollPosition(messagesEl, setMessagesAtBottom, setMessagesAtTop);
    const handleRequirementsScroll = () =>
      checkScrollPosition(
        requirementsEl,
        setRequirementsAtBottom,
        setRequirementsAtTop
      );

    // Initial check
    handleMessagesScroll();
    handleRequirementsScroll();

    messagesEl?.addEventListener("scroll", handleMessagesScroll);
    requirementsEl?.addEventListener("scroll", handleRequirementsScroll);

    return () => {
      messagesEl?.removeEventListener("scroll", handleMessagesScroll);
      requirementsEl?.removeEventListener("scroll", handleRequirementsScroll);
    };
  }, [checkScrollPosition, messages, requirements]);

  const toggleRequirement = (id: string) => {
    const newExpanded = new Set(expandedRequirements);
    if (newExpanded.has(id)) {
      newExpanded.delete(id);
    } else {
      newExpanded.add(id);
    }
    setExpandedRequirements(newExpanded);
  };
  // 封装滚动到底部方法（通过ref获取DOM）
  const scrollToBottom = () => {
    if (messagesRef.current) {
      const container = messagesRef.current;
      // 平滑滚动
      // container.scrollTop = container.scrollHeight;
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    }
  };
  const scrollToBottomRight = () => {
    if (requirementsRef.current) {
      const container = requirementsRef.current;
      // 平滑滚动
      // container.scrollTop = container.scrollHeight;
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    }
  };

  // 监听消息列表变化，DOM更新完成后自动滚动
  // 依赖项是 msgList → 只要列表变，就执行滚动
  useEffect(() => {
    scrollToBottom();
  }, [messages]);
  useEffect(() => {
    scrollToBottomRight();
  }, [requirements]);
  // Get all expandable requirement IDs
  const expandableIds = requirements
    .filter((req) => req.deliveryStandards && req.deliveryStandards.length > 0)
    .map((req) => req.id);

  const allExpanded =
    expandableIds.length > 0 &&
    expandableIds.every((id) => expandedRequirements.has(id));

  return (
    <div
      ref={containerRef}
      className={cn(
        "requirements-layout",
        isExpanded && "requirements-layout--expanded",
        !hasRequirements && "requirements-layout--chat-only",
        className
      )}
    >
      {/* Chat Section */}
      <div className="requirements-layout__chat">
        <h2 className="requirements-layout__chat-title">Chat</h2>

        <div
          ref={messagesRef}
          id="msg-container"
          className={cn(
            "requirements-layout__messages",
            !messagesAtBottom &&
              "requirements-layout__messages--has-more-below",
            !messagesAtTop && "requirements-layout__messages--has-more-above"
          )}
        >
          {messages.map((message) => (
            <div
              key={message.id}
              className={cn(
                "requirements-layout__message-wrapper",
                message.type === "user"
                  ? "requirements-layout__message-wrapper--user"
                  : "requirements-layout__message-wrapper--assistant"
              )}
            >
              {message.type === "assistant" && (
                <Avatar
                  fallback="AI"
                  className="requirements-layout__message-avatar"
                />
              )}
              <div
                className={cn(
                  "requirements-layout__message",
                  message.type === "user"
                    ? "requirements-layout__message--user"
                    : "requirements-layout__message--assistant"
                )}
              >
                <ReactMarkdown>{message.content}</ReactMarkdown>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Divider - only show when has requirements */}
      {hasRequirements && <div className="requirements-layout__divider" />}

      {/* Requirements Panel - only show when has requirements */}
      {hasRequirements && (
        <div className="requirements-layout__panel">
          <div className="requirements-layout__panel-header">
            <h2 className="requirements-layout__panel-title">Your Demands</h2>
            {expandableIds.length > 0 && (
              <div className="requirements-layout__toggle-buttons">
                <button
                  className="requirements-layout__toggle-btn"
                  onClick={() =>
                    setExpandedRequirements(new Set(expandableIds))
                  }
                  disabled={allExpanded}
                  title="展开全部"
                >
                  <ChevronsUpDown size={14} />
                </button>
                <button
                  className="requirements-layout__toggle-btn"
                  onClick={() => setExpandedRequirements(new Set())}
                  disabled={expandedRequirements.size === 0}
                  title="收起全部"
                >
                  <ChevronsDownUp size={14} />
                </button>
              </div>
            )}
          </div>

          <div
            ref={requirementsRef}
            className={cn(
              "requirements-layout__requirements",
              !requirementsAtBottom &&
                "requirements-layout__requirements--has-more-below",
              !requirementsAtTop &&
                "requirements-layout__requirements--has-more-above"
            )}
          >
            {requirements.map((req, index) => (
              <div
                key={req.id}
                className="requirements-layout__requirement"
                style={{ animationDelay: `${index * 0.1}s` }}
              >
                <div
                  className="requirements-layout__requirement-header"
                  onClick={() =>
                    req.deliveryStandards && toggleRequirement(req.id)
                  }
                >
                  <span className="requirements-layout__requirement-icon">
                    ◎
                  </span>
                  <span className="requirements-layout__requirement-content">
                    {req.content}（{req.type}）
                  </span>
                  {req.deliveryStandards &&
                    req.deliveryStandards.length > 0 && (
                      <span className="requirements-layout__requirement-toggle">
                        {expandedRequirements.has(req.id) ? (
                          <ChevronDown size={16} />
                        ) : (
                          <ChevronRight size={16} />
                        )}
                      </span>
                    )}
                </div>

                {/* Delivery Standards */}
                {expandedRequirements.has(req.id) && req.deliveryStandards && (
                  <div className="requirements-layout__delivery-standards">
                    {req.deliveryStandards.map((standard, idx) => (
                      <div
                        key={idx}
                        className="requirements-layout__delivery-standard"
                      >
                        <span className="requirements-layout__standard-bullet">
                          •
                        </span>
                        {standard}
                      </div>
                    ))}
                  </div>
                )}

                {/* Separator line */}
                {index < requirements.length - 1 && (
                  <div className="requirements-layout__requirement-separator" />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default RequirementsLayout;
