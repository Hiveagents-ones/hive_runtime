import { Button, Input, Typography, message as messageAnt } from "antd";
import { useState, useEffect } from "react";
import logoDay from "../../assets/logo-day.png";
import logoNight from "../../assets/logo-night.png";
import loginIcon1 from "../../assets/login-icon1.png";
import { useNavigate, useLocation } from "react-router-dom";
import type { Message, Requirement } from "../../components";
import { AnimatedThemeToggler } from "../../components";
import {
  UserOutlined,
  LockOutlined,
  WechatOutlined,
  QqOutlined,
  EllipsisOutlined,
  GiftOutlined,
  GithubOutlined,
  WechatWorkOutlined,
} from "@ant-design/icons";
import { QRCodeSVG } from "qrcode.react";
import { initiateOAuthLogin, phoneLogin, sendVerificationCode, type OAuthProvider } from "../../api/auth";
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
  const [loginIcon, setLoginIcon] = useState(false);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [link] = useState<string>("https://www.example.com");
  const phoneReg = /^1[3-9]\d{9}$/;
  const [activeKey, setActiveKey] = useState<string>("qq");
  const defaultLogo = isDark ? logoNight : logoDay;

  // OAuth 登录处理
  const handleOAuthLogin = async (provider: OAuthProvider) => {
    try {
      await initiateOAuthLogin(provider);
    } catch (error) {
      messageApi.error(`${provider} 登录失败，请重试`);
    }
  };

  // 登录方式列表
  const loginTypes = [
    {
      key: "wechatOutlined",
      icon: (
        <WechatOutlined
          className="third-icon-page"
        />
      ),
      name: "微信",
      onClick: () => handleOAuthLogin("wechat"),
    },
    {
      key: "qqOutlined",
      icon: (
        <QqOutlined
          className="third-icon-page"
        />
      ),
      name: "QQ",
    },
    {
      key: "img",
      icon: (
        <img src={loginIcon1}/>
        // <WechatWorkOutlined
        //   className="third-icon-page"
        //   onClick={() => setLoginIcon(false)}
        // />
      ),
      name: "GitHub",
    },
    {
      key: "githubOutlined",
      icon: (
        <GithubOutlined
          className="third-icon-page"
        />
      ),
      name: "GitHub",
      onClick: () => handleOAuthLogin("github"),
    },
    {
      key: "phoneLogin",
      icon: (
        <WechatWorkOutlined
          className="third-icon-page"
        />
      ),
      name: "本站",
      onClick: () => setLoginIcon(false),
    },
    {
      key: "ellipsisOutlined",
      icon: (
        <EllipsisOutlined
          className="third-icon-page"
        />
      ),
      name: "更多",
      onClick: () => setLoginIcon(true),
    },
  ];
  // const theme = isDark ? "dark" : "light";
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
  const handleLogin = async () => {
    if (!phone) {
      messageApi.warning("请填写手机号");
      return;
    }
    if (!code) {
      messageApi.warning("请填写验证码");
      return;
    }
    if (!phoneReg.test(phone)) {
      messageApi.warning("请输入正确的手机号码");
      setPhone("");
      setCode("");
      return;
    }

    try {
      await phoneLogin(phone, code);
      setCodeError(false);
      messageApi.success("登录成功！");
      navigate("/", {
        state: { messages, requirements },
      });
    } catch (error: unknown) {
      setCodeError(true);
      const err = error as { response?: { data?: { error?: string } } };
      messageApi.error(err.response?.data?.error || "登录失败");
    }
  };

  // 获取验证码
  const handleGetCode = async () => {
    if (!phone) {
      messageApi.warning("请先输入手机号");
      return;
    }
    if (!phoneReg.test(phone)) {
      messageApi.warning("请输入正确的手机号码");
      return;
    }

    try {
      const response = await sendVerificationCode(phone);
      messageApi.success(response.message);
      if (response.hint) {
        messageApi.info(response.hint, 5);
      }
    } catch (error: unknown) {
      const err = error as { response?: { data?: { error?: string } } };
      messageApi.error(err.response?.data?.error || "发送验证码失败");
    }
  };

  const showModal = () => {
    setIsModalOpen(true);
  };

  return (
    <div className="page-container">
      {contextHolder}

      {/* 左侧区域 */}

      <div className="left-section">
        <div className="logo">ONES</div>
        <div className="debug-text">
          <p style={{ fontWeight: "bold" }}>我们是</p>
          {/* <WordRotate words={["注重交付质量的低门槛多智能", "体协作平台"]} /> */}
          <p>注重交付质量的低门槛多智能</p>
          <p>体协作平台</p>
        </div>
      </div>
      <div style={{ position: "fixed", top: "30px", right: "30px" }}>
        <AnimatedThemeToggler />
      </div>
      {/* 右侧区域 */}
      <div className="right-section">
        {isModalOpen && !loginIcon ? (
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
            {/* 验证码输入框 + 获login取按钮 */}
            {/* 邀请码 */}
            <div>
              <Input
                prefix={<GiftOutlined className="login-card-input" />}
                placeholder="请输入邀请码"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="login-input"
              />
            </div>

            {/* 登录按钮 */}
            <Button type="primary" className="login-btn" onClick={handleLogin}>
              登录
            </Button>
          </div>
        ) : loginIcon ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <div className="login-title">扫码登录</div>
            <QRCodeSVG
              value={link}
              size={200}
              bgColor="#fff"
              fgColor="#000"
              level="M"
            />
            <Input
              prefix={<GiftOutlined className="login-card-input" />}
              placeholder="请输入邀请码"
              value={phone}
              style={{ marginTop: "30px" }}
              onChange={(e) => setPhone(e.target.value)}
              className="login-input"
            />
          </div>
        ) : (
          <div className="content-wrapper">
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
          </div>
        )}
        {isModalOpen && (
          <div>
            <div className="split-line-text">
            </div>
            {/* 第三方登录 */}
            {/* 登录方式图标区域 */}
            <div className="icon-group">
              {loginTypes.map((item) => (
                <div
                  key={item.key}
                  // 动态添加active类
                  className={`icon-item ${
                    activeKey === item.key ? "active" : ""
                  }`}
                  onClick={() => {
                    setActiveKey(item.key);
                    item.onClick();
                  }}
                >
                  {/* 三角形元素 */}
                  <div className="triangle"></div>
                  {/* 图标（实际项目可替换为img/svg） */}
                  <div className="icon">{item.icon}</div>
                </div>
              ))}
            </div>
          </div>
        )}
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
