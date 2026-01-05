import { Button, Input, Avatar, message as antdMessage } from "antd";
import { ArrowUpOutlined, CloseCircleFilled } from "@ant-design/icons";
import { useState, useRef, useEffect, useCallback } from "react";
import { Rnd } from "react-rnd";
import styles from "./PokeChat.module.css";
import type {
  messageProps,
  PokeChatProps,
  DialogPositionProps,
  DialogSizeProps,
} from "@/type/poke";

const { TextArea } = Input;

const defaultInitialMessages: messageProps[] = [
  {
    id: 1,
    content: "您好！我是Assistant Agent，有什么可以帮助您的？",
    sender: "assistant",
    avatar: "A",
  },
];

// 对话框默认大小配置
const CHAT_DIALOG_DEFAULT = {
  width: 606,
  height: 388,
  minWidth: 400,
  minHeight: 300,
  maxWidth: 800,
  maxHeight: 600,
};

const RECORD_DIALOG_DEFAULT = {
  width: 606,
  height: 167,
  minWidth: 400,
  minHeight: 120,
  maxWidth: 800,
  maxHeight: 400,
};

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
  resizable = true,
}) => {
  const [inputValue, setInputValue] = useState("");
  const [messages, setMessages] = useState(initialMessages);
  const [messageId, setMessageId] = useState(initialMessages.length + 1);

  // 跟踪用户是否发送过消息
  const [hasUserMessages, setHasUserMessages] = useState(() => {
    // 检查初始消息中是否包含用户消息
    return initialMessages.some((msg) => msg.sender === "user");
  });

  // 对话框显示状态
  const [showChatDialog, setShowChatDialog] = useState(externalShowChat);
  const [showRecordDialog, setShowRecordDialog] = useState(externalShowRecord);
  const [chatOpacity, setChatOpacity] = useState(externalShowChat ? 1 : 0);
  const [recordOpacity, setRecordOpacity] = useState(
    externalShowRecord ? 1 : 0
  );
  const [chatVisible, setChatVisible] = useState(externalShowChat);
  const [recordVisible, setRecordVisible] = useState(externalShowRecord);
  const [isResizing, setIsResizing] = useState(false);

  const handleChatResizeStart = () => {
    setIsResizing(true);
  };

  // 对话框位置和尺寸状态
  const [chatPosition, setChatPosition] = useState<DialogPositionProps>({
    x: pokePosition.x,
    y: pokePosition.y,
  });
  const [chatSize, setChatSize] = useState<DialogSizeProps>({
    width: CHAT_DIALOG_DEFAULT.width,
    height: CHAT_DIALOG_DEFAULT.height,
  });

  const [recordPosition, setRecordPosition] = useState<DialogPositionProps>({
    x: pokePosition.x,
    y: pokePosition.y,
  });
  const recordSize = {
    width: RECORD_DIALOG_DEFAULT.width,
    height: RECORD_DIALOG_DEFAULT.height,
  };

  const chatBodyRef = useRef<HTMLDivElement>(null);
  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 获取所有用户发送的消息（用于显示在记录对话框中）
  const getUserMessages = () => {
    return messages.filter((msg) => msg.sender === "user");
  };

  // 更新聊天对话框位置（基于精灵球位置）
  const updateChatPosition = useCallback(() => {
    const { width, height } = chatSize;
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;

    // 计算中心位置
    let targetX = pokePosition.x - width / 2;
    let targetY = pokePosition.y - height / 2;

    // 边界检查
    targetX = Math.max(20, Math.min(screenWidth - width - 20, targetX));
    targetY = Math.max(20, Math.min(screenHeight - height - 20, targetY));

    setChatPosition({ x: targetX, y: targetY });
  }, [pokePosition, chatSize]);

  // 更新记录对话框位置（基于聊天对话框位置）
  const updateRecordPosition = useCallback(() => {
    const { width, height } = recordSize;
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;

    // 在聊天对话框下方显示
    let targetX = chatPosition.x;
    let targetY = chatPosition.y + chatSize.height + 10;

    // 如果下方空间不够，显示在上方
    if (targetY + height > screenHeight - 20) {
      targetY = chatPosition.y - height - 10;
    }

    // 边界检查
    targetX = Math.max(20, Math.min(screenWidth - width - 20, targetX));
    targetY = Math.max(20, Math.min(screenHeight - height - 20, targetY));

    setRecordPosition({ x: targetX, y: targetY });
  }, [chatPosition, chatSize, recordSize]);

  // 当外部props变化时
  useEffect(() => {
    if (externalShowChat && !showChatDialog) {
      updateChatPosition();
      setChatVisible(true);
      setTimeout(() => {
        setChatOpacity(1);
        setShowChatDialog(true);
      }, 10);
    } else if (!externalShowChat && showChatDialog) {
      setChatOpacity(0);
      setTimeout(() => {
        setShowChatDialog(false);
        setChatVisible(false);
      }, 300);
    }

    if (externalShowRecord && !showRecordDialog) {
      setRecordVisible(true);
      setTimeout(() => {
        setRecordOpacity(1);
        setShowRecordDialog(true);
      }, 10);
    } else if (!externalShowRecord && showRecordDialog) {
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
    // 更新是否有用户消息的状态
    setHasUserMessages(initialMessages.some((msg) => msg.sender === "user"));
  }, [initialMessages]);

  // 当pokePosition变化时更新位置
  useEffect(() => {
    // 只有当对话框显示且没有正在缩放时才更新位置
    if (showChatDialog && !isResizing) {
      updateChatPosition();
    }
  }, [pokePosition, showChatDialog, updateChatPosition]);

  // 当聊天对话框位置变化时更新记录对话框位置
  useEffect(() => {
    if (showRecordDialog && showChatDialog && !isResizing) {
      updateRecordPosition();
    }
  }, [
    chatPosition,
    chatSize,
    showRecordDialog,
    showChatDialog,
    updateRecordPosition,
  ]);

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

    // 设置用户已发送消息状态为true
    setHasUserMessages(true);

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
    // 检查用户是否发送过消息
    if (!hasUserMessages) {
      antdMessage.warning("请先发送您的需求");
      return;
    }

    if (onConfirmClick) {
      onConfirmClick();
    }

    // 淡出聊天对话框
    setChatOpacity(0);
    setTimeout(() => {
      setShowChatDialog(false);
      setChatVisible(false);

      // 更新记录对话框位置并显示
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

  // 手动点击关闭按钮（记录对话框）
  const handleManualClose = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }

    const clickPosition = { x: e.clientX, y: e.clientY };

    setRecordOpacity(0);
    setTimeout(() => {
      setShowRecordDialog(false);
      setRecordVisible(false);

      if (onClose) {
        onClose();
      }

      if (onCloseChat) {
        onCloseChat(clickPosition);
      }
    }, 300);
  };

  // 关闭聊天对话框
  const handleChatClose = (e: React.MouseEvent) => {
    e.stopPropagation();

    const clickPosition = { x: e.clientX, y: e.clientY };

    setChatOpacity(0);
    setTimeout(() => {
      setShowChatDialog(false);
      setChatVisible(false);

      if (onCloseChat) {
        onCloseChat(clickPosition);
      }
    }, 300);
  };

  // 处理聊天对话框拖拽/缩放
  const handleChatDragStop = (_e: any, d: any) => {
    setChatPosition({ x: d.x, y: d.y });
  };

  const handleChatResizeStop = (
    _e: any,
    _direction: any,
    ref: any,
    _delta: any,
    position: any
  ) => {
    const newWidth = parseInt(ref.style.width);
    const newHeight = parseInt(ref.style.height);

    setChatSize({
      width: Math.max(
        CHAT_DIALOG_DEFAULT.minWidth,
        Math.min(CHAT_DIALOG_DEFAULT.maxWidth, newWidth)
      ),
      height: Math.max(
        CHAT_DIALOG_DEFAULT.minHeight,
        Math.min(CHAT_DIALOG_DEFAULT.maxHeight, newHeight)
      ),
    });

    setChatPosition(position);

    // 延迟设置缩放状态为false，避免与其他效果冲突
    setTimeout(() => setIsResizing(false), 100);
  };

  // 处理记录对话框拖拽/缩放
  const handleRecordDragStop = (_e: any, d: any) => {
    setRecordPosition({ x: d.x, y: d.y });
  };

  // 清理定时器
  useEffect(() => {
    return () => {
      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = null;
      }
    };
  }, []);

  if (!visible) {
    return null;
  }

  const onRecordMouseDown = (e: any) => {
    if (!draggable) return;

    // 阻止事件冒泡
    e.stopPropagation();

    // 记录开始拖拽时的鼠标位置和对话框位置
    const startX = e.clientX;
    const startY = e.clientY;
    const startDialogX = recordPosition.x;
    const startDialogY = recordPosition.y;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      // 计算移动距离
      const deltaX = moveEvent.clientX - startX;
      const deltaY = moveEvent.clientY - startY;

      // 计算新的位置
      let newX = startDialogX + deltaX;
      let newY = startDialogY + deltaY;

      // 边界检查
      const screenWidth = window.innerWidth;
      const screenHeight = window.innerHeight;
      newX = Math.max(20, Math.min(screenWidth - recordSize.width - 20, newX));
      newY = Math.max(
        20,
        Math.min(screenHeight - recordSize.height - 20, newY)
      );

      // 更新位置
      setRecordPosition({ x: newX, y: newY });
    };

    const handleMouseUp = () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  };

  // 获取用户消息用于显示在记录对话框中
  const userMessages = getUserMessages();

  return (
    <>
      {/* 聊天对话框 */}
      {chatVisible && (
        <Rnd
          size={{ width: chatSize.width, height: chatSize.height }}
          position={{ x: chatPosition.x, y: chatPosition.y }}
          onDragStop={handleChatDragStop}
          onResizeStart={handleChatResizeStart}
          onResizeStop={handleChatResizeStop}
          minWidth={CHAT_DIALOG_DEFAULT.minWidth}
          minHeight={CHAT_DIALOG_DEFAULT.minHeight}
          maxWidth={CHAT_DIALOG_DEFAULT.maxWidth}
          maxHeight={CHAT_DIALOG_DEFAULT.maxHeight}
          disableDragging={!draggable}
          enableResizing={
            resizable
              ? {
                  top: true,
                  right: true,
                  bottom: true,
                  left: true,
                  topRight: true,
                  bottomRight: true,
                  bottomLeft: true,
                  topLeft: true,
                }
              : false
          }
          bounds="window"
          style={{
            opacity: chatOpacity,
            zIndex: 10001,
            pointerEvents: "auto",
            transition: "opacity 0.3s ease",
          }}
          className={styles.pokeChatContainer}
          dragHandleClassName="custom-drag-handle"
        >
          <div className={styles.pokeChatBody}>
            {/* 自定义拖拽句柄区域 - 覆盖标题区域 */}
            <div
              className="custom-drag-handle"
              style={{
                position: "absolute",
                top: 0,
                left: "20px",
                right: "20px",
                height: "40px",
                cursor: draggable ? "move" : "default",
                zIndex: 5,
                pointerEvents: "auto",
              }}
            />

            <div
              className={styles.closeChatIcon}
              onClick={handleChatClose}
              style={{
                cursor: "pointer",
                pointerEvents: "auto",
                zIndex: 10,
              }}
            >
              <CloseCircleFilled />
            </div>

            <div
              className={styles.title}
              style={{
                pointerEvents: "none",
              }}
            >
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
                disabled={!hasUserMessages} // 没有用户消息时禁用按钮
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
                disabled={!inputValue.trim()} // 输入为空时禁用发送按钮
              />
            </div>
          </div>
        </Rnd>
      )}

      {/* 记录对话框 */}
      {recordVisible && (
        <Rnd
          size={{ width: recordSize.width, height: recordSize.height }}
          position={{ x: recordPosition.x, y: recordPosition.y }}
          onDragStop={handleRecordDragStop}
          minWidth={RECORD_DIALOG_DEFAULT.width}
          minHeight={RECORD_DIALOG_DEFAULT.height}
          maxWidth={RECORD_DIALOG_DEFAULT.width}
          maxHeight={RECORD_DIALOG_DEFAULT.height}
          enableResizing={false}
          disableDragging={true}
          bounds="window"
          style={{
            opacity: recordOpacity,
            zIndex: 10002,
            pointerEvents: "auto",
            transition: "opacity 0.3s ease",
          }}
          className={styles.recordLogContainer}
        >
          <div className={styles.recordLogBody}>
            {/* 自定义拖拽句柄区域 - 覆盖标题区域 */}
            <div
              className={styles.draggableHeader}
              style={{
                cursor: draggable ? "move" : "default",
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                height: "50px",
                zIndex: 5,
                pointerEvents: "auto",
              }}
              onMouseDown={(e) => onRecordMouseDown(e)}
            />

            <div
              className={styles.closeIcon}
              onClick={handleManualClose}
              style={{
                cursor: "pointer",
                pointerEvents: "auto",
                zIndex: 10,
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
                <div className={styles.recordListContent}>
                  {userMessages.map((msg, index) => (
                    <div key={msg.id} className={styles.recordItem}>
                      <div className={styles.recordInfo}>
                        <div className={styles.recordText}>
                          {index + 1}. {msg.content}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </Rnd>
      )}
    </>
  );
};

export default PokeChat;
