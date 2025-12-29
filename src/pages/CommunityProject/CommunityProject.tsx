import { useState, useRef, useEffect, useCallback } from "react";
import { Col, Row, Input, Avatar } from "antd";
import { SearchOutlined, HeartFilled } from "@ant-design/icons";
import { DndContext } from "@dnd-kit/core";
import styles from "./CommunityProject.module.css";
import type { projectItemProps } from "@/type/community";
import CommunityBgImg from "@/assets/community-bg.png";
import { projectList } from "@/data/MockCommunity";
import ProjectDetail from "./ProjectDetail";
import AgentDetail from "./AgentDetail";

interface Position {
  top: number; // 相对列表容器的top
  left: number; // 相对列表容器的left
  viewportTop: number; // 转换后的视口top（用于fixed定位）
  viewportLeft: number; // 转换后的视口left（用于fixed定位）
}

const CommunityProject = () => {
  const [searchText, setSearchText] = useState("");
  const [projectListParams, setProjectList] =
    useState<projectItemProps[]>(projectList);
  const [clickedProjectId, setClickedProjectId] = useState<number | null>(null);
  const [clickedPosition, setClickedPosition] = useState<Position | null>(null);
  const [clickedProjectData, setClickedProjectData] =
    useState<projectItemProps | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const maskOverlayRef = useRef<HTMLDivElement>(null);
  const projectListRef = useRef<HTMLDivElement>(null);
  const globalCardRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<number, HTMLDivElement>>({});
  // 控制卡片动画激活状态
  const [cardAnimateActive, setCardAnimateActive] = useState(false);

  // 位置计算逻辑 + 新增视口坐标转换
  const calculateClickedPosition = useCallback(
    (itemId: number): Position | null => {
      const itemElement = itemRefs.current[itemId];
      const listElement = projectListRef.current;

      if (!itemElement || !listElement) return null;

      // 获取项目原始位置和尺寸
      const itemRect = itemElement.getBoundingClientRect();
      const listRect = listElement.getBoundingClientRect();

      // 计算相对列表容器的位置
      const relativeTop = itemRect.top - listRect.top;

      // 获取所有普通项目元素
      const allItems = Array.from(
        listElement.querySelectorAll(
          `.${styles.projectItem}:not(.${styles.hovered})`
        )
      );
      const currentItemIndex = allItems.findIndex((el) => el === itemElement);

      if (currentItemIndex === -1) return null;

      // 计算每行项目数
      const itemWidth = itemRect.width;
      const listWidth = listRect.width;
      const gap = 16;
      const itemsPerRow = Math.max(
        1,
        Math.floor((listWidth + gap) / (itemWidth + gap))
      );

      // 计算行号（0-based）
      const rowIndex = Math.floor(currentItemIndex / itemsPerRow);

      // 找到该行所有项目
      const rowItems = allItems.slice(
        rowIndex * itemsPerRow,
        (rowIndex + 1) * itemsPerRow
      );
      if (rowItems.length === 0) return null;

      // 获取该行第一个元素
      const firstInRowElement = rowItems[0] as HTMLElement;
      const firstInRowRect = firstInRowElement.getBoundingClientRect();
      const firstInRowLeft = firstInRowRect.left - listRect.left;

      // 计算该行的总宽度（包括间隙）
      const rowWidth =
        rowItems.length * itemWidth + (rowItems.length - 1) * gap;

      // 计算列表容器的可用宽度（减去内边距等）
      const listStyle = window.getComputedStyle(listElement);
      const listPaddingLeft = parseFloat(listStyle.paddingLeft) || 0;
      const listPaddingRight = parseFloat(listStyle.paddingRight) || 0;
      const availableWidth = listWidth - listPaddingLeft - listPaddingRight;

      // 计算所在行的最右侧位置
      let targetLeft: number;
      if (rowWidth < availableWidth) {
        // 行没有占满整行，计算最右侧位置
        targetLeft = availableWidth - itemWidth - listPaddingRight;
      } else {
        // 行已经占满整行，计算该行最后一个元素的位置
        const lastItemIndexInRow = rowItems.length - 1;
        const isLastInRow = rowItems[rowItems.length - 1] === itemElement;

        if (isLastInRow) {
          // 如果本来就是最后一个元素，保持当前位置
          targetLeft = firstInRowLeft + lastItemIndexInRow * (itemWidth + gap);
        } else {
          // 移动到所在行的最右侧
          targetLeft = firstInRowLeft + lastItemIndexInRow * (itemWidth + gap);
        }
      }

      const viewportTop = listRect.top + relativeTop; // 列表视口top + 相对列表的top
      const viewportLeft = listRect.left + targetLeft; // 列表视口left + 计算出的目标left
      return {
        top: relativeTop,
        left: targetLeft,
        viewportTop, // 转换后的视口top（用于fixed）
        viewportLeft, // 转换后的视口left（用于fixed）
      };
    },
    []
  );

  const onSearch = (value: string) => {
    console.log("搜索内容:", value);
  };

  const changeProjectLiked = useCallback(
    (id: number, e: React.MouseEvent) => {
      e.stopPropagation();
      setProjectList((prevList) => {
        const newList = prevList.map((item) =>
          item.id === id ? { ...item, liked: !item.liked } : item
        );
        if (id === clickedProjectId) {
          setClickedProjectData(newList.find((item) => item.id === id) || null);
        }
        return newList;
      });
    },
    [clickedProjectId]
  );

  const handleProjectClick = useCallback(
    (id: number, e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();

      if (clickedProjectId === id) {
        // 关闭时重置动画状态
        setCardAnimateActive(false);
        setTimeout(() => {
          setClickedProjectId(null);
          setClickedPosition(null);
          setClickedProjectData(null);
        }, 300); // 等待动画结束
      } else {
        const projectData = projectListParams.find((item) => item.id === id);
        if (!projectData) return;

        const newPosition = calculateClickedPosition(id);
        // console.log("点击项目ID:", id, "计算位置:", newPosition);

        // 先设置位置和数据，再激活动画
        setClickedProjectId(id);
        setClickedPosition(newPosition);
        setClickedProjectData(projectData);

        // 延迟激活动画（确保样式已更新）
        setTimeout(() => {
          setCardAnimateActive(true);
        }, 50);
      }
    },
    [clickedProjectId, calculateClickedPosition, projectListParams]
  );

  const handleCloseClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setClickedProjectId(null);
    setClickedPosition(null);
    setClickedProjectData(null);
  }, []);

  const handleMaskClick = useCallback(() => {
    setClickedProjectId(null);
    setClickedPosition(null);
    setClickedProjectData(null);
  }, []);

  // 点击外部关闭
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (!clickedProjectId) return;

      const target = e.target as HTMLElement;
      const isClickingMask = maskOverlayRef.current?.contains(target);
      const isClickingCloseButton = target.closest(`.${styles.closeButton}`);
      const isClickingGlobalCard = globalCardRef.current?.contains(target);

      if (isClickingCloseButton) return;
      if (isClickingGlobalCard) return;

      if (isClickingMask) {
        handleMaskClick();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [clickedProjectId, handleMaskClick]);

  // 保存项目元素引用
  const setItemRef = useCallback(
    (id: number, element: HTMLDivElement | null) => {
      if (element) {
        itemRefs.current[id] = element;
      } else {
        delete itemRefs.current[id];
      }
    },
    []
  );

  // 窗口大小变化重新计算位置
  useEffect(() => {
    const handleResize = () => {
      if (clickedProjectId) {
        const newPosition = calculateClickedPosition(clickedProjectId);
        setClickedPosition(newPosition);
      }
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [clickedProjectId, calculateClickedPosition]);

  // 渲染普通项目列表（隐藏选中的项目）
  const renderProjectItems = useCallback(() => {
    return projectListParams.map((item) => {
      if (item.id === clickedProjectId) return null; // 隐藏选中项

      return (
        <div
          key={item.id}
          ref={(el) => setItemRef(item.id, el)}
          className={styles.projectItem}
          onClick={(e) => handleProjectClick(item.id, e)}
          data-project-id={item.id}
        >
          <div className={styles.projectItemContent}>
            <div
              className={`${styles.likedContent} ${
                item.liked ? styles.liked : ""
              }`}
              onClick={(e) => changeProjectLiked(item.id, e)}
            >
              <HeartFilled />
            </div>
            <img
              src={item.imgSrc}
              className={styles.projectItemImg}
              alt={item.name}
            />
            <div className={styles.projectTaginfo}>
              <div className={styles.projectTagList}>
                {item.tagList.map((tag, tagIndex) => (
                  <div className={styles.projectTag} key={tagIndex}>
                    {tag}
                  </div>
                ))}
              </div>
              <Avatar.Group>
                {item.avatarList.map((avatar, avatarIndex) => (
                  <Avatar
                    key={avatarIndex}
                    src={avatar}
                    style={{ background: "#e2f4e8" }}
                  />
                ))}
              </Avatar.Group>
            </div>
            <div className={styles.projectDetail}>
              <div className={styles.projectTitle}>{item.name}</div>
              <div className={styles.projectDesc}>{item.description}</div>
            </div>
          </div>
        </div>
      );
    });
  }, [
    projectListParams,
    clickedProjectId,
    setItemRef,
    handleProjectClick,
    changeProjectLiked,
  ]);

  // 渲染全局层级的选中卡片（使用转换后的视口坐标）
  const renderGlobalClickedCard = useCallback(() => {
    if (!clickedProjectId || !clickedPosition || !clickedProjectData)
      return null;

    const globalCardStyle: React.CSSProperties = {
      position: "fixed",
      top: `${clickedPosition.viewportTop}px`,
      left: `${clickedPosition.viewportLeft}px`,
      zIndex: 9999,
      width: `calc(25% - 12px)`,
      minWidth: "280px",
      height: "420px",
      pointerEvents: "auto",
      transform: "translateZ(0)",
      transition: "all 0.6s cubic-bezier(0.25, 1, 0.5, 1)",
    };

    return (
      <div
        ref={globalCardRef}
        // 增加动画激活类名
        className={`${styles.projectItem} ${styles.hovered} ${
          cardAnimateActive ? styles.active : ""
        }`}
        style={globalCardStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.projectItemContent}>
          <div
            className={`${styles.likedContent} ${
              clickedProjectData.liked ? styles.liked : ""
            }`}
            onClick={(e) => changeProjectLiked(clickedProjectData.id, e)}
          >
            <HeartFilled />
          </div>
          <img
            src={clickedProjectData.imgSrc}
            className={styles.projectItemImg}
            alt={clickedProjectData.name}
          />
          <div className={styles.projectTaginfo}>
            <div className={styles.projectTagList}>
              {clickedProjectData.tagList.map((tag, tagIndex) => (
                <div className={styles.projectTag} key={tagIndex}>
                  {tag}
                </div>
              ))}
            </div>
            <Avatar.Group>
              {clickedProjectData.avatarList.map((avatar, avatarIndex) => (
                <Avatar
                  key={avatarIndex}
                  src={avatar}
                  style={{ background: "#e2f4e8" }}
                />
              ))}
            </Avatar.Group>
          </div>
          <div className={styles.projectDetail}>
            <div className={styles.projectTitle}>{clickedProjectData.name}</div>
            <div className={styles.projectDesc}>
              {clickedProjectData.description}
            </div>
          </div>
        </div>
      </div>
    );
  }, [
    clickedProjectId,
    clickedPosition,
    clickedProjectData,
    cardAnimateActive,
    changeProjectLiked,
  ]);

  return (
    <div
      className={styles.communityProjectContainer}
      style={{ backgroundImage: `url(${CommunityBgImg})` }}
      ref={containerRef}
    >
      {/* 遮罩层（z-index: 1000） */}
      <div
        ref={maskOverlayRef}
        className={`${styles.hoverOverlay} ${
          clickedProjectId ? styles.active : ""
        }`}
        onClick={handleMaskClick}
      />

      {/* 全局选中卡片（z-index: 9999） */}
      {renderGlobalClickedCard()}

      {/* 项目详情层 */}
      <div
        className={`${styles.projectDetailWrapper} ${
          clickedProjectId ? styles.active : ""
        }`}
      >
        <ProjectDetail />
      </div>
      {/* Agent详情层 */}
      {/* <AgentDetail /> */}
      {/* 主体内容 */}
      <div className={styles.communityProjectBody}>
        <Row className={styles.search}>
          <Col lg={{ span: 8 }} xs={{ span: 20 }}>
            <Input
              placeholder="Search for sth"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onPressEnter={() => onSearch(searchText)}
              suffix={
                <SearchOutlined
                  style={{
                    color: "#333",
                    fontSize: "25px",
                    paddingRight: "30px",
                  }}
                />
              }
              className={styles.customInput}
            />
          </Col>
        </Row>

        {/* 项目列表 */}
        <div
          ref={projectListRef}
          className={`${styles.projectList} ${
            clickedProjectId ? styles.maskActive : ""
          }`}
        >
          {renderProjectItems()}
        </div>
      </div>
    </div>
  );
};

export default CommunityProject;
