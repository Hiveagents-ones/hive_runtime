import { useState, useRef, useEffect, useCallback } from "react";
import { Col, Row, Input, Avatar } from "antd";
import { SearchOutlined, HeartFilled } from "@ant-design/icons";
import styles from "./CommunityProject.module.css";
import type { MenuProps } from "antd";
import type { projectItemProps, PositionProps } from "@/type/community";
import communityBgImg from "@/assets/community-bg.png";
import communityBgDarkImg from "@/assets/community-bg-dark.png";
import { projectList } from "@/data/MockCommunity";
import ProjectDetail from "./ProjectDetail";
import AgentDetail from "./AgentDetail";
import { MenuModule } from "@/components/MenuModule/MenuModule";
import { useDarkMode } from "@/hook/useDarkMode";

const CommunityProject = () => {
  const isDarkMode = useDarkMode();
  const [searchText, setSearchText] = useState("");
  const [projectListParams, setProjectList] =
    useState<projectItemProps[]>(projectList);
  const [clickedProjectId, setClickedProjectId] = useState<number | null>(null);
  const [clickedPosition, setClickedPosition] = useState<PositionProps | null>(
    null
  );
  const [clickedProjectData, setClickedProjectData] =
    useState<projectItemProps | null>(null);
  const [cardAnimateActive, setCardAnimateActive] = useState(false);
  const [showAgentDetail, setShowAgentDetail] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const maskOverlayRef = useRef<HTMLDivElement>(null);
  const projectListRef = useRef<HTMLDivElement>(null);
  const globalCardRef = useRef<HTMLDivElement>(null);
  const agentDetailRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<number, HTMLDivElement>>({});
  const [clickedCardOriginalWidth, setClickedCardOriginalWidth] =
    useState<number>(280);
  // 点赞动画效果
  const [clickAnimation, setClickAnimation] = useState<number | null>(null);
  const [pulseAnimation, setPulseAnimation] = useState<number | null>(null);

  const calculateClickedPosition = useCallback(
    (itemId: number): PositionProps | null => {
      const itemElement = itemRefs.current[itemId];
      const listElement = projectListRef.current;

      if (!itemElement || !listElement) return null;

      const itemRect = itemElement.getBoundingClientRect();
      const listRect = listElement.getBoundingClientRect();
      const relativeTop = itemRect.top - listRect.top;

      const allItems = Array.from(
        listElement.querySelectorAll(
          `.${styles.projectItem}:not(.${styles.hovered})`
        )
      );
      const currentItemIndex = allItems.findIndex((el) => el === itemElement);

      if (currentItemIndex === -1) return null;

      const itemWidth = itemRect.width;
      const listWidth = listRect.width;
      const gap = 16;
      const itemsPerRow = Math.max(
        1,
        Math.floor((listWidth + gap) / (itemWidth + gap))
      );

      const rowIndex = Math.floor(currentItemIndex / itemsPerRow);
      const rowItems = allItems.slice(
        rowIndex * itemsPerRow,
        (rowIndex + 1) * itemsPerRow
      );
      if (rowItems.length === 0) return null;

      const firstInRowElement = rowItems[0] as HTMLElement;
      const firstInRowRect = firstInRowElement.getBoundingClientRect();
      const firstInRowLeft = firstInRowRect.left - listRect.left;

      const rowWidth =
        rowItems.length * itemWidth + (rowItems.length - 1) * gap;

      const listStyle = window.getComputedStyle(listElement);
      const listPaddingLeft = parseFloat(listStyle.paddingLeft) || 0;
      const listPaddingRight = parseFloat(listStyle.paddingRight) || 0;
      const availableWidth = listWidth - listPaddingLeft - listPaddingRight;

      let targetLeft: number;
      if (rowWidth < availableWidth) {
        targetLeft = availableWidth - itemWidth - listPaddingRight;
      } else {
        const lastItemIndexInRow = rowItems.length - 1;
        const isLastInRow = rowItems[rowItems.length - 1] === itemElement;

        if (isLastInRow) {
          targetLeft = firstInRowLeft + lastItemIndexInRow * (itemWidth + gap);
        } else {
          targetLeft = firstInRowLeft + lastItemIndexInRow * (itemWidth + gap);
        }
      }

      const viewportTop = listRect.top + relativeTop;
      const viewportLeft = listRect.left + targetLeft;
      return {
        top: relativeTop,
        left: targetLeft,
        viewportTop,
        viewportLeft,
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

      // 设置点击动画
      setClickAnimation(id);

      setProjectList((prevList) => {
        const newList = prevList.map((item) =>
          item.id === id ? { ...item, liked: !item.liked } : item
        );

        const newItem = newList.find((item) => item.id === id);
        const isLiked = newItem?.liked;

        // 如果是点赞操作，添加脉动动画
        if (isLiked) {
          setPulseAnimation(id);
          // 3秒后清除脉动动画类
          setTimeout(() => {
            setPulseAnimation(null);
          }, 600);
        }

        if (id === clickedProjectId) {
          setClickedProjectData(newItem || null);
        }

        return newList;
      });

      // 300ms后清除点击动画类
      setTimeout(() => {
        setClickAnimation(null);
      }, 300);
    },
    [clickedProjectId]
  );

  const handleProjectClick = useCallback(
    (id: number, e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();

      if (clickedProjectId === id) {
        setCardAnimateActive(false);
        setShowAgentDetail(false);

        setTimeout(() => {
          setClickedProjectId(null);
          setClickedPosition(null);
          setClickedProjectData(null);
          setClickedCardOriginalWidth(280); // 重置
        }, 400);
      } else {
        const projectData = projectListParams.find((item) => item.id === id);
        if (!projectData) return;

        // 在点击时获取并保存原始宽度
        const itemElement = itemRefs.current[id];
        if (itemElement) {
          const originalWidth = itemElement.offsetWidth;
          setClickedCardOriginalWidth(originalWidth);
        }

        const newPosition = calculateClickedPosition(id);

        setShowAgentDetail(false);
        setClickedProjectId(id);
        setClickedPosition(newPosition);
        setClickedProjectData(projectData);

        setTimeout(() => {
          setCardAnimateActive(true);
        }, 50);
      }
    },
    [clickedProjectId, calculateClickedPosition, projectListParams]
  );

  // 统一的关闭所有函数
  const closeAll = useCallback(
    (immediate = false) => {
      // 如果有AgentDetail，同时关闭AgentDetail和ProjectDetail
      if (showAgentDetail) {
        // 立即关闭所有，不经过中间状态
        setShowAgentDetail(false);
        setCardAnimateActive(false);

        // 不需要等待动画，立即重置所有状态
        if (immediate) {
          setClickedProjectId(null);
          setClickedPosition(null);
          setClickedProjectData(null);
        } else {
          setTimeout(() => {
            setClickedProjectId(null);
            setClickedPosition(null);
            setClickedProjectData(null);
          }, 400);
        }
      } else if (clickedProjectId) {
        // 只有ProjectDetail，关闭ProjectDetail和卡片
        setCardAnimateActive(false);

        if (immediate) {
          setClickedProjectId(null);
          setClickedPosition(null);
          setClickedProjectData(null);
          setShowAgentDetail(false);
        } else {
          setTimeout(() => {
            setClickedProjectId(null);
            setClickedPosition(null);
            setClickedProjectData(null);
            setShowAgentDetail(false);
          }, 400);
        }
      }
    },
    [showAgentDetail, clickedProjectId]
  );

  // 遮罩层点击处理 - 总是关闭所有
  const handleMaskClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();

      // 检查是否点击了AgentLink
      const target = e.target as HTMLElement;
      const isClickingAgentLink = target.closest(`.${styles.agentLink}`);
      if (isClickingAgentLink) {
        return; // 如果是AgentLink，不处理
      }

      // 直接关闭，不经过中间状态
      closeAll(true); // 立即关闭
    },
    [closeAll]
  );

  // 切换Agent详情
  const toggleAgentDetail = useCallback(
    (e?: React.MouseEvent) => {
      if (e) {
        e.stopPropagation();
        e.preventDefault();
      }

      if (showAgentDetail) {
        // 当前显示AgentDetail，要返回到ProjectDetail完整状态
        setShowAgentDetail(false);
        // 显示卡片
        setTimeout(() => {
          if (clickedProjectId) {
            setCardAnimateActive(true);
          }
        }, 50);
      } else {
        // 当前显示完整ProjectDetail，要打开AgentDetail
        setCardAnimateActive(false);
        // 延迟打开AgentDetail，确保卡片隐藏动画完成
        setTimeout(() => {
          setShowAgentDetail(true);
        }, 300);
      }
    },
    [showAgentDetail, clickedProjectId]
  );

  // 点击外部关闭处理
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const isClickingMask = maskOverlayRef.current?.contains(target);
      const isClickingAgentDetail = agentDetailRef.current?.contains(target);
      const isClickingGlobalCard = globalCardRef.current?.contains(target);
      const isClickingProjectDetail = target.closest(
        `.${styles.projectDetailContainer}`
      );
      const isClickingAgentLink = target.closest(`.${styles.agentLink}`);

      // 如果点击了AgentLink，不处理
      if (isClickingAgentLink) {
        return;
      }

      // 点击遮罩层 - 直接关闭所有
      if (isClickingMask) {
        closeAll(true);
        return;
      }

      // 如果点击了ProjectDetail区域，不处理（除了遮罩层）
      if (isClickingProjectDetail && !isClickingMask) {
        return;
      }

      // 如果点击了AgentDetail区域，不处理
      if (isClickingAgentDetail) {
        return;
      }

      // 如果点击了全局卡片且显示AgentDetail，返回到完整状态
      if (isClickingGlobalCard && showAgentDetail) {
        setShowAgentDetail(false);
        setTimeout(() => {
          if (clickedProjectId) {
            setCardAnimateActive(true);
          }
        }, 50);
        return;
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [closeAll, showAgentDetail, clickedProjectId]);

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

  const renderProjectItems = useCallback(() => {
    return projectListParams.map((item) => {
      if (item.id === clickedProjectId) return null;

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
              } ${clickAnimation === item.id ? styles.clicked : ""} ${
                pulseAnimation === item.id && item.liked ? styles.pulse : ""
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

  const renderGlobalClickedCard = useCallback(() => {
    // 只有当有点击的卡片数据且不显示AgentDetail时才显示卡片
    if (
      !clickedProjectId ||
      !clickedPosition ||
      !clickedProjectData ||
      showAgentDetail
    )
      return null;
    // 使用保存的原始宽度
    const globalCardStyle: React.CSSProperties = {
      position: "fixed",
      top: `${clickedPosition.viewportTop}px`,
      left: `${clickedPosition.viewportLeft}px`,
      zIndex: 9999,
      width: `${clickedCardOriginalWidth}px`,
      minWidth: `${clickedCardOriginalWidth}px`,
      height: "420px",
      pointerEvents: "auto",
      transform: "translateZ(0)",
      transition: "all 0.6s cubic-bezier(0.25, 1, 0.5, 1)",
    };

    return (
      <div
        ref={globalCardRef}
        className={`${styles.projectItem} ${styles.hovered} ${
          cardAnimateActive ? styles.active : ""
        }`}
        style={globalCardStyle}
        onClick={(e) => {
          e.stopPropagation();
          if (showAgentDetail) {
            setShowAgentDetail(false);
            setTimeout(() => {
              setCardAnimateActive(true);
            }, 50);
          }
        }}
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
    showAgentDetail,
  ]);

  const handMenu: MenuProps["onClick"] = (e) => {
    console.log("click ", e);
  };

  return (
    <div
      className={styles.communityProjectContainer}
      style={{
        backgroundImage: isDarkMode
          ? `url(${communityBgDarkImg})`
          : `url(${communityBgImg})`,
      }}
      ref={containerRef}
    >
      {/* 左侧侧边栏 */}
      <MenuModule handMenu={handMenu} />
      {/* 遮罩层 */}
      <div
        ref={maskOverlayRef}
        className={`${styles.hoverOverlay} ${
          clickedProjectId || showAgentDetail ? styles.active : ""
        }`}
        onClick={handleMaskClick}
      />

      {/* 全局选中卡片 */}
      {renderGlobalClickedCard()}

      {/* 项目详情层 */}
      <div
        className={`${styles.projectDetailWrapper} ${
          clickedProjectId || showAgentDetail ? styles.active : ""
        } ${showAgentDetail ? styles.showInfoOnly : ""}`}
      >
        <ProjectDetail
          showAgentDetail={showAgentDetail}
          onToggleAgentDetail={toggleAgentDetail}
        />
      </div>

      {/* Agent详情层 */}
      <div
        ref={agentDetailRef}
        className={`${styles.agentDetailWrapper} ${
          showAgentDetail ? styles.active : ""
        }`}
      >
        <AgentDetail />
      </div>

      {/* 主体内容 */}
      <div className={styles.communityProjectBody}>
        <Row className={styles.search}>
          <Col lg={{ span: 8 }} xs={{ span: 20 }}>
            <Input
              placeholder="输入搜索的内容"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onPressEnter={() => onSearch(searchText)}
              suffix={
                <SearchOutlined
                  style={{
                    color: "#333",
                    fontSize: "25px",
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
            clickedProjectId || showAgentDetail ? styles.maskActive : ""
          }`}
        >
          {renderProjectItems()}
        </div>
      </div>
    </div>
  );
};

export default CommunityProject;
