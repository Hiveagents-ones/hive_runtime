import {
  Button,
  Input,
  Typography,
  message as messageAnt,
  // Space,
  Modal,
} from "antd";
import { QRCodeSVG } from "qrcode.react";
import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import type { Message, Requirement } from "../../components";
import {
  UserOutlined,
  LockOutlined,
  EllipsisOutlined,
  WechatOutlined,
  QqOutlined,
  WechatWorkOutlined,
  GiftOutlined,
  GithubOutlined,
} from "@ant-design/icons";
import { initiateOAuthLogin, phoneLogin, sendVerificationCode, type OAuthProvider } from "../../api/auth";
import loginModalIcon from "../../../src/assets/loginModal-icon.png";
import "./LoginPage.css"; // 样式文件
const { Text } = Typography;

/**
 * LoginPage - 登录弹窗组件
 * 可作为独立页面使用，也可作为弹窗嵌入其他页面
 */
export interface LoginPageProps {
  /** 外部控制弹窗开关（可选，默认为 true） */
  open?: boolean;
  /** 关闭弹窗回调（可选） */
  onClose?: () => void;
}
export function LoginPage({ open, onClose }: LoginPageProps) {
  const [messageApi, contextHolder] = messageAnt.useMessage();
  const navigate = useNavigate();
  const location = useLocation();
  const [, setIsDark] = useState(false);
  const [phone, setPhone] = useState("");
  const [link] = useState<string>("https://www.example.com");
  const [loginIcon, setLoginIcon] = useState(false);
  const [code, setCode] = useState("");
  const [activeKey, setActiveKey] = useState<string>("qq");
  const [codeError, setCodeError] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(true);
  const phoneReg = /^1[3-9]\d{9}$/;

  // 如果外部传入 open prop，使用外部控制
  const modalOpen = open !== undefined ? open : isModalOpen;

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
      onClick: () => handleOAuthLogin("qq"),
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
    if (!phone || !code) {
      messageApi.warning("请填写手机号和验证码");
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
      setIsModalOpen(false);
      onClose?.();
      // 如果是弹窗模式（有 onClose 回调），不跳转，让用户继续当前操作
      // 如果是独立页面模式，才跳转到首页
      if (!onClose) {
        navigate("/", {
          state: { messages, requirements },
        });
      }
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

  const handleOk = () => {
    setIsModalOpen(false);
    onClose?.();
  };

  const handleCancel = () => {
    setIsModalOpen(false);
    onClose?.();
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
        closable={{ "aria-label": "Custom Close Button" }}
        open={modalOpen}
        onOk={handleOk}
        width={900}
        footer={null}
        onCancel={handleCancel}
        styles={modalStyles}
        style={{ position: "absolute", top: "260px", left: "38%" }}
      >
        {/* 表单区域 */}
        <div className="form-card">
          <div className="card-div">
            <img src={loginModalIcon} alt="Logo" className="card-img" />
          </div>
          {!loginIcon ? (
            <div>
              {" "}
              <div className="title">登录</div>
              <Input
                prefix={<UserOutlined className="login-card-input" />}
                placeholder="请输入手机号"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="login-input"
              />
              {/* 验证码输入框 + 获login取按钮 */}
              <div className="code-wrapper">
                <Input
                  className="code-wrapper-input"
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
              {/* 验证码错误提示（条件显示） */}
              {/* <Text className="error-text">验证码有误，请重试。</Text> */}
              {codeError && (
                <Text className="error-text">验证码有误，请重试。</Text>
              )}
              {/* 登录按钮 */}
              <Button
                type="primary"
                className="login-btn"
                onClick={handleLogin}
              >
                登录
              </Button>
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <div className="model-title">扫码登录</div>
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
          )}
        </div>
        <div className="split-line-model">

        </div>
        <div className="icon-group">
          {loginTypes.map((item) => (
            <div
              key={item.key}
              // 动态添加active类
              className={`icon-item ${activeKey === item.key ? "active" : ""}`}
              onClick={() => {
                setActiveKey(item.key);
                item.onClick();
              }}
            >
              <div className="triangle"></div>
              {/* 图标（实际项目可替换为img/svg） */}
              <div className="icon">{item.icon}</div>
            </div>
          ))}
        </div>
        {/* 底部协议 */}
        <Text className="agreement-text">
          通过注册表明您同意
          <span style={{ textDecoration: "underline", cursor: "pointer" }}>
            用户协议
          </span>
          和
          <span style={{ textDecoration: "underline", cursor: "pointer" }}>
            隐私政策
          </span>
          {/* <a href="#" className="link"></a>
          <a href="#" className="link"></a> */}
        </Text>
      </Modal>
    </div>
  );
}

export default LoginPage;
