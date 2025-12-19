import { Button, Input, Avatar } from "antd";
import { ArrowUpOutlined, CloseCircleFilled } from "@ant-design/icons";
import { useState, useRef, useEffect, useCallback } from "react";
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
  showChat: externalShowChat = false,
  showRecord: externalShowRecord = false,
  onCloseChat,
  onClose,
  initialMessages = defaultInitialMessages,
  onMessageSend,
  onConfirmClick,
  pokePosition = { x: 20, y: window.innerHeight - 100 },
  draggable = true,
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

  // 对话框拖动相关状态
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [dragStartPos, setDragStartPos] = useState({ x: 0, y: 0 });
  const chatDialogRef = useRef<HTMLDivElement>(null);
  const recordDialogRef = useRef<HTMLDivElement>(null);

  const dragStateRef = useRef({
    isDragging: false,
    hasMoved: false,
    dialogType: "chat", // 标记当前拖动的对话框类型
  });

  // 对话框位置状态
  const [dialogPosition, setDialogPosition] = useState({
    x: 20,
    y: window.innerHeight - 388 - 20,
  });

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

  // 根据pokePosition更新对话框位置（仅在初始时）
  useEffect(() => {
    if (!dragStateRef.current.isDragging) {
      const updatePosition = () => {
        const chatWidth = 606;
        const chatHeight = showRecordDialog ? 147 : 388;

        let targetX = pokePosition.x + 100;
        let targetY = pokePosition.y - chatHeight - 20;

        const screenWidth = window.innerWidth;
        const screenHeight = window.innerHeight;

        // 边界检查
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
        targetY = Math.max(
          20,
          Math.min(targetY, screenHeight - chatHeight - 20)
        );

        setDialogPosition({ x: targetX, y: targetY });
      };

      const timer = setTimeout(updatePosition, 100);
      return () => clearTimeout(timer);
    }
  }, [pokePosition, showRecordDialog]);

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

  // 鼠标按下 - 开始拖动聊天对话框
  const handleChatMouseDown = (e: React.MouseEvent) => {
    if (!draggable || !chatDialogRef.current) return;

    e.preventDefault();
    e.stopPropagation();

    const rect = chatDialogRef.current.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;

    // 保存拖动起始位置和偏移量
    setDragOffset({ x: offsetX, y: offsetY });
    setDragStartPos({ x: dialogPosition.x, y: dialogPosition.y });

    // 重置拖动状态
    dragStateRef.current = {
      isDragging: true,
      hasMoved: false,
      dialogType: "chat",
    };

    setIsDragging(true);

    // 添加全局事件监听
    document.addEventListener("mousemove", handleChatMouseMoveGlobal);
    document.addEventListener("mouseup", handleMouseUpGlobal);
  };

  // 鼠标按下 - 开始拖动记录对话框
  const handleRecordMouseDown = (e: React.MouseEvent) => {
    if (!draggable || !recordDialogRef.current) return;

    e.preventDefault();
    e.stopPropagation();

    const rect = recordDialogRef.current.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;

    // 保存拖动起始位置和偏移量
    setDragOffset({ x: offsetX, y: offsetY });
    setDragStartPos({ x: dialogPosition.x, y: dialogPosition.y });

    // 重置拖动状态
    dragStateRef.current = {
      isDragging: true,
      hasMoved: false,
      dialogType: "record",
    };

    setIsDragging(true);

    // 添加全局事件监听
    document.addEventListener("mousemove", handleRecordMouseMoveGlobal);
    document.addEventListener("mouseup", handleMouseUpGlobal);
  };

  // 全局鼠标移动处理 - 聊天对话框
  const handleChatMouseMoveGlobal = useCallback(
    (e: MouseEvent) => {
      if (
        !dragStateRef.current.isDragging ||
        !draggable ||
        dragStateRef.current.dialogType !== "chat"
      )
        return;

      handleDialogMouseMove(e, chatDialogRef);
    },
    [draggable]
  );

  // 全局鼠标移动处理 - 记录对话框
  const handleRecordMouseMoveGlobal = useCallback(
    (e: MouseEvent) => {
      if (
        !dragStateRef.current.isDragging ||
        !draggable ||
        dragStateRef.current.dialogType !== "record"
      )
        return;

      handleDialogMouseMove(e, recordDialogRef);
    },
    [draggable]
  );

  // 通用的对话框鼠标移动处理
  const handleDialogMouseMove = (
    e: MouseEvent,
    dialogRef: React.RefObject<HTMLDivElement | null>
  ) => {
    if (!dialogRef.current) return;

    // 计算移动距离
    const deltaX = e.clientX - (dragStartPos.x + dragOffset.x);
    const deltaY = e.clientY - (dragStartPos.y + dragOffset.y);
    const moveDistance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

    // 如果移动距离超过阈值，标记为已经移动
    if (moveDistance > 5) {
      dragStateRef.current.hasMoved = true;
    }

    // 如果已经移动了，就更新位置
    if (dragStateRef.current.hasMoved) {
      const newX = dragStartPos.x + deltaX;
      const newY = dragStartPos.y + deltaY;

      // 边界检查
      const rect = dialogRef.current.getBoundingClientRect();
      const screenWidth = window.innerWidth;
      const screenHeight = window.innerHeight;

      const boundedX = Math.max(0, Math.min(screenWidth - rect.width, newX));
      const boundedY = Math.max(0, Math.min(screenHeight - rect.height, newY));

      setDialogPosition({ x: boundedX, y: boundedY });
    }
  };

  // 全局鼠标抬起处理
  const handleMouseUpGlobal = useCallback(() => {
    if (!draggable) return;

    dragStateRef.current.isDragging = false;
    setIsDragging(false);

    // 移除对应对话框的事件监听
    if (dragStateRef.current.dialogType === "chat") {
      document.removeEventListener("mousemove", handleChatMouseMoveGlobal);
    } else if (dragStateRef.current.dialogType === "record") {
      document.removeEventListener("mousemove", handleRecordMouseMoveGlobal);
    }

    document.removeEventListener("mouseup", handleMouseUpGlobal);
  }, [draggable, handleChatMouseMoveGlobal, handleRecordMouseMoveGlobal]);

  // 触摸事件处理 - 聊天对话框
  const handleChatTouchStart = (e: React.TouchEvent) => {
    if (!draggable || !chatDialogRef.current || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const rect = chatDialogRef.current.getBoundingClientRect();
    const offsetX = touch.clientX - rect.left;
    const offsetY = touch.clientY - rect.top;

    setDragOffset({ x: offsetX, y: offsetY });
    setDragStartPos({ x: dialogPosition.x, y: dialogPosition.y });

    // 重置拖动状态
    dragStateRef.current = {
      isDragging: true,
      hasMoved: false,
      dialogType: "chat",
    };

    setIsDragging(true);
  };

  // 触摸事件处理 - 记录对话框
  const handleRecordTouchStart = (e: React.TouchEvent) => {
    if (!draggable || !recordDialogRef.current || e.touches.length !== 1)
      return;

    const touch = e.touches[0];
    const rect = recordDialogRef.current.getBoundingClientRect();
    const offsetX = touch.clientX - rect.left;
    const offsetY = touch.clientY - rect.top;

    setDragOffset({ x: offsetX, y: offsetY });
    setDragStartPos({ x: dialogPosition.x, y: dialogPosition.y });

    // 重置拖动状态
    dragStateRef.current = {
      isDragging: true,
      hasMoved: false,
      dialogType: "record",
    };

    setIsDragging(true);
  };

  // 触摸移动处理 - 聊天对话框
  const handleChatTouchMove = (e: React.TouchEvent) => {
    if (
      !dragStateRef.current.isDragging ||
      !draggable ||
      !chatDialogRef.current ||
      e.touches.length !== 1 ||
      dragStateRef.current.dialogType !== "chat"
    )
      return;

    e.preventDefault();
    // 修复：传递 chatDialogRef，而不是 chatDialogRef.current
    handleDialogTouchMove(e, chatDialogRef);
  };

  // 触摸移动处理 - 记录对话框
  const handleRecordTouchMove = (e: React.TouchEvent) => {
    if (
      !dragStateRef.current.isDragging ||
      !draggable ||
      !recordDialogRef.current ||
      e.touches.length !== 1 ||
      dragStateRef.current.dialogType !== "record"
    )
      return;

    e.preventDefault();
    // 修复：传递 recordDialogRef，而不是 recordDialogRef.current
    handleDialogTouchMove(e, recordDialogRef);
  };

  // 通用的对话框触摸移动处理
  const handleDialogTouchMove = (
    e: React.TouchEvent,
    dialogRef: React.RefObject<HTMLDivElement | null>
  ) => {
    if (!dialogRef.current) return;

    const touch = e.touches[0];

    // 计算移动距离
    const deltaX = touch.clientX - (dragStartPos.x + dragOffset.x);
    const deltaY = touch.clientY - (dragStartPos.y + dragOffset.y);
    const moveDistance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

    // 如果移动距离超过阈值，标记为已经移动
    if (moveDistance > 8) {
      dragStateRef.current.hasMoved = true;
    }

    // 如果已经移动了，就更新位置
    if (dragStateRef.current.hasMoved) {
      const newX = dragStartPos.x + deltaX;
      const newY = dragStartPos.y + deltaY;

      // 边界检查
      const rect = dialogRef.current.getBoundingClientRect();
      const screenWidth = window.innerWidth;
      const screenHeight = window.innerHeight;

      const boundedX = Math.max(0, Math.min(screenWidth - rect.width, newX));
      const boundedY = Math.max(0, Math.min(screenHeight - rect.height, newY));

      setDialogPosition({ x: boundedX, y: boundedY });
    }
  };

  const handleTouchEnd = () => {
    if (!draggable) return;
    dragStateRef.current.isDragging = false;
    setIsDragging(false);
  };

  // 组件卸载时清除事件监听和计时器
  useEffect(() => {
    return () => {
      document.removeEventListener("mousemove", handleChatMouseMoveGlobal);
      document.removeEventListener("mousemove", handleRecordMouseMoveGlobal);
      document.removeEventListener("mouseup", handleMouseUpGlobal);

      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
      }
    };
  }, [
    handleChatMouseMoveGlobal,
    handleRecordMouseMoveGlobal,
    handleMouseUpGlobal,
  ]);

  // 关闭聊天对话框
  const handleChatClose = () => {
    // 聊天对话框开始淡出
    setChatDialogFade(true);

    // 延迟隐藏聊天对话框
    setTimeout(() => {
      setShowChatDialog(false);
      setChatDialogFade(false);
      if (onCloseChat) {
        onCloseChat();
      }
    }, 500);
  };

  // 如果visible为false，不渲染任何内容
  if (!visible) {
    return null;
  }

  // 对话框样式
  const getDialogStyle = (type: "chat" | "record") => {
    const dialogHeight = type === "chat" ? 388 : 147;
    const dialogWidth = 606;
    const isActiveDialog =
      (type === "chat" && showChatDialog) ||
      (type === "record" && showRecordDialog);

    return {
      left: `${dialogPosition.x}px`,
      top: `${dialogPosition.y}px`,
      width: `${dialogWidth}px`,
      height: `${dialogHeight}px`,
      cursor:
        draggable && isActiveDialog
          ? isDragging && dragStateRef.current.dialogType === type
            ? "grabbing"
            : "grab"
          : "default",
      transition:
        isDragging && dragStateRef.current.dialogType === type
          ? "none"
          : "left 0.15s ease, top 0.15s ease",
      userSelect: "none" as const,
      WebkitUserSelect: "none" as const,
      touchAction: "none" as const,
    };
  };

  return (
    <>
      {/* 聊天对话框 */}
      {showChatDialog && (
        <div
          ref={chatDialogRef}
          className={`${styles.pokeChatContainer} ${
            chatDialogFade ? styles.fadeOut : ""
          } ${
            isDragging && dragStateRef.current.dialogType === "chat"
              ? styles.dragging
              : ""
          }`}
          style={getDialogStyle("chat")}
          onMouseDown={handleChatMouseDown}
          onTouchStart={handleChatTouchStart}
          onTouchMove={handleChatTouchMove}
          onTouchEnd={handleTouchEnd}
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
                cursor: draggable
                  ? isDragging && dragStateRef.current.dialogType === "chat"
                    ? "grabbing"
                    : "grab"
                  : "default",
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
      {showRecordDialog && (
        <div
          ref={recordDialogRef}
          className={`${styles.recordLogContainer} ${
            recordDialogFade ? styles.fadeOut : ""
          } ${
            isDragging && dragStateRef.current.dialogType === "record"
              ? styles.dragging
              : ""
          }`}
          style={getDialogStyle("record")}
          onMouseDown={handleRecordMouseDown}
          onTouchStart={handleRecordTouchStart}
          onTouchMove={handleRecordTouchMove}
          onTouchEnd={handleTouchEnd}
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
                cursor: draggable
                  ? isDragging && dragStateRef.current.dialogType === "record"
                    ? "grabbing"
                    : "grab"
                  : "default",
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
