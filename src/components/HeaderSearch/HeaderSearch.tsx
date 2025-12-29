import { useCallback, useState } from "react";
import { Input, Badge, Avatar as AvataAnt, notification } from "antd";
import { SearchOutlined, HomeOutlined, BellOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useAppContext } from "../../contexts/AppContext";
import { Header, AnimatedThemeToggler, Avatar } from "../../components";
import type { Message, Requirement } from "../../components";
import "./HeaderSearch.css"; // 自定义样式文件

export interface HeaderSearchProps {}
export function HeaderSearch({}: HeaderSearchProps) {
  const { headerHidden } = useAppContext();
  const [api, contextHolder] = notification.useNotification();
  const [searchText, setSearchText] = useState("");
  const shouldFadeHeader = headerHidden;
  const navigate = useNavigate();
  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };
  const isMonitoringPage = location.pathname === "/monitoring";
  const handHome = useCallback(() => {
    navigate("/", {
      state: { messages, requirements },
    });
  }, [navigate, messages, requirements]);
  //消息提示弹框
  const openNotification = () => {
    api.open({
      message: (
        <div style={{ color: "var( --color-text-heading)" }}>
          Notification Title
        </div>
      ),
      description: (
        <div style={{ color: "var( --color-text-heading)" }}>
          This is the content of the notification. This is the content of the
          notification. This is the content of the notification
        </div>
      ),
      icon: (
        <div style={{ marginTop: "30px" }}>
          <Badge dot={true}>
            <BellOutlined
              style={{ fontSize: "22px", color: "var( --color-text-heading)" }}
            />
          </Badge>
        </div>
      ),
      onClick: () => {
        // 点击消息  跳转对应界面。
        console.log("Notification Clicked!");
      },
      style: {
        backgroundColor: "var(--color-brand-secondary-lightest)",
      },
    });
  };
  const onSearch = (value: string) => {
    console.log("搜索内容:", value);
  };
  return (
    <div
      // className={`header-wrapper ${
      //   shouldFadeHeader ? "header-wrapper--hidden" : ""
      // }`}
      className="header-wrapper"
    >
      {contextHolder}
      <Header
        onLogoClick={() => console.log("Logo clicked")}
        hidden={isMonitoringPage}
        right={
          <>
            <Input
              placeholder="Search for sth"
              allowClear
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onPressEnter={() => onSearch(searchText)}
              className="app-search"
              suffix={
                <SearchOutlined
                  style={{ fontSize: "25px", color: "#d9d9d9" }}
                />
              }
            />
            <AnimatedThemeToggler />
            <HomeOutlined
              style={{ color: "#4f4d4d", fontSize: "25px" }}
              onClick={() => handHome()}
            />
            <Badge dot={true}>
              <AvataAnt
                size={43}
                icon={<BellOutlined />}
                onClick={openNotification}
              />
            </Badge>
            <Avatar
              fallback="Meiko"
              onClick={() => console.log("Avatar clicked")}
            />
          </>
        }
      />
    </div>
  );
}

export default HeaderSearch;
