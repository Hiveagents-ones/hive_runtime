import {
  Button,
  Input,
  Typography,
  message as messageAnt,
  Modal,
  Spin,
  Form,
} from "antd";
import { QRCodeSVG } from "qrcode.react";
import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import type { Message, Requirement } from "../../components";
import {
  UserOutlined,
  LockOutlined,
  EllipsisOutlined,
  WechatOutlined,
  QqOutlined,
  GiftOutlined,
  GithubOutlined,
  GoogleOutlined,
  AppleOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import loginIcon1 from "../../assets/login-icon1.png";
import {
  initiateOAuthLogin,
  phoneLogin,
  sendVerificationCode,
  type OAuthProvider,
} from "../../api/auth";
import loginModalIcon from "../../../src/assets/loginModal-icon.png";
import "./LoginPage.css"; // 样式文件
const { Text } = Typography;
const layout = {
  labelCol: { span: 8 },
  wrapperCol: { span: 16 },
};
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
  const [loginIcon, setLoginIcon] = useState(false);
  const [, setActiveKey] = useState<string>("qq");
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(true);
  const phoneReg = /^1[3-9]\d{9}$/;
  // 1. 状态管理：悬浮索引、选中索引（默认选中第二个图标，对应QQ）
  const [hoverIndex, setHoverIndex] = useState<number>(2);
  const [activeIndex, setActiveIndex] = useState<number>(2);

  // 二维码状态：内容、是否超时、倒计时
  const [qrContent, setQrContent] = useState<string>("https://www.example.com");
  const [isExpired, setIsExpired] = useState<boolean>(false);
  const [, setCountdown] = useState<number>(60); // 1分钟
  const timerRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);
  // 2. Ref引用：存储图标DOM节点、三角形DOM节点
  const iconRefs = useRef<(HTMLDivElement | null)[]>([]);
  const triangleRef = useRef<HTMLDivElement>(null);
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
  // 3. 计算三角形位置：依赖hoverIndex/activeIndex变化
  useEffect(() => {
    // 优先取悬浮索引，悬浮消失则取选中/默认索引
    const currentIndex = hoverIndex !== -1 ? hoverIndex : activeIndex;
    const targetIcon = iconRefs.current[currentIndex];

    const triangle = triangleRef.current;

    if (targetIcon && triangle) {
      // 计算图标中心位置，让三角形居中对齐
      const iconLeft = targetIcon.offsetLeft + targetIcon.offsetWidth / 2 - 130;
      triangle.style.left = `${iconLeft}px`;
    }
  }, [hoverIndex, activeIndex]);
  // 登录方式列表
  const loginTypes = [
    {
      id: 0,
      key: "wechatOutlined",
      icon: <WechatOutlined className="third-icon-page" />,
      name: "微信",
      onClick: () => handleWeiQq(),
    },
    {
      id: 1,
      key: "qqOutlined",
      icon: <QqOutlined className="third-icon-page" />,
      onClick: () => handleWeiQq(),
      name: "QQ",
    },
    {
      id: 2,
      key: "img",
      icon: <img src={loginIcon1} />,
      onClick: () => {
        setLoginIcon(false), setMore(false);
      },
      name: "GitHub",
    },
    {
      id: 3,
      key: "githubOutlined",
      icon: <GithubOutlined className="third-icon-page" />,
      name: "GitHub",
      onClick: () => handleOAuthLogin("github"),
    },

    {
      id: 4,
      key: "ellipsisOutlined",
      icon: <EllipsisOutlined className="third-icon-page" />,
      name: "更多",
      onClick: () => {
        setMore(true), setLoginIcon(false);
      },
    },
  ];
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
  // 生成新二维码并重置计时
  const generateQrCode = () => {
    // 清除旧定时器
    if (timerRef.current) clearTimeout(timerRef.current);
    if (intervalRef.current) clearInterval(intervalRef.current);

    // 模拟接口获取二维码内容（替换为真实接口请求）
    const newContent = `login_qr_${Date.now()}`;
    setQrContent(newContent);
    setIsExpired(false);
    setCountdown(60);

    // 1分钟后标记超时
    timerRef.current = setTimeout(() => {
      setIsExpired(true);
    }, 60 * 1000);

    // 启动倒计时
    intervalRef.current = setInterval(() => {
      setCountdown((prev) => (prev <= 0 ? 0 : prev - 1));
    }, 1000);
  };

  const handleWeiQq = () => {
    setLoginIcon(true);
    generateQrCode();
    setMore(false);
    // 卸载时清除定时器
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  };

  const onFinish = async (values: any) => {
    let phone = values.phone;
    let verificationCode = values.verificationCode;
    let invitationCode = values.invitationCode;

    try {
      setLoading(true);
      await phoneLogin(phone, verificationCode, invitationCode);
      messageApi.success("登录成功！");
      setLoading(false);
      navigate("/", {
        state: { messages, requirements },
      });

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
      const err = error as { response?: { data?: { error?: string } } };
      messageApi.error(err.response?.data?.error || "登录失败");
    }
    setLoading(false);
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
  const handleOnTypes = (item: any, index: number) => {
    setActiveIndex(index);
    setActiveKey(item.key);
    item.onClick();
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
        style={{ marginTop:'50px'}}
      >
        {/* 表单区域 */}
        <div className="form-card">
          <div className="card-div">
            <img src={loginModalIcon} alt="Logo" className="card-img" />
          </div>
          {!loginIcon && !more ? (
            <div>
              {" "}
              <div className="title">登录</div>
              <Form
                {...layout}
                name="nest-messages"
                onFinish={onFinish}
                style={{ maxWidth: 600, marginLeft: "180px" }}
                autoComplete="off"
              >
                <Form.Item
                  name={["phone"]}
                  label=""
                  // rules={[
                  //   {
                  //     required: true,
                  //     message: "请输入手机号",
                  //   },
                  // ]}
                >
                  <Input
                    prefix={<UserOutlined className="login-card-input" />}
                    placeholder="请输入手机号"
                    onChange={(e) => setPhone(e.target.value)}
                    className="login-input"
                  />
                </Form.Item>
                <Form.Item
                  name={["verificationCode"]}
                  label=""
                  rules={[
                    {
                      required: true,
                      message: "验证码有误，请重试。",
                    },
                  ]}
                  className="code-input-item"
                >
                  {/* 验证码输入框 + 获login取按钮 */}
                  <div className="login-wrapper">
                    <Input
                      className="login-wrapper-input"
                      prefix={<LockOutlined className="login-card-input" />}
                      placeholder="请输入验证码"
                    />{" "}
                    <Button onClick={handleGetCode} className="code-btn">
                      获取验证码
                    </Button>
                  </div>
                </Form.Item>

                <Form.Item
                  name={["invitationCode"]}
                  label=""
                  // rules={[
                  //   {
                  //     required: true,
                  //     message: "请输入邀请码",
                  //   },
                  // ]}
                >
                  <Input
                    prefix={<GiftOutlined className="login-card-input" />}
                    placeholder="请输入邀请码"
                    className="login-input"
                  />
                </Form.Item>

                <Form.Item label={null}>
                  <Button
                    type="primary"
                    htmlType="submit"
                    className="model-btn"
                    loading={loading}
                  >
                    {loading ? "登录中" : "登录"}
                  </Button>
                </Form.Item>
              </Form>
            </div>
          ) : more ? (
            <div style={{ margin: "100px auto" }}>
              <Button
                className="login-button"
                type="primary"
                icon={<GoogleOutlined className="login-card-button" />}
              >
                继续使用 Google登录
              </Button>
              <br />
              <Button
                className="login-button"
                type="primary"
                icon={<AppleOutlined className="login-card-button" />}
              >
                继续使用 Apple登录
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
              {!isExpired ? (
                <>
                  <QRCodeSVG
                    value={qrContent}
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
                </>
              ) : (
                <div style={{ position: "relative" }}>
                  {" "}
                  <QRCodeSVG
                    value={qrContent}
                    size={200}
                    bgColor="#fff"
                    fgColor="#000"
                    level="M"
                    style={{ marginLeft: "120px" }}
                  />
                  <Input
                    prefix={<GiftOutlined className="login-card-input" />}
                    placeholder="请输入邀请码"
                    value={phone}
                    style={{ marginTop: "30px" }}
                    onChange={(e) => setPhone(e.target.value)}
                    className="login-input"
                  />
                  <div className="qr-expired-wrapper" onClick={generateQrCode}>
                    {/* 刷新图标+文字 */}
                    <Spin
                      indicator={
                        <ReloadOutlined
                          className="reload-icon"
                          style={{ fontSize: "50px" }}
                          spin={false}
                        />
                      }
                      className="reload-spin"
                    />
                    <span className="reload-text">刷新二维码</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="split-line-model">
          <div className="triangle-model" ref={triangleRef}></div>
        </div>
        <div className="icon-group">
          {loginTypes.map((item, index) => (
            <div
              key={item.key}
              // 动态添加active类
              // className={`icon-item ${activeKey === item.key ? "active" : ""}`}
              ref={(el) => {
                iconRefs.current[index] = el;
              }} // 存储每个图标DOM节点
              onMouseEnter={() => setHoverIndex(index)} // 鼠标悬浮：更新悬浮索引
              onMouseLeave={() => setHoverIndex(-1)} // 鼠标离开：重置悬浮索引
              onClick={() => handleOnTypes(item, index)} // 点击：更新选中索引
            >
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
        </Text>
      </Modal>
    </div>
  );
}

export default LoginPage;
