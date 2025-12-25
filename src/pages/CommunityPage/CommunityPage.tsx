import { useState } from "react";
import {
  Layout,
  Menu,
  Button,
  Input,
  Card,
  Row,
  Col,
  Typography,
  Image,
} from "antd";
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  SearchOutlined,
  FolderOutlined,
} from "@ant-design/icons";
import { Avatar } from "../../components/Avatar";
import "./CommunityPage.css"; // 自定义样式文件

const { Header, Sider, Content } = Layout;
const { Title, Text, Paragraph } = Typography;

// 菜单数据（匹配设计稿的层级和名称）
const menuItems = [
  {
    key: "life",
    label: "生活",
    // icon: <FolderOutlined />,
    children: [
      { key: "learning", label: "Learning" },
      {
        key: "career",
        label: "Career",
        children: [
          { key: "resume", label: "Resume Formatting" },
          { key: "wording", label: "Wording Enhancement" },
          { key: "mock", label: "Mock Interviewer" },
          { key: "job", label: "Job Matching Analysis" },
        ],
      },
    ],
  },
  { key: "creative", label: "学习" },
  { key: "business", label: "职业" },
  { key: "engineering", label: "创造" },
  { key: "finance", label: "商业" },
  { key: "health", label: "工程" },
  {
    key: "travel",
    label: "金融与法律",
    children: [
      { key: "itinerary", label: "Itinerary Generator" },
      { key: "budget", label: "Travel Budget Assistant" },
      { key: "packing", label: "Packing List Generator" },
      { key: "route", label: "Sightseeing Route Planner" },
      { key: "reco", label: "Recommendations" },
      { key: "events", label: "Local Events Organizer" },
      { key: "rental", label: "Rental Comparison Tool" },
      { key: "moving", label: "Moving Services Guide" },
    ],
  },
  { key: "social", label: "健康" },
];

// 卡片数据
const cardList = Array(4).fill({
  title: "Basecamp 风格项目管理",
  desc: "描述: 此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。描述: 此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。此处省略1万字。",
  image:
    "https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png",

  avatar: "https://d26rgfbarpilag.cloudfront.net/avatars/Frame_2.png",
});

export interface CommunityPageProps {}
export function CommunityPage({}: CommunityPageProps) {
  const [collapsed, setCollapsed] = useState(false); // 控制侧边栏折叠/展开

  return (
    <Layout style={{ minHeight: "100vh" }}>
      {/* 左侧侧边栏：定制展开/折叠样式 */}
      <Sider
        trigger={null}
        collapsible
        collapsed={collapsed}
        width={229}
        className="custom-sider"
      >
        {/* 侧边栏头部：ONES Logo + 折叠按钮 */}
        <div className="sider-header">
          {!collapsed && (
            <div className="ones-logo">
              <span>ONES</span>
            </div>
          )}
          <Button
            type="text"
            icon={collapsed ? <ArrowLeftOutlined /> : <ArrowRightOutlined />}
            onClick={() => setCollapsed(!collapsed)}
            className="collapse-btn"
          />
        </div>

        <div className="category-title">
          <FolderOutlined style={{ marginRight: 8 }} onClick={() => {}} />
          {!collapsed && <span>分类</span>}
        </div>
        {/* 菜单：折叠时仅显示图标，展开时显示完整层级 */}
        {!collapsed && (
          <Menu
            mode="inline"
            items={menuItems}
            className="custom-menu"
            // expandIcon={({ isOpen }) =>
            //   isOpen ? <CaretDownOutlined /> : <CaretRightOutlined />
            // }
            style={{ borderRight: 0, marginTop: 16 }}
          />
        )}
      </Sider>

      <Layout>
        {/* 主内容区域 */}
        <Content className="content">
          {/* 顶部搜索栏 */}
          <Header className="comm-header">
            <Input
              placeholder="Search for sth"
              // value={searchText}
              // onChange={(e) => setSearchText(e.target.value)}
              // onPressEnter={() => onSearch(searchText)}
              suffix={<SearchOutlined style={{ color: "#999" }} />}
              className="comm-search-input"
            />
          </Header>
          {/* 标题模块 */}
          <div className="title-section">
            <Title level={2} style={{ fontSize: "2.5rem" }}>
              注重交付质量的低门槛AI多智能体协作平台
            </Title>
            <Paragraph style={{ fontSize: "20px" }}>
              我们是注重交付质量的低门槛多智能体协作平台，结果可追溯，专业。
            </Paragraph>
            <div className="btn-container">
              <button className="gradient-btn">前往了解 →</button>
            </div>
            {/* <Button type="primary" size="middle" icon={<SearchOutlined />}>
              前往了解 →
            </Button> */}
          </div>
          <div className="comm-line-text">Ones团队精选案例</div>
          {/* 卡片列表 */}
          <Row gutter={[24, 24]} className="card-list">
            {cardList.map((item, index) => (
              <Col key={index} xs={24} sm={12} md={6}>
                <Card
                  cover={
                    <Image
                      alt="card-img"
                      src={item.image}
                      style={{
                        height: 372,
                        objectFit: "cover",
                        borderRadius: "30px",
                      }}
                    />
                  }
                  hoverable
                  className="custom-card"
                >
                  <div style={{display:"flex",justifyContent:"flex-space-evenly"}}>
                    <Button>网站</Button>
                    <Button>ChatGPT 5</Button>
                    <Avatar src={item?.avatar} alt={item?.avatar} />
                  </div>
                  <Text strong>{item.title}</Text>
                  <Paragraph size="small" ellipsis={{ rows: 2 }}>
                    {item.desc}
                  </Paragraph>
                </Card>
              </Col>
            ))}
          </Row>
        </Content>
      </Layout>
    </Layout>
  );
}

export default CommunityPage;
