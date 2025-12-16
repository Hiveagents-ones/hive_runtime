import {
  Button,
  Input,
  Typography,
  message as messageAnt,
  Radio,
  Space,
  Modal,
} from "antd";
import { useState, useCallback, useEffect } from "react";
import logoDay from "../../assets/logo-day.png";
import logoNight from "../../assets/logo-night.png";
import { useNavigate, useLocation } from "react-router-dom";
import type { Message, Requirement } from "../../components";
import { AnimatedThemeToggler } from "../../components";
import {
  UserOutlined,
  LockOutlined,
  AppleOutlined,
  WechatOutlined,
  GithubOutlined,
} from "@ant-design/icons";
import "./StartUsingPage.css"; // 样式文件
const { Text } = Typography;

/**
 * StartUsingPage - 首页
 */
export interface StartUsingPageProps {}
export function StartUsingPage({}: StartUsingPageProps) {
  const [messageApi, contextHolder] = messageAnt.useMessage();
  const navigate = useNavigate();
  const location = useLocation();
  const [isDark, setIsDark] = useState(false);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const phoneReg = /^1[3-9]\d{9}$/;
  const defaultLogo = isDark ? logoNight : logoDay;

  const theme = isDark ? "dark" : "light";
  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };

  useEffect(() => {
    const updateTheme = () => {
      setIsDark(document.documentElement.classList.contains("theme-dark"));
    };

    updateTheme();
    const observer = new MutationObserver(updateTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => observer.disconnect();
  }, []);
  // 登录/激活逻辑
  const handleLogin = () => {
    navigate("/homePage", {
      state: { messages, requirements },
    });

    if (!phone || !code) {
      messageApi.warning("请填写手机号和验证码");
      setPhone("");
      return;
    }
    if (phoneReg.test(phone)) {
      // 模拟验证码错误的情况（实际应调用接口）
      if (code !== "1234") {
        setCodeError(true);
        setIsModalOpen(false);
      } else {
        setCodeError(false);
        messageApi.success("账号激活成功！");
        setIsModalOpen(false);
      }
    } else {
      messageApi.warning("请输入正确的手机号码");
      setPhone("");
      setCode("");
    }
  };

  // 获取验证码（模拟）
  const handleGetCode = () => {
    if (!phone) {
      messageApi.warning("请先输入手机号");
      // messageAnt.warning("请先输入手机号");
      return;
    }
    messageApi.success("验证码已发送（模拟）");
  };
 
  const handleOk = () => {
    setIsModalOpen(false);
  };

  const handleCancel = () => {
    setIsModalOpen(false);
  };

  const modalStyles = {
    content: {
      backgroundColor: "var(--color-bg-modal)",
    },
  };
  return (
    <div className="page-container">
      {contextHolder}
      <Modal
        // title="Basic Modal"
        closable={{ "aria-label": "Custom Close Button" }}
        open={isModalOpen}
        onOk={handleOk}
        width={900}
        footer={null}
        onCancel={handleCancel}
        styles={modalStyles}
        style={{ position: "absolute", top: "200px", right: "50px" }}
      >
        {/* 表单区域 */}
        <div className="login-card">
          <div className="login-title">欢迎回来</div>

          {/* 手机号输入框 */}
          <Input
            prefix={<UserOutlined className="login-card-input" />}
            placeholder="请输入手机号"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="login-input"
          />

          {/* 验证码输入框 + 获login取按钮 */}
          <div className="login-wrapper">
            <Input
              className="login-wrapper-input"
              prefix={<LockOutlined className="login-card-input" />}
              placeholder="请输入验证码"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setCodeError(false); // 输入时清除错误
              }}
            />{" "}
            <Button onClick={handleGetCode} className="code-btn">
              Get verify code
            </Button>
          </div>

          {/* 验证码错误提示（条件显示） */}
          {/* <Text className="error-text">验证码有误，请重试。</Text> */}
          {codeError && (
            <Text className="error-text">验证码有误，请重试。</Text>
          )}

          {/* 登录按钮 */}
          <Button type="primary" className="login-btn" onClick={handleLogin}>
            Login
          </Button>

          {/* 记住我 */}
          <div>
            <Radio className="remember-Radio"> </Radio>
          </div>
          {/* 第三方登录 */}
          <Space className="login-third-party">
            <AppleOutlined className="third-icon" />
            <WechatOutlined className="third-icon" />
            <GithubOutlined className="third-icon" />
          </Space>
        </div>

        {/* 底部协议 */}
        <Text className="login-agreement-text">
          By signing up, you agree to the
          <a href="#" className="link">
            {" "}
            User Agreement
          </a>{" "}
          &
          <a href="#" className="link">
            {" "}
            Privacy Policy
          </a>
        </Text>
      </Modal>
      {/* 左侧区域 */}

      <div className="left-section">
        <div className="logo">ONCS</div>
        <div className="debug-text">
          <p style={{ fontWeight: "bold" }}>我们是</p>
          <p>注重交付质量的低门槛多智能</p>
          <p>体协作平台</p>
        </div>
      </div>
      <div style={{ position: "fixed", top: "30px", right: "30px" }}>
        <AnimatedThemeToggler />
      </div>
      {/* 右侧区域 */}
      <div className="right-section">
        {/* <div className="content-wrapper">
          <h2
            style={{
              fontWeight: "bold",
              fontSize: "30px",
              color: "var(--color-text-link)",
            }}
          >
            开始使用
          </h2>  
          <Button
            type="primary"
            className="start-btn"
            onClick={() => showModal()}
          >
            登录
          </Button>
        </div> */}
        <div className="content-wrapper">
          <div className="login-title">欢迎回来</div>
          <Input
            prefix={<UserOutlined className="login-card-input" />}
            placeholder="请输入手机号"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="login-input"
          />

          {/* 验证码输入框 + 获login取按钮 */}
          <div className="login-wrapper">
            <Input
              className="login-wrapper-input"
              prefix={<LockOutlined className="login-card-input" />}
              placeholder="请输入验证码"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setCodeError(false); // 输入时清除错误
              }}
            />{" "}
            <Button onClick={handleGetCode} className="code-btn">
              获取验证码
            </Button>
          </div>

          {/* 验证码错误提示（条件显示） */}
          {codeError && (
            <Text className="error-text">验证码有误，请重试。</Text>
          )}

          {/* 登录按钮 */}
          <Button type="primary" className="login-btn" onClick={handleLogin}>
            登录
          </Button>

         <div className="split-line-text">其他方式登录</div>
          {/* 第三方登录 */}
          <Space className="third-party-page">
            <AppleOutlined className="third-icon-page" />
            <WechatOutlined className="third-icon-page" />
            <GithubOutlined className="third-icon-page" />
          </Space>
          {/* <Button
            type="primary"
            className="start-btn"
            onClick={() => showModal()}
          >
            登录
          </Button> */}
        </div>

        <div className="footer">
          <div className="start-image-page">
            <img src={defaultLogo} alt="Logo" className="start-image" />
          </div>
          <span>使用条款</span> |<span>隐私政策</span>
        </div>
      </div>
    </div>
  );
}

export default StartUsingPage;
