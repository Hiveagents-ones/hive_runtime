import { useState, useCallback } from "react";
import {
  Layout,
  Button,
  Input,
  Card,
  Row,
  Col,
  Typography,
  Image,
  Avatar,
} from "antd";
import { SearchOutlined } from "@ant-design/icons";
import { MenuModule } from "../../components/MenuModule";
import ProjectItem from "@/components/ProjectItem/ProjectItem";
import type { projectItemProps } from "@/type/community";
import { projectList } from "@/data/MockCommunity";
import loveHoverIcon from "../../../src/assets/love-hover-icon.png";
import loveIcon from "../../../src/assets/love-icon.png";
import Vector1 from "../../../src/assets/Vector1.png";
import Vector2 from "../../../src/assets/Vector2.png";
import Vector3 from "../../../src/assets/Vector3.png";
import Vector4 from "../../../src/assets/Vector4.png";
import Vector5 from "../../../src/assets/Vector5.png";
// import { WordRotate,SparklesText } from "../../components";
import type { MenuProps } from "antd";
import "./CommunityPage.css"; // 自定义样式文件

const { Header, Content } = Layout;
const { Title, Text, Paragraph } = Typography;

// 卡片数据
// const cardList = Array(4).fill({
//   id: "1",
//   name: "Basecamp 风格项目管理",
//   description:
//     "描述: 此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。描述: 此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。",
//   imgSrc:
//     "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",
//   avatarList: [
//     "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_2.png",
//     "https://api.dicebear.com/7.x/miniavs/svg?seed=1",
//   ],
// });

export interface CommunityPageProps {}
export function CommunityPage({}: CommunityPageProps) {
  // const [isloveIcon, setIsloveIcon] = useState(-1); // 控制图片上的心
  const [searchText, setSearchText] = useState("");
  const [projectListParams, setProjectList] =
    useState<projectItemProps[]>(projectList);
  // const handleCardClick = (index: any) => {
  //   setIsloveIcon((prev) => (prev === index ? -1 : index));
  // };
  const handMenu: MenuProps["onClick"] = (e) => {
    console.log("click ", e);
  };
  const onSearch = (value: string) => {
    console.log("搜索内容:", value);
  };

  const handleProjectClick = () => {
    console.log("click project");
  };

  const changeProjectLiked = useCallback((id: number, e: React.MouseEvent) => {
    e.stopPropagation();

    setProjectList((prevList) => {
      const newList = prevList.map((item) =>
        item.id === id ? { ...item, liked: !item.liked } : item
      );
      return newList;
    });
  }, []);

  return (
    <Layout style={{ minHeight: "100vh" }}>
      {/* 左侧侧边栏 */}
      <MenuModule handMenu={handMenu} />
      <Layout>
        {/* 主内容区域 */}
        <Content className="content">
          {/* 顶部搜索栏 */}
          <Header className="comm-header">
            <Input
              placeholder="输入搜索的内容"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onPressEnter={() => onSearch(searchText)}
              suffix={<SearchOutlined style={{ color: "#999" }} />}
              className="comm-search-input"
            />
          </Header>
          {/* 标题模块 */}
          <div className="title-section">
            {/* <WordRotate
              words={[
                <Title
                  level={2}
                  style={{
                    fontSize: "2.5rem",
                    color: "var(--color-brand-primary-active)",
                  }}
                >
                  注重交付质量的低门槛AI多智能体协作平台
                </Title>,
                <Paragraph className="paragraph-text">
                  我们是注重交付质量的低门槛多智能体协作平台，结果可追溯，专业。
                </Paragraph>,
              ]}
            /> */}
            <div>
              <Title
                level={2}
                style={{
                  fontSize: "2.5rem",
                  color: "var(--color-brand-primary-active)",
                }}
              >
                注重交付质量的低门槛AI多智能体协作平台
              </Title>
              <Paragraph className="paragraph-text">
                我们是注重交付质量的低门槛多智能体协作平台，结果可追溯，专业。
              </Paragraph>
            </div>
            <div className="btn-container">
              {/* <SparklesText><button className="gradient-btn">前往了解 →</button></SparklesText> */}
              <img src={Vector1} />
              <button className="gradient-btn">前往了解 →</button>
              <img src={Vector5} />
              <img
                src={Vector4}
                style={{ position: "absolute", left: "130px", top: "70px" }}
              />
              <img
                src={Vector2}
                style={{ position: "absolute", left: "150px", top: "-5px" }}
              />
              <img
                src={Vector3}
                style={{ position: "absolute", left: "160px", top: "60px" }}
              />
            </div>
          </div>
          <div className="comm-line-text">Ones团队精选案例</div>
          {/* 卡片列表 */}
          <div className="card-list">
            {projectListParams.map((item, index) => (
              <div className="card-item" key={index}>
                <ProjectItem
                  id={item.id}
                  imgSrc={item.imgSrc}
                  name={item.name}
                  description={item.description}
                  tagList={item.tagList}
                  avatarList={item.avatarList}
                  liked={item.liked}
                  isHovered={true}
                  onClick={handleProjectClick}
                  onLikeClick={changeProjectLiked}
                />
              </div>
            ))}
          </div>
          {/* <Row gutter={[24, 24]} className="card-list">
            {cardList.map((item, index) => (
              <Col key={index} xs={24} sm={12} md={6}>
                <Card
                  style={{ backgroundColor: "var(--color-login-input)" }}
                  cover={
                    <div>
                      <Image
                        alt="card-img"
                        src={item.image}
                        style={{
                          height: 302,
                          width: 500,
                          objectFit: "cover",
                          borderRadius: "30px",
                        }}
                      />
                      <div
                        style={{
                          position: "absolute",
                          top: "30px",
                          left: "30px",
                        }}
                      >
                        <img
                          alt="card-img"
                          src={isloveIcon === index ? loveIcon : loveHoverIcon}
                        />
                      </div>
                    </div>
                  }
                  hoverable
                  className="custom-card"
                  onClick={() => handleCardClick(index)}
                >
                  <div className="custom-card-but">
                    <div>
                      <Button>网站</Button>
                      <Button>ChatGPT 5</Button>
                    </div>
                    <Avatar.Group>
                      {item?.avatarList.map(
                        (avatar: string, avatarIndex: any) => (
                          <Avatar
                            key={avatarIndex}
                            src={avatar}
                            style={{ background: "#e2f4e8" }}
                          />
                        )
                      )}
                    </Avatar.Group>
                  </div>
                  <Text strong style={{ fontSize: "17px" }}>
                    {item.title}
                  </Text>
                  <Paragraph
                    style={{
                      fontSize: "14px",
                      color: "#929393ff",
                      lineHeight: "28px",
                    }}
                    ellipsis={{ rows: 4 }}
                  >
                    {item.desc}
                  </Paragraph>
                </Card>
              </Col>
            ))}
          </Row> */}
        </Content>
      </Layout>
    </Layout>
  );
}

export default CommunityPage;
