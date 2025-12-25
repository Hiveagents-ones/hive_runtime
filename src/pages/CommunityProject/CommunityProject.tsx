import { useState } from "react";
import { Col, Row, Input, Avatar } from "antd";
import { SearchOutlined, HeartFilled } from "@ant-design/icons";
import styles from "./CommunityProject.module.css";
import type { projectItemProps } from "@/type/community";
import CommunityBgImg from "@/assets/community-bg.png";
import { projectList } from "@/data/MockCommunity";
import ProjectDetail from "./ProjectDetail";

const CommunityProject = () => {
  const [searchText, setSearchText] = useState("");
  const [projectListParams, setProjectList] =
    useState<projectItemProps[]>(projectList);

  const onSearch = (value: string) => {
    console.log("搜索内容:", value);
  };

  const changeProjectLiked = (id: number) => {
    const newProjectList = projectListParams.map((item) => {
      if (item.id === id) {
        item.liked = !item.liked;
      }
      return item;
    });
    setProjectList(newProjectList);
  };

  return (
    <div
      className={styles.communityProjectContainer}
      style={{ backgroundImage: `url(${CommunityBgImg})` }}
    >
      {/* <ProjectDetail /> */}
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
            return (
              <Col lg={{ span: 6 }} xs={{ span: 24 }} key={item.id}>
                <div className={styles.projectItem}>
                  <div className={styles.projectItemContent}>
                    <div
                      className={`${styles.likedContent} ${
                        item.liked ? styles.liked : ""
                      }`}
                      onClick={() => changeProjectLiked(item.id)}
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
                      <div className={styles.projectDesc}>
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
