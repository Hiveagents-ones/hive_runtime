import { Button, Input, Avatar } from "antd";
import { ArrowUpOutlined, CloseCircleFilled } from "@ant-design/icons";
import { useState, useRef, useEffect } from "react";
import styles from "./PokeChat.module.css";
import type { messageProps, PokeChatProps } from "@/type/poke";

const { TextArea } = Input;

// 默认初始消息
const defaultInitialMessages: messageProps[] = [
  {
    id: 1,
    content: "您好！我是Assistant Agent，有什么可以帮助您的？",
    sender: "assistant",
    avatar: "A",
  },
];

const PokeChat: React.FC<PokeChatProps> = ({
  visible = true,
  showChat: externalShowChat = true,
  showRecord: externalShowRecord = false,
  onClose,
  initialMessages = defaultInitialMessages,
  onMessageSend,
  onConfirmClick,
}) => {
  // 内部状态
  const [inputValue, setInputValue] = useState("");
  const [messages, setMessages] = useState(initialMessages);
  const [messageId, setMessageId] = useState(initialMessages.length + 1);

  // 使用内部状态，但可以从props初始化
  const [showChatDialog, setShowChatDialog] = useState(externalShowChat);
  const [showRecordDialog, setShowRecordDialog] = useState(externalShowRecord);

  const [chatDialogFade, setChatDialogFade] = useState(false);
  const [recordDialogFade, setRecordDialogFade] = useState(false);

  const chatBodyRef = useRef<HTMLDivElement>(null);
  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 当外部props变化时更新内部状态
  useEffect(() => {
    setShowChatDialog(externalShowChat);
    setShowRecordDialog(externalShowRecord);
  }, [externalShowChat, externalShowRecord]);

  // 当initialMessages变化时重置消息
  useEffect(() => {
    setMessages(initialMessages);
    setMessageId(initialMessages.length + 1);
  }, [initialMessages]);

  // 发送消息
  const sendMessage = () => {
    if (!inputValue.trim()) return;

    const newMessage: messageProps = {
      id: messageId,
      content: inputValue,
      sender: "user",
      avatar: "我",
    };

    setMessages((prev) => [...prev, newMessage]);

    // 调用外部回调
    if (onMessageSend) {
      onMessageSend(inputValue);
    }

    setInputValue("");
    setMessageId((prev) => prev + 1);

    // 模拟AI回复
    setTimeout(() => {
      const aiResponse: messageProps = {
        id: messageId + 1,
        content: `收到您的消息："${inputValue}"。我会尽快为您处理。`,
        sender: "assistant",
        avatar: "A",
      };
      setMessages((prev) => [...prev, aiResponse]);
      setMessageId((prev) => prev + 2);
    }, 1000);
  };

  // 处理键盘事件
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // 滚动到底部
  useEffect(() => {
    if (chatBodyRef.current) {
      chatBodyRef.current.scrollTop = chatBodyRef.current.scrollHeight;
    }
  }, [messages]);

  // 确认需求按钮点击处理
  const handleConfirm = () => {
    // 调用外部回调
    if (onConfirmClick) {
      onConfirmClick();
    }

    // 聊天对话框开始淡出
    setChatDialogFade(true);

    // 延迟隐藏聊天对话框并显示记录对话框
    setTimeout(() => {
      setShowChatDialog(false);
      setChatDialogFade(false);

      // 显示记录对话框
      setShowRecordDialog(true);
      setRecordDialogFade(false);

      // 设置10秒后自动关闭记录对话框
      startAutoCloseTimer();
    }, 500);
  };

  // 开始自动关闭计时器
  const startAutoCloseTimer = () => {
    // 清除之前的计时器
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
    }

    // 设置10秒后自动淡出记录对话框
    autoCloseTimerRef.current = setTimeout(() => {
      handleCloseRecord();
    }, 10000);
  };

  // 关闭记录对话框
  const handleCloseRecord = () => {
    // 记录对话框开始淡出
    setRecordDialogFade(true);

    // 延迟隐藏记录对话框
    setTimeout(() => {
      setShowRecordDialog(false);
      setRecordDialogFade(false);

      // 清除计时器
      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = null;
      }

      // 如果有外部关闭回调，调用它
      if (onClose) {
        onClose();
      }
    }, 500);
  };

  // 手动点击关闭按钮
  const handleManualClose = () => {
    // 清除自动关闭计时器
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }

    // 立即开始淡出
    setRecordDialogFade(true);

    // 延迟隐藏记录对话框
    setTimeout(() => {
      setShowRecordDialog(false);
      setRecordDialogFade(false);

      // 调用外部关闭回调
      if (onClose) {
        onClose();
      }
    }, 500);
  };

  // 组件卸载时清除计时器
  useEffect(() => {
    return () => {
      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
      }
    };
  }, []);

  // 如果visible为false，不渲染任何内容
  if (!visible) {
    return null;
  }

  return (
    <>
      {/* 聊天对话框 - 独立的弹出框 */}
      {showChatDialog && (
        <div
          className={`${styles.pokeChatContainer} ${
            chatDialogFade ? styles.fadeOut : ""
          }`}
        >
          <div className={styles.pokeChatBody}>
            <div className={styles.title}>正在与Assistant Agent 对话</div>

            {/* 聊天内容区域 */}
            <div className={styles.chatBody} ref={chatBodyRef}>
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`${styles.messageContainer} ${
                    message.sender === "user"
                      ? styles.userMessage
                      : styles.assistantMessage
                  }`}
                >
                  {/* 左侧头像 - 对方消息 */}
                  {message.sender === "assistant" && (
                    <div className={styles.avatarContainer}>
                      <Avatar
                        size="small"
                        style={{ backgroundColor: "#1b8dfb" }}
                      >
                        {message.avatar}
                      </Avatar>
                    </div>
                  )}

                  {/* 消息内容 */}
                  <div className={styles.messageContent}>
                    <div className={styles.messageBubble}>
                      <div className={styles.messageText}>
                        {message.content}
                      </div>
                    </div>
                  </div>

                  {/* 右侧头像 - 自己消息 */}
                  {message.sender === "user" && (
                    <div className={styles.avatarContainer}>
                      <Avatar
                        size="small"
                        style={{ backgroundColor: "#52c41a" }}
                      >
                        {message.avatar}
                      </Avatar>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className={styles.confimBtn}>
              <Button
                type="primary"
                shape="round"
                style={{
                  backgroundColor: "#1b8dfb",
                  borderColor: "#1b8dfb",
                  boxShadow: "0 4px 12px rgba(27, 141, 251, 0.3)",
                }}
                onClick={handleConfirm}
              >
                确认需求
              </Button>
            </div>

            {/* 输入区域 */}
            <div className={styles.inputContainer}>
              <TextArea
                className={styles.chatInput}
                placeholder="请输入您的消息..."
                autoSize={false}
                rows={3}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
              />
              <Button
                type="primary"
                shape="circle"
                className={styles.sendButton}
                icon={<ArrowUpOutlined />}
                onClick={sendMessage}
                disabled={!inputValue.trim()}
              />
            </div>
          </div>
        </div>
      )}

      {/* 记录对话框 - 独立的弹出框 */}
      {showRecordDialog && (
        <div
          className={`${styles.recordLogContainer} ${
            recordDialogFade ? styles.fadeOut : ""
          }`}
        >
          <div className={styles.recordLogBody}>
            <div
              className={styles.closeIcon}
              onClick={handleManualClose}
              style={{ cursor: "pointer" }}
            >
              <CloseCircleFilled />
            </div>
            <div className={styles.title}>正在与Assistant Agent 对话</div>
            <div className={styles.recordDetail}>
              <div className={styles.recordAvatar}>
                <Avatar style={{ backgroundColor: "#1b8dfb" }}>A</Avatar>
              </div>
              <div className={styles.recordList}>
                <div className={styles.recordListHeader}>
                  好的。我们将记录您的需求。
                </div>
                <div className={styles.recordItem}>
                  <div className={styles.recordInfo}>
                    <div className={styles.recordText}>.xxx</div>
                    <div className={styles.recordWork}>
                      .@FE,将输入框颜色改为黑色。
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default PokeChat;
