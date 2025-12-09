import { useState, useRef, useEffect } from "react";
import {
  Loading3QuartersOutlined,
  UserOutlined,
  DoubleRightOutlined,
} from "@ant-design/icons";
import { Avatar, Progress } from "antd";
import { DndContext } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { tabData } from "../../data/MockWork";
import styles from "./Work.module.css";
import PokeBall from "@/components/PokeBall/Poke";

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
                    <Avatar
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
                  <Progress type="circle" percent={50} size={20} />
                </div>
                <div className={styles.taskDetail}>
                  <div className={styles.taskDeyalItem}>
                    用React或Vue开发交互式Web应用，实现聊天界面、多智能体协作逻辑及可视比组件，并部署上线。
                  </div>
                  <Progress type="circle" percent={50} size={20} />
                </div>
              </div>
            </div>
          </div>
          <div className={styles.chatItemBody}>
            <div className={styles.chatItemTitle}>Collaboration:</div>
            <div className={styles.collaborationBody}>
              <div className={styles.collaborationItem}>
                <div className={styles.collabAvatar}>
                  <Avatar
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
                  <Avatar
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

const WorkPreview = () => {
  const [activeKey, setActiveKey] = useState("1");

  const handleChange = (key: string) => {
    setActiveKey(key);
    onChange(key);
  };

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
    };
  });

  const [pokePosition, setPokePosition] = useState({
    x: 20,
    y: window.innerHeight - 80,
  });
  const workPreviewContainerRef = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState({ width: 0, height: 0 });

  // 监听窗口大小变化
  useEffect(() => {
    const updatePageSize = () => {
      setPageSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    updatePageSize();
    window.addEventListener("resize", updatePageSize);

    return () => {
      window.removeEventListener("resize", updatePageSize);
    };
  }, []);

  const handleDragEnd = (event: DragEndEvent) => {
    const { delta } = event;
    const ballSize = 60; // PokeBall 的尺寸

    // 计算新位置
    let newX = pokePosition.x + delta.x;
    let newY = pokePosition.y + delta.y;

    // 限制在页面范围内
    // 左侧边界
    if (newX < 0) newX = 0;
    // 右侧边界（考虑球本身的宽度）
    if (newX > pageSize.width - ballSize) newX = pageSize.width - ballSize;
    // 顶部边界
    if (newY < 0) newY = 0;
    // 底部边界（考虑球本身的高度）
    if (newY > pageSize.height - ballSize) newY = pageSize.height - ballSize;

    setPokePosition({ x: newX, y: newY });
  };

  // 初始位置在左下角，并随着窗口大小调整
  useEffect(() => {
    const ballSize = 60;
    setPokePosition({
      x: 20,
      y: window.innerHeight - ballSize - 20,
    });
  }, [pageSize.height]);

  // 精灵球点击事件
  const handlePokeBallEvent = (eventType: string, data?: any) => {
    switch (eventType) {
      case "click":
        console.log("PokeBall 被点击了！", data);
        break;
      case "dragStart":
        console.log("开始拖动 PokeBall");
        break;
      case "dragEnd":
        console.log("停止拖动 PokeBall", data);
        break;
    }
  };

  return (
    <div className={styles.workPreviewContainer} ref={workPreviewContainerRef}>
      <div className={styles.leftBody}>
        <DndContext onDragEnd={handleDragEnd}>
          <PokeBall
            position={pokePosition}
            onPokeBallEvent={handlePokeBallEvent}
          />
        </DndContext>
        <div className={styles.previewSidebar}>
          <DoubleRightOutlined />
        </div>
      </div>
      {/* sidebar */}

      <div className={styles.previewWrapper}>
        <div className={styles.previewBody}>
          <div className={styles.customTabsContainer}>
            {/* 自定义标签栏 */}
            <div className={styles.customTabsHeader}>
              {tabItems.map((item) => (
                <div
                  key={item.key}
                  className={`${styles.customTab} ${
                    item.isActive ? styles.customTabActive : ""
                  }`}
                  style={{
                    backgroundColor: item.isActive
                      ? "#fff"
                      : item.style.bgColor,
                  }}
                  onClick={() => handleChange(item.key)}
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
                        color: item.isActive ? "#3d5af1" : "#6B6767",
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
    </div>
  );
};

export default WorkPreview;
