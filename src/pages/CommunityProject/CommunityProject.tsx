import { useState, useRef, useEffect } from "react";
import { Col, Row, Input, Avatar } from "antd";
import { SearchOutlined, HeartFilled } from "@ant-design/icons";
import styles from "./CommunityProject.module.css";
import type { projectItemProps } from "@/type/community";
import CommunityBgImg from "@/assets/community-bg.png";
import { projectList } from "@/data/MockCommunity";

const CommunityProject = () => {
  const [searchText, setSearchText] = useState("");
  const [projectListParams, setProjectList] =
    useState<projectItemProps[]>(projectList);
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<number | null>(null);

  const onSearch = (value: string) => {
    console.log("搜索内容:", value);
  };

  const changeProjectLiked = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const newProjectList = projectListParams.map((item) => {
      if (item.id === id) {
        item.liked = !item.liked;
      }
      return item;
    });
    setProjectList(newProjectList);
  };

  const handleProjectHover = (id: number) => {
    // 清除之前的定时器
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    setActiveProjectId(id);
  };

  const handleProjectLeave = () => {
    // 鼠标离开时，设置一个延迟关闭
    // 这样用户有足够时间点击其他地方
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = setTimeout(() => {
      // 这里我们不自动关闭，只通过点击外部关闭
    }, 100);
  };

  // 点击项目本身不做任何事（不关闭）
  const handleProjectClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    // 项目点击时不做任何事，保持展开状态
  };

  // 点击容器外部时关闭所有展开状态
  const handleClickOutside = (e: MouseEvent) => {
    if (
      containerRef.current &&
      !containerRef.current.contains(e.target as Node)
    ) {
      setActiveProjectId(null);
    }
  };

  // 在容器内部点击但不是点击项目时，也关闭展开状态
  const handleContainerClick = (e: React.MouseEvent) => {
    // 如果点击的不是项目卡片（检查是否有 project-item 类名）
    const target = e.target as HTMLElement;
    const isClickingProject = target.closest(`.${styles.projectItem}`);

    if (!isClickingProject) {
      setActiveProjectId(null);
    }
  };

  useEffect(() => {
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  return (
    <div
      className={styles.communityProjectContainer}
      style={{ backgroundImage: `url(${CommunityBgImg})` }}
      ref={containerRef}
      onClick={handleContainerClick}
    >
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
        <Row gutter={16} className={styles.projectList}>
          {projectListParams.map((item) => {
            const isActive = activeProjectId === item.id;
            return (
              <Col lg={{ span: 6 }} xs={{ span: 24 }} key={item.id}>
                <div
                  className={`${styles.projectItem} ${
                    isActive ? styles.projectItemActive : ""
                  }`}
                  onMouseEnter={() => handleProjectHover(item.id)}
                  onMouseLeave={handleProjectLeave}
                  onClick={handleProjectClick}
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
                    <img src={item.imgSrc} className={styles.projectItemImg} />
                    <div className={styles.projectTaginfo}>
                      <div className={styles.projectTagList}>
                        {item.tagList.map((tag, index) => {
                          return (
                            <div className={styles.projectTag} key={index}>
                              {tag}
                            </div>
                          );
                        })}
                      </div>
                      <Avatar.Group>
                        {item.avatarList.map((avatar, index) => {
                          return (
                            <Avatar
                              key={index}
                              src={avatar}
                              style={{ background: "#e2f4e8" }}
                            />
                          );
                        })}
                      </Avatar.Group>
                    </div>
                    <div className={styles.projectDetail}>
                      <div className={styles.projectTitle}>{item.name}</div>
                      <div
                        className={`${styles.projectDesc} ${
                          isActive ? styles.projectDescExpanded : ""
                        }`}
                      >
                        Describe: {item.description}
                      </div>
                    </div>
                  </div>
                </div>
              </Col>
            );
          })}
        </Row>
      </div>
    </div>
  );
};

export default CommunityProject;
