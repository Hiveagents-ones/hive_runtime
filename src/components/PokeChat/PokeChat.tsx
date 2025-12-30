import { Button, Input, Avatar } from "antd";
import { ArrowUpOutlined, CloseCircleFilled } from "@ant-design/icons";
import { useState, useRef, useEffect, useCallback, useReducer } from "react";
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

// 强制更新reducer
const forceUpdateReducer = (i: number) => i + 1;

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

  // 强制更新
  const [_, forceUpdate] = useReducer(forceUpdateReducer, 0);

  // 修改拖拽状态管理
  const dragStateRef = useRef({
    isDragging: false,
    dialogType: "chat" as "chat" | "record",
    startX: 0,
    startY: 0,
    startPosX: 0,
    startPosY: 0,
  });

  const chatDialogRef = useRef<HTMLDivElement>(null);
  const recordDialogRef = useRef<HTMLDivElement>(null);
  const chatBodyRef = useRef<HTMLDivElement>(null);
  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 确保位置在页面边界内的函数
  // const ensureInBoundary = useCallback(
  //   (position: { x: number; y: number }, elementSize = 60) => {
  //     const screenWidth = window.innerWidth;
  //     const screenHeight = window.innerHeight;

  //     // 元素的安全边距
  //     const margin = 20;

  //     // 计算可用的边界
  //     const minX = margin;
  //     const maxX = Math.max(minX, screenWidth - elementSize - margin);
  //     const minY = margin;
  //     const maxY = Math.max(minY, screenHeight - elementSize - margin);

  //     // 确保位置在边界内
  //     return {
  //       x: Math.max(minX, Math.min(maxX, position.x)),
  //       y: Math.max(minY, Math.min(maxY, position.y)),
  //     };
  //   },
  //   []
  // );

  // 更新聊天对话框位置（基于精灵球位置）
  const updateChatPosition = useCallback(() => {
    if (!chatDialogRef.current) return;

    const chatWidth = 606;
    const chatHeight = 388;
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;

    // 直接使用传入的 pokePosition（点击位置）
    let targetX = pokePosition.x - chatWidth / 2;
    let targetY = pokePosition.y - chatHeight / 2;

    // 边界检查
    targetX = Math.max(20, Math.min(screenWidth - chatWidth - 20, targetX));
    targetY = Math.max(20, Math.min(screenHeight - chatHeight - 20, targetY));

    setChatPosition({ x: targetX, y: targetY });
  }, [pokePosition]);

  // 更新记录对话框位置
  const updateRecordPosition = useCallback(() => {
    // const chatWidth = 606;
    const chatHeight = 388;
    const recordWidth = 606;
    const recordHeight = 147;
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;

    // 直接使用当前聊天对话框的位置
    let targetX = chatPosition.x;
    let targetY = chatPosition.y + chatHeight - recordHeight;

    // 边界检查
    targetX = Math.max(20, Math.min(screenWidth - recordWidth - 20, targetX));
    targetY = Math.max(20, Math.min(screenHeight - recordHeight - 20, targetY));

    setRecordPosition({ x: targetX, y: targetY });
  }, [chatPosition]);

  // 当外部props变化时
  useEffect(() => {
    if (externalShowChat && !showChatDialog) {
      // 更新聊天对话框位置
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
      updateRecordPosition();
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

  // 手动点击关闭按钮（记录对话框）- 捕获点击位置
  const handleManualClose = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }

    // 获取点击位置
    const clickPosition = { x: e.clientX, y: e.clientY };

    console.log("记录对话框关闭，点击位置:", clickPosition);

    setRecordOpacity(0);
    setTimeout(() => {
      setShowRecordDialog(false);
      setRecordVisible(false);

      if (onClose) {
        onClose();
      }

      // 调用onCloseChat来更新精灵球位置（使用点击位置）
      if (onCloseChat) {
        onCloseChat(clickPosition);
      }
    }, 300);
  };

  // 关闭聊天对话框 - 捕获点击位置
  const handleChatClose = (e: React.MouseEvent) => {
    e.stopPropagation();

    // 获取点击位置
    const clickPosition = { x: e.clientX, y: e.clientY };

    console.log("聊天对话框关闭，点击位置:", clickPosition);

    setChatOpacity(0);
    setTimeout(() => {
      setShowChatDialog(false);
      setChatVisible(false);

      if (onCloseChat) {
        // 直接传递点击位置给父组件，由父组件处理边界检查
        onCloseChat(clickPosition);
      }
    }, 300);
  };

  // 鼠标按下 - 开始拖动（只在标题栏）
  const handleDragStart = (
    e: React.MouseEvent,
    dialogType: "chat" | "record"
  ) => {
    if (!draggable) return;

    e.preventDefault();
    e.stopPropagation();

    const dialogRef = dialogType === "chat" ? chatDialogRef : recordDialogRef;
    if (!dialogRef.current) return;

    // const rect = dialogRef.current.getBoundingClientRect();
    dragStateRef.current = {
      isDragging: true,
      dialogType,
      startX: e.clientX,
      startY: e.clientY,
      startPosX: dialogType === "chat" ? chatPosition.x : recordPosition.x,
      startPosY: dialogType === "chat" ? chatPosition.y : recordPosition.y,
    };

    document.addEventListener("mousemove", handleMouseMoveGlobal);
    document.addEventListener("mouseup", handleMouseUpGlobal);
  };

  // 全局鼠标移动处理
  const handleMouseMoveGlobal = useCallback((e: MouseEvent) => {
    const { isDragging, dialogType, startX, startY, startPosX, startPosY } =
      dragStateRef.current;

    if (!isDragging) return;

    const deltaX = e.clientX - startX;
    const deltaY = e.clientY - startY;

    const newX = startPosX + deltaX;
    const newY = startPosY + deltaY;

    // 边界检查
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;
    const dialogWidth = dialogType === "chat" ? 606 : 606;
    const dialogHeight = dialogType === "chat" ? 388 : 147;

    const boundedX = Math.max(
      20,
      Math.min(screenWidth - dialogWidth - 20, newX)
    );
    const boundedY = Math.max(
      20,
      Math.min(screenHeight - dialogHeight - 20, newY)
    );

    if (dialogType === "chat") {
      setChatPosition({ x: boundedX, y: boundedY });
    } else {
      setRecordPosition({ x: boundedX, y: boundedY });
    }
  }, []);

  // 修复：全局鼠标抬起处理
  const handleMouseUpGlobal = useCallback(() => {
    if (!dragStateRef.current.isDragging) return;

    // 重置拖拽状态
    dragStateRef.current.isDragging = false;

    // 移除事件监听器
    document.removeEventListener("mousemove", handleMouseMoveGlobal);
    document.removeEventListener("mouseup", handleMouseUpGlobal);

    // 强制更新以刷新样式
    forceUpdate();
  }, [handleMouseMoveGlobal]);

  // 清理事件监听
  useEffect(() => {
    return () => {
      // 清理所有事件监听器
      document.removeEventListener("mousemove", handleMouseMoveGlobal);
      document.removeEventListener("mouseup", handleMouseUpGlobal);

      // 清理定时器
      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = null;
      }
    };
  }, [handleMouseMoveGlobal, handleMouseUpGlobal]);

  if (!visible) {
    return null;
  }

  // 对话框样式
  const getChatDialogStyle = (): React.CSSProperties => ({
    left: `${chatPosition.x}px`,
    top: `${chatPosition.y}px`,
    width: "606px",
    height: "388px",
    cursor:
      dragStateRef.current.dialogType === "chat" &&
      dragStateRef.current.isDragging
        ? "grabbing"
        : "default",
    transition:
      dragStateRef.current.dialogType === "chat" &&
      dragStateRef.current.isDragging
        ? "none"
        : "left 0.15s ease, top 0.15s ease, opacity 0.3s ease",
    userSelect: "auto",
    WebkitUserSelect: "auto",
    touchAction: "none",
    opacity: chatOpacity,
    position: "fixed" as const,
    zIndex: 10001,
    pointerEvents: "auto",
  });

  const getRecordDialogStyle = (): React.CSSProperties => ({
    left: `${recordPosition.x}px`,
    top: `${recordPosition.y}px`,
    width: "606px",
    height: "147px",
    cursor:
      dragStateRef.current.dialogType === "record" &&
      dragStateRef.current.isDragging
        ? "grabbing"
        : "default",
    transition:
      dragStateRef.current.dialogType === "record" &&
      dragStateRef.current.isDragging
        ? "none"
        : "left 0.15s ease, top 0.15s ease, opacity 0.3s ease",
    userSelect: "auto",
    WebkitUserSelect: "auto",
    touchAction: "none",
    opacity: recordOpacity,
    position: "fixed" as const,
    zIndex: 10002,
    pointerEvents: "auto",
  });

  // 拖动句柄的样式
  const getDragHandleStyle = (
    dialogType: "chat" | "record"
  ): React.CSSProperties => ({
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "40px",
    cursor: draggable
      ? dragStateRef.current.dialogType === dialogType &&
        dragStateRef.current.isDragging
        ? "grabbing"
        : "grab"
      : "default",
    zIndex: 5,
    pointerEvents: "auto",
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
        >
          <div className={styles.pokeChatBody}>
            {/* 拖动条区域 - 只在title部分 */}
            <div
              className={styles.dragHandle}
              style={getDragHandleStyle("chat")}
              onMouseDown={(e) => handleDragStart(e, "chat")}
            />

            <div
              className={styles.closeChatIcon}
              onClick={handleChatClose}
              style={{
                cursor: "pointer",
                pointerEvents: "auto",
              }}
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
                // disabled={
                //   dragStateRef.current.dialogType === "chat" &&
                //   dragStateRef.current.isDragging
                // }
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
                // disabled={
                //   dragStateRef.current.dialogType === "chat" &&
                //   dragStateRef.current.isDragging
                // }
              />
              <Button
                type="primary"
                shape="circle"
                className={styles.sendButton}
                icon={<ArrowUpOutlined />}
                onClick={sendMessage}
                // disabled={
                //   !inputValue.trim() ||
                //   (dragStateRef.current.dialogType === "chat" &&
                //     dragStateRef.current.isDragging)
                // }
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
        >
          <div className={styles.recordLogBody}>
            {/* 拖动条区域 - 只在title部分 */}
            <div
              className={styles.dragHandle}
              style={getDragHandleStyle("record")}
              onMouseDown={(e) => handleDragStart(e, "record")}
            />

            <div
              className={styles.closeIcon}
              onClick={handleManualClose}
              style={{
                cursor: "pointer",
                pointerEvents: "auto",
              }}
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
