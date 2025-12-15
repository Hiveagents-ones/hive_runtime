import { useState, useRef } from "react";
import {
  Loading3QuartersOutlined,
  UserOutlined,
  DoubleRightOutlined,
} from "@ant-design/icons";
import { Avatar as AvataAnt, Progress } from "antd";
import { DndContext } from "@dnd-kit/core";
import type { WorkPreviewProps, WorkerPopupProps } from "@/type/work";
import { tabData } from "../../data/MockWork";
import styles from "./Work.module.css";
import Poke from "@/components/PokeBall/Poke";
import PokeChat from "@/components/PokeChat/PokeChat";
import { Dock, DockIcon } from "../../components/Dock/index";
import { AnimatedThemeToggler } from "../../components/AnimatedThemeToggler/index";
import { Avatar } from "../../components/Avatar/index";
import { ChevronRight, ChevronLeft } from "lucide-react";

const PreviewContainer = () => {
  return (
    <div className={styles.previewContainer}>
      <div className={styles.previewDetailBody}>
        <div className={styles.previewChat}>
          <div className={styles.chatItemBody}>
            <div className={styles.chatItemTitle}>Thinking:</div>
            <div className={styles.thinkBody}>
              <div className={styles.thinkItem}>
                <div className={styles.thinkIcon}>
                  <Loading3QuartersOutlined />
                </div>
                <div className={styles.thinkText}>
                  <div className={styles.thinkDesc}>
                    首先接收输入，包括用户的需求描述、文本指令、页面设计稿或接口文档等。
                    对输入信息进行理解，制定建站任务的拆解规划。例如，将“搭建个人博客”分为页面结构设计、样式布局、功能开发、数据接口等子任务。
                    根据任务需求，选择合适的技术栈（如React、Vue、HTML/CSS/JS等），查阅相关文档和过往项目代码，做出技术决策。
                    生成对应的前端代码，或调用工具链，如Webpack、Babel、UI库等，逐步完善页面布局与交互逻辑。
                    自动检测页面功能、样式效果与交互体验，若有异常，智能体会自动修正并重新测试。
                    智能体持续记录对话历史、项目结构、用户偏好，为后续调整和提升效率提供支持。
                    根据用户反馈自动优化设计与功能，循环提升最终效果。
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className={styles.chatItemBody}>
            <div className={styles.chatItemTitle}>Task Board:</div>
            <div className={styles.taskList}>
              <div className={styles.taskItem}>
                <div className={styles.taskUserInfo}>
                  <div className={styles.userAvatar}>
                    <AvataAnt
                      style={{ backgroundColor: "#87d068" }}
                      icon={<UserOutlined />}
                    />
                  </div>

                  <div className={styles.userName}>FE</div>
                  <div className={styles.userNo}>Agent No.2</div>
                </div>
                <div className={styles.taskDetail}>
                  <div className={styles.taskDeyalItem}>
                    用React或Vue开发交互式Web应用，实现聊天界面、多智能体协作逻辑及可视比组件，并部署上线。
                  </div>
                  <Progress
                    type="circle"
                    percent={50}
                    size={20}
                    strokeColor="#32a8a8"
                    trailColor="#d0f2f1"
                  />
                </div>
                <div className={styles.taskDetail}>
                  <div className={styles.taskDeyalItem}>
                    用React或Vue开发交互式Web应用，实现聊天界面、多智能体协作逻辑及可视比组件，并部署上线。
                  </div>
                  <Progress
                    type="circle"
                    percent={50}
                    size={20}
                    strokeColor="#32a8a8"
                    trailColor="#d0f2f1"
                  />
                </div>
              </div>
            </div>
          </div>
          <div className={styles.chatItemBody}>
            <div className={styles.chatItemTitle}>Collaboration:</div>
            <div className={styles.collaborationBody}>
              <div className={styles.collaborationItem}>
                <div className={styles.collabAvatar}>
                  <AvataAnt
                    style={{ backgroundColor: "#87d068" }}
                    icon={<UserOutlined />}
                    size={45}
                  />
                </div>
                <div className={styles.collaborationDetail}>
                  <div className={styles.collabInfo}>
                    <div className={styles.collabJob}>Front End</div>
                    <div className={styles.collabName}>Front End</div>
                  </div>
                  <div className={styles.chatMessage}>这是聊天内容</div>
                </div>
              </div>
              <div className={styles.collaborationItem}>
                <div className={styles.collabAvatar}>
                  <AvataAnt
                    style={{ backgroundColor: "#87d068" }}
                    icon={<UserOutlined />}
                    size={45}
                  />
                </div>
                <div className={styles.collaborationDetail}>
                  <div className={styles.collabInfo}>
                    <div className={styles.collabJob}>Front End</div>
                    <div className={styles.collabName}>Front End</div>
                  </div>
                  <div className={styles.chatMessage}>这是聊天内容</div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className={styles.currentBody}></div>
      </div>
    </div>
  );
};
const WorkerPopup: React.FC<WorkerPopupProps> = ({
  visible,
  position,
  workerInfo,
  onMouseEnter,
  onMouseLeave,
}) => {
  if (!visible || !workerInfo) return null;

  return (
    <div
      className={styles.workerPopup}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {/* 小三角 */}
      <div className={styles.popupArrow} />

      {/* 弹出框内容 */}
      <div className={styles.popupContent}>
        <div className={styles.workerHeader}>
          <div className={styles.workerAvatar}>
            {workerInfo.avatar ? (
              <img src={workerInfo.avatar} alt={workerInfo.name} />
            ) : (
              <AvataAnt
                style={{ backgroundColor: "#3d5af1" }}
                icon={<UserOutlined />}
                size={48}
              />
            )}
          </div>
          <div className={styles.workerInfo}>
            <div className={styles.workerName}>
              {workerInfo.name}
              <span className={styles.workerPosition}>
                ({workerInfo.position})
              </span>
            </div>
          </div>
        </div>
        <div className={styles.workerDescription}>
          <div className={styles.descriptionText}>{workerInfo.description}</div>
        </div>
        {/* 添加分割线 */}
        <div className={styles.dividerLine} />
      </div>
    </div>
  );
};
// 根据status获取样式配置
const getTabStyleByStatus = (status: number) => {
  switch (status) {
    case 0:
      return {
        bgColor: "#fdeae7",
        dotColor: "#ff4d4f",
      };
    case 1:
      return {
        bgColor: "#fee8a3",
        dotColor: "#52c41a",
      };
    case 3:
      return {
        bgColor: "#e8f4ff",
        dotColor: "#3d5af1",
      };
    default:
      return {
        bgColor: "#f5f5f5",
        dotColor: "#8c8c8c",
      };
  }
};

const onChange = (key: string) => {
  console.log(key);
};

const WorkPreview: React.FC<WorkPreviewProps> = ({ onClosePage }) => {
  const appRef = useRef<HTMLDivElement>(null);
  const [activeKey, setActiveKey] = useState("1");
  const [pokeChatVisible, setPokeChatVisible] = useState(false);
  const [pokeChatKey, setPokeChatKey] = useState(0);
  // 添加悬停状态
  const [hoveredTab, setHoveredTab] = useState<string | null>(null);
  // 添加弹出框位置状态
  const [popupPosition, setPopupPosition] = useState({ x: 0, y: 0 });
  const tabRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const handleChange = (key: string) => {
    setActiveKey(key);
    onChange(key);
  };

  // 鼠标悬停事件处理
  const handleMouseEnter = (key: string, event: React.MouseEvent) => {
    setHoveredTab(key);
    const tabElement = tabRefs.current[key];
    if (tabElement) {
      const rect = tabElement.getBoundingClientRect();
      setPopupPosition({
        x: rect.left + rect.width / 2,
        y: rect.bottom,
      });
    }
  };

  const handleMouseLeave = () => {
    setHoveredTab(null);
  };

  // 获取tab数据时添加worker信息
  const tabItems = tabData.map((item) => {
    const style = getTabStyleByStatus(item.status);
    const isActive = activeKey === item.id.toString();

    return {
      key: item.id.toString(),
      label: item.label,
      children: <PreviewContainer />,
      status: item.status,
      avatar: item.avatar,
      style,
      isActive,
      // 添加worker详细信息
      workerInfo: {
        name: item.workerName || `Worker ${item.id}`,
        position: item.workerPosition || "Frontend Developer",
        description:
          item.workerDescription || "This is a worker description...",
        department: item.workerDepartment || "Engineering",
      },
    };
  });

  const handleTogglePokeChat = () => {
    if (!pokeChatVisible) {
      // 打开时重置key，强制重新挂载组件
      setPokeChatKey((prev) => prev + 1);
    }
    setPokeChatVisible(!pokeChatVisible);
  };

  // 可选的事件处理函数
  const handlePokeChatClose = () => {
    console.log("PokeChat关闭了");
    setPokeChatVisible(false);
  };

  const handleMessageSend = (content: string) => {
    console.log("发送消息:", content);
  };

  const handleConfirmClick = () => {
    console.log("确认需求按钮被点击");
  };

  const handlePageClose = () => {
    if (onClosePage) {
      onClosePage();
    }
  };

  return (
    <DndContext>
      <div className={styles.workPreviewContainer} ref={appRef}>
        {/* sidebar */}
        <div className={styles.leftBody}>
          <Poke onClick={handleTogglePokeChat} />
          <div className={styles.previewSidebar} onClick={handlePageClose}>
            <DoubleRightOutlined />
          </div>
        </div>
        <div className={styles.previewWrapper}>
          <div className={styles.previewBody}>
            <div className={styles.customTabsContainer}>
              {/* 自定义标签栏 */}
              <div className={styles.customTabsHeader}>
                {tabItems.map((item) => (
                  <div
                    key={item.key}
                    ref={(el) => {
                      tabRefs.current[item.key] = el;
                    }}
                    className={`${styles.customTab} ${
                      item.isActive ? styles.customTabActive : ""
                    }`}
                    style={{
                      backgroundColor: item.isActive
                        ? "#fff"
                        : item.style.bgColor,
                    }}
                    onClick={() => handleChange(item.key)}
                    onMouseEnter={(e) => handleMouseEnter(item.key, e)}
                    onMouseLeave={handleMouseLeave}
                  >
                    <div className={styles.tabLabelContent}>
                      <div
                        className={styles.tabAvatar}
                        style={{
                          backgroundImage: `url(${item.avatar})`,
                        }}
                      />
                      <div
                        className={styles.tabDot}
                        style={{ backgroundColor: item.style.dotColor }}
                      />
                      <span
                        className={styles.tabText}
                        style={{
                          color: item.isActive ? "#268687" : "#80b2b3",
                          fontWeight: item.isActive ? 600 : "normal",
                        }}
                      >
                        {item.label}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* 内容区域 */}
              <div className={styles.tabsContent}>
                {tabItems.map((item) => (
                  <div
                    key={item.key}
                    className={styles.tabPane}
                    style={{
                      display: item.isActive ? "block" : "none",
                    }}
                  >
                    <PreviewContainer />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        {/* chat  */}
        {pokeChatVisible && (
          <PokeChat
            key={pokeChatKey}
            visible={true}
            showChat={true}
            showRecord={false}
            onClose={handlePokeChatClose}
            onMessageSend={handleMessageSend}
            onConfirmClick={handleConfirmClick}
          />
        )}
      </div>
      {/* Tab弹出框 */}
      <WorkerPopup
        visible={!!hoveredTab}
        position={popupPosition}
        workerInfo={
          tabItems.find((item) => item.key === hoveredTab)?.workerInfo
        }
        onMouseEnter={() => setHoveredTab(hoveredTab)}
        onMouseLeave={() => setHoveredTab(null)}
      />
      <Dock
        className="app-dock"
        draggable
        dragConstraints={appRef}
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
    </DndContext>
  );
};

export default WorkPreview;
