import { useState } from "react";
import { Layout, Menu, Button } from "antd";
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  FolderOutlined,
  RightOutlined,
  DownOutlined,
} from "@ant-design/icons";
import logoDay from "../../../src/assets/logo-day.png";
import "./MenuModule.css"; // 自定义样式文件

const { Sider } = Layout;

// 菜单数据（匹配设计稿的层级和名称）
const menuItems = [
  {
    key: "life",
    label: "生活",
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

export interface MenuModuleProps {
  handMenu: any;
}
export function MenuModule({ handMenu }: MenuModuleProps) {
  const [collapsed, setCollapsed] = useState(false); // 控制侧边栏折叠/展开

  return (
    <Sider
      trigger={null}
      collapsible
      collapsed={collapsed}
      width={269}
      className="custom-sider"
    >
      {/* 侧边栏头部：ONES Logo + 折叠按钮 */}
      <div className="sider-header">
        {!collapsed && (
          <div className="ones-logo">
            <img src={logoDay}></img>
            <span>ONES</span>
          </div>
        )}
        <Button
          type="text"
          icon={
            collapsed ? (
              <ArrowLeftOutlined className="custom-menu-icon" />
            ) : (
              <ArrowRightOutlined className="custom-menu-icon" />
            )
          }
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
          onClick={(e) => handMenu(e)}
          className="custom-menu"
          expandIcon={({ isOpen }) =>
            isOpen ? (
              <DownOutlined className="custom-menu-icon" />
            ) : (
              <RightOutlined className="custom-menu-icon" />
            )
          }
          style={{ borderRight: 0, marginTop: 16 }}
        />
      )}
    </Sider>
  );
}

export default MenuModule;
