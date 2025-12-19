import { Button, Input, Avatar } from "antd";
import { ArrowUpOutlined, CloseCircleFilled } from "@ant-design/icons";
import { useState, useRef, useEffect, useCallback } from "react";
import styles from "./PokeChat.module.css";
import type { messageProps, PokeChatProps } from "@/type/poke";

const { TextArea } = Input;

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
  showChat: externalShowChat = false,
  showRecord: externalShowRecord = false,
  onCloseChat,
  onClose,
  initialMessages = defaultInitialMessages,
  onMessageSend,
  onConfirmClick,
  pokePosition = { x: 20, y: 100 },
  draggable = true,
}) => {
  const [inputValue, setInputValue] = useState("");
  const [messages, setMessages] = useState(initialMessages);
  const [messageId, setMessageId] = useState(initialMessages.length + 1);

  // 对话框显示状态
  const [showChatDialog, setShowChatDialog] = useState(externalShowChat);
  const [showRecordDialog, setShowRecordDialog] = useState(externalShowRecord);
  const [chatOpacity, setChatOpacity] = useState(externalShowChat ? 1 : 0);
  const [recordOpacity, setRecordOpacity] = useState(
    externalShowRecord ? 1 : 0
  );
  const [chatVisible, setChatVisible] = useState(externalShowChat);
  const [recordVisible, setRecordVisible] = useState(externalShowRecord);

  // 对话框位置状态
  const [chatPosition, setChatPosition] = useState({ x: 20, y: 100 });
  const [recordPosition, setRecordPosition] = useState({ x: 20, y: 100 });

  const dragStateRef = useRef({
    isDragging: false,
    hasMoved: false,
    dialogType: "chat",
  });

  const chatDialogRef = useRef<HTMLDivElement>(null);
  const recordDialogRef = useRef<HTMLDivElement>(null);
  const chatBodyRef = useRef<HTMLDivElement>(null);
  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 更新位置
  const updateChatPosition = useCallback(() => {
    const chatWidth = 606;
    const chatHeight = 388;
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;

    let targetX = pokePosition.x + 100;
    let targetY = pokePosition.y - chatHeight - 20;

    if (targetX + chatWidth > screenWidth - 20) {
      targetX = pokePosition.x - chatWidth - 20;
      if (targetX < 20) {
        targetX = screenWidth - chatWidth - 20;
      }
    }

    if (targetY < 20) {
      targetY = pokePosition.y + 100;
      if (targetY + chatHeight > screenHeight - 20) {
        targetY = screenHeight - chatHeight - 20;
      }
    }

    targetX = Math.max(20, Math.min(targetX, screenWidth - chatWidth - 20));
    targetY = Math.max(20, Math.min(targetY, screenHeight - chatHeight - 20));

    setChatPosition({ x: targetX, y: targetY });
  }, [pokePosition]);

  // 更新记录对话框位置
  const updateRecordPosition = useCallback(
    (basePosition: { x: number; y: number }) => {
      const recordWidth = 606;
      const recordHeight = 147;
      const screenWidth = window.innerWidth;
      const screenHeight = window.innerHeight;

      // 使用传入的位置作为基准
      let targetX = basePosition.x;
      let targetY = basePosition.y;

      // 如果原位置不合适（例如被屏幕边缘遮挡），则调整
      if (targetX + recordWidth > screenWidth - 20) {
        targetX = screenWidth - recordWidth - 20;
      }
      if (targetY + recordHeight > screenHeight - 20) {
        targetY = screenHeight - recordHeight - 20;
      }

      targetX = Math.max(20, Math.min(targetX, screenWidth - recordWidth - 20));
      targetY = Math.max(
        20,
        Math.min(targetY, screenHeight - recordHeight - 20)
      );

      setRecordPosition({ x: targetX, y: targetY });
    },
    []
  );

  // 当外部props变化时
  useEffect(() => {
    if (externalShowChat && !showChatDialog) {
      // 计算聊天对话框位置
      updateChatPosition();
      // 显示聊天对话框
      setChatVisible(true);
      setTimeout(() => {
        setChatOpacity(1);
        setShowChatDialog(true);
      }, 10);
    } else if (!externalShowChat && showChatDialog) {
      // 隐藏聊天对话框
      setChatOpacity(0);
      setTimeout(() => {
        setShowChatDialog(false);
        setChatVisible(false);
      }, 300);
    }

    if (externalShowRecord && !showRecordDialog) {
      // 显示记录对话框
      setRecordVisible(true);
      setTimeout(() => {
        setRecordOpacity(1);
        setShowRecordDialog(true);
      }, 10);
    } else if (!externalShowRecord && showRecordDialog) {
      // 隐藏记录对话框
      setRecordOpacity(0);
      setTimeout(() => {
        setShowRecordDialog(false);
        setRecordVisible(false);
      }, 300);
    }
  }, [externalShowChat, externalShowRecord]);

  // 当initialMessages变化时
  useEffect(() => {
    setMessages(initialMessages);
    setMessageId(initialMessages.length + 1);
  }, [initialMessages]);

  // 当pokePosition变化时更新位置
  useEffect(() => {
    if (showChatDialog) {
      updateChatPosition();
    }
  }, [pokePosition, showChatDialog, updateChatPosition]);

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

    if (onMessageSend) {
      onMessageSend(inputValue);
    }

    setInputValue("");
    setMessageId((prev) => prev + 1);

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
    if (onConfirmClick) {
      onConfirmClick();
    }

    // 淡出聊天对话框
    setChatOpacity(0);
    setTimeout(() => {
      setShowChatDialog(false);
      setChatVisible(false);

      // 记录对话框在聊天对话框相同位置显示
      updateRecordPosition(chatPosition);
      setRecordVisible(true);
      setTimeout(() => {
        setRecordOpacity(1);
        setShowRecordDialog(true);
        startAutoCloseTimer();
      }, 10);
    }, 300);
  };

  // 开始自动关闭计时器
  const startAutoCloseTimer = () => {
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
    }

    autoCloseTimerRef.current = setTimeout(() => {
      handleCloseRecord();
    }, 10000);
  };

  // 关闭记录对话框
  const handleCloseRecord = () => {
    setRecordOpacity(0);
    setTimeout(() => {
      setShowRecordDialog(false);
      setRecordVisible(false);

      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = null;
      }

      if (onClose) {
        onClose();
      }
    }, 300);
  };

  // 手动点击关闭按钮
  const handleManualClose = () => {
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }

    setRecordOpacity(0);
    setTimeout(() => {
      setShowRecordDialog(false);
      setRecordVisible(false);

      if (onClose) {
        onClose();
      }
    }, 300);
  };

  // 关闭聊天对话框
  const handleChatClose = () => {
    setChatOpacity(0);
    setTimeout(() => {
      setShowChatDialog(false);
      setChatVisible(false);
      if (onCloseChat) {
        onCloseChat();
      }
    }, 300);
  };

  // 鼠标按下 - 开始拖动聊天对话框
  const handleChatMouseDown = (e: React.MouseEvent) => {
    if (!draggable || !chatDialogRef.current) return;

    e.preventDefault();
    e.stopPropagation();

    const rect = chatDialogRef.current.getBoundingClientRect();
    dragStateRef.current = {
      isDragging: true,
      hasMoved: false,
      dialogType: "chat",
    };

    document.addEventListener("mousemove", handleChatMouseMoveGlobal);
    document.addEventListener("mouseup", handleMouseUpGlobal);
  };

  // 鼠标按下 - 开始拖动记录对话框
  const handleRecordMouseDown = (e: React.MouseEvent) => {
    if (!draggable || !recordDialogRef.current) return;

    e.preventDefault();
    e.stopPropagation();

    dragStateRef.current = {
      isDragging: true,
      hasMoved: false,
      dialogType: "record",
    };

    document.addEventListener("mousemove", handleRecordMouseMoveGlobal);
    document.addEventListener("mouseup", handleMouseUpGlobal);
  };

  // 全局鼠标移动处理 - 聊天对话框
  const handleChatMouseMoveGlobal = useCallback((e: MouseEvent) => {
    if (
      !dragStateRef.current.isDragging ||
      dragStateRef.current.dialogType !== "chat"
    )
      return;

    if (!dragStateRef.current.hasMoved) {
      dragStateRef.current.hasMoved = true;
    }

    if (dragStateRef.current.hasMoved && chatDialogRef.current) {
      const rect = chatDialogRef.current.getBoundingClientRect();
      const screenWidth = window.innerWidth;
      const screenHeight = window.innerHeight;

      // 计算新位置（基于鼠标位置和元素中心）
      const newX = e.clientX - rect.width / 2;
      const newY = e.clientY - rect.height / 2;

      const boundedX = Math.max(0, Math.min(screenWidth - rect.width, newX));
      const boundedY = Math.max(0, Math.min(screenHeight - rect.height, newY));

      setChatPosition({ x: boundedX, y: boundedY });
    }
  }, []);

  // 全局鼠标移动处理 - 记录对话框
  const handleRecordMouseMoveGlobal = useCallback((e: MouseEvent) => {
    if (
      !dragStateRef.current.isDragging ||
      dragStateRef.current.dialogType !== "record"
    )
      return;

    if (!dragStateRef.current.hasMoved) {
      dragStateRef.current.hasMoved = true;
    }

    if (dragStateRef.current.hasMoved && recordDialogRef.current) {
      const rect = recordDialogRef.current.getBoundingClientRect();
      const screenWidth = window.innerWidth;
      const screenHeight = window.innerHeight;

      const newX = e.clientX - rect.width / 2;
      const newY = e.clientY - rect.height / 2;

      const boundedX = Math.max(0, Math.min(screenWidth - rect.width, newX));
      const boundedY = Math.max(0, Math.min(screenHeight - rect.height, newY));

      setRecordPosition({ x: boundedX, y: boundedY });
    }
  }, []);

  // 全局鼠标抬起处理
  const handleMouseUpGlobal = useCallback(() => {
    dragStateRef.current.isDragging = false;

    if (dragStateRef.current.dialogType === "chat") {
      document.removeEventListener("mousemove", handleChatMouseMoveGlobal);
    } else if (dragStateRef.current.dialogType === "record") {
      document.removeEventListener("mousemove", handleRecordMouseMoveGlobal);
    }

    document.removeEventListener("mouseup", handleMouseUpGlobal);
  }, [handleChatMouseMoveGlobal, handleRecordMouseMoveGlobal]);

  // 清理事件监听
  useEffect(() => {
    return () => {
      document.removeEventListener("mousemove", handleChatMouseMoveGlobal);
      document.removeEventListener("mousemove", handleRecordMouseMoveGlobal);
      document.removeEventListener("mouseup", handleMouseUpGlobal);
      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
      }
    };
  }, [handleChatMouseMoveGlobal, handleRecordMouseMoveGlobal]);

  if (!visible) {
    return null;
  }

  // 对话框样式
  const getChatDialogStyle = (): React.CSSProperties => ({
    left: `${chatPosition.x}px`,
    top: `${chatPosition.y}px`,
    width: "606px",
    height: "388px",
    cursor: draggable
      ? dragStateRef.current.dialogType === "chat" &&
        dragStateRef.current.isDragging
        ? "grabbing"
        : "grab"
      : "default",
    transition:
      dragStateRef.current.dialogType === "chat" &&
      dragStateRef.current.isDragging
        ? "none"
        : "left 0.15s ease, top 0.15s ease, opacity 0.3s ease",
    userSelect: "none",
    WebkitUserSelect: "none",
    touchAction: "none",
    opacity: chatOpacity,
    position: "fixed" as const,
    zIndex: 10001,
  });

  const getRecordDialogStyle = (): React.CSSProperties => ({
    left: `${recordPosition.x}px`,
    top: `${recordPosition.y}px`,
    width: "606px",
    height: "147px",
    cursor: draggable
      ? dragStateRef.current.dialogType === "record" &&
        dragStateRef.current.isDragging
        ? "grabbing"
        : "grab"
      : "default",
    transition:
      dragStateRef.current.dialogType === "record" &&
      dragStateRef.current.isDragging
        ? "none"
        : "left 0.15s ease, top 0.15s ease, opacity 0.3s ease",
    userSelect: "none",
    WebkitUserSelect: "none",
    touchAction: "none",
    opacity: recordOpacity,
    position: "fixed" as const,
    zIndex: 10002,
  });

  return (
    <>
      {/* 聊天对话框 */}
      {chatVisible && (
        <div
          ref={chatDialogRef}
          className={`${styles.pokeChatContainer} ${
            dragStateRef.current.dialogType === "chat" &&
            dragStateRef.current.isDragging
              ? styles.dragging
              : ""
          }`}
          style={getChatDialogStyle()}
          onMouseDown={handleChatMouseDown}
        >
          <div className={styles.pokeChatBody}>
            {/* 拖动条区域 */}
            <div
              className={styles.dragHandle}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                height: "40px",
                cursor: draggable ? "grab" : "default",
              }}
            />

            <div
              className={styles.closeChatIcon}
              onClick={handleChatClose}
              style={{ cursor: "pointer", pointerEvents: "auto" }}
            >
              <CloseCircleFilled />
            </div>

            <div className={styles.title} style={{ pointerEvents: "none" }}>
              正在与Assistant Agent 对话
            </div>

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

                  <div className={styles.messageContent}>
                    <div className={styles.messageBubble}>
                      <div className={styles.messageText}>
                        {message.content}
                      </div>
                    </div>
                  </div>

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

            <div className={styles.confimBtnBody}>
              <Button
                type="primary"
                onClick={handleConfirm}
                className={styles.confimBtn}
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

      {/* 记录对话框 */}
      {recordVisible && (
        <div
          ref={recordDialogRef}
          className={`${styles.recordLogContainer} ${
            dragStateRef.current.dialogType === "record" &&
            dragStateRef.current.isDragging
              ? styles.dragging
              : ""
          }`}
          style={getRecordDialogStyle()}
          onMouseDown={handleRecordMouseDown}
        >
          <div className={styles.recordLogBody}>
            {/* 拖动条区域 */}
            <div
              className={styles.dragHandle}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                height: "40px",
                cursor: draggable ? "grab" : "default",
              }}
            />

            <div
              className={styles.closeIcon}
              onClick={handleManualClose}
              style={{ cursor: "pointer", pointerEvents: "auto" }}
            >
              <CloseCircleFilled />
            </div>

            <div className={styles.title} style={{ pointerEvents: "none" }}>
              正在与Assistant Agent 对话
            </div>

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
