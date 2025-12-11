import { useState, useEffect } from "react";
import {
  Input,
  Button,
  Radio,
  Typography,
  Space,
  message as messageAnt,
} from "antd";
import {
  UserOutlined,
  LockOutlined,
  AppleOutlined,
  WechatOutlined,
  GithubOutlined,
} from "@ant-design/icons";
import "./LoginPage.css";
import logoDay from "../../assets/logo-day.png";
import logoNight from "../../assets/logo-night.png";
import { useNavigate, useLocation } from "react-router-dom";
import type { Message, Requirement } from "../../components";
const { Text } = Typography;
/**
 * LoginPage - 登录页
 */
export interface LoginPageProps {}
export function LoginPage({}: LoginPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  // 状态管理：手机号、验证码、错误提示
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const defaultLogo = isDark ? logoNight : logoDay;
  const theme = isDark ? "dark" : "light";
  const { messages = [], requirements = [] } = (location.state || {}) as {
    messages?: Message[];
    requirements?: Requirement[];
  };
  const [messageApi, contextHolder] = messageAnt.useMessage();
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
  // 获取验证码（模拟）
  const handleGetCode = () => {
    if (!phone) {
      messageApi.warning("请先输入手机号");
      // messageAnt.warning("请先输入手机号");
      return;
    }
    messageApi.success("验证码已发送（模拟）");
  };

  // 登录/激活逻辑
  const handleLogin = () => {
    navigate("/homePage", {
      state: { messages, requirements },
    });
    if (!phone || !code) {
      messageApi.warning("请填写手机号和验证码");
      return;
    }
    // 模拟验证码错误的情况（实际应调用接口）
    if (code !== "1234") {
      setCodeError(true);
    } else {
      setCodeError(false);
      messageApi.success("账号激活成功！");
    }
  };

  return (
    <div className="activate-container">
      {contextHolder}
      {/* 顶部图标 */}
      <div className="start-image-login">
        <img src={defaultLogo} alt="Logo" className="login-image" />
      </div>

      {/* 表单区域 */}
      <div className="form-card">
        <div className="title">Activate your account</div>

        {/* 手机号输入框 */}
        <Input
          prefix={<UserOutlined className="form-card-input" />}
          placeholder="请输入手机号"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="input-item"
        />

        {/* 验证码输入框 + 获取按钮 */}
        <div className="code-wrapper">
          <Input
            className="code-wrapper-input"
            prefix={<LockOutlined className="form-card-input" />}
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
        <Text className="error-text">验证码有误，请重试。</Text>
        {/* {codeError && (
          <Text className="error-text">验证码有误，请重试。</Text>
        )} */}

        {/* 登录按钮 */}
        <Button type="primary" className="login-btn" onClick={handleLogin}>
          Login
        </Button>

        {/* 记住我 */}
        <div>
          <Radio className="remember-Radio">remember me</Radio>
        </div>
        {/* 第三方登录 */}
        <Space className="third-party">
          <AppleOutlined className="third-icon" />
          <WechatOutlined className="third-icon" />
          <GithubOutlined className="third-icon" />
        </Space>
      </div>

      {/* 底部协议 */}
      <Text className="agreement-text">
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
    </div>
  );
}

export default LoginPage;
