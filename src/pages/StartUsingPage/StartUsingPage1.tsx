import React, { useState } from 'react';
import './StartUsingPage.css';

// 登录方式列表
const loginTypes = [
  { key: 'wechat', icon: '🍃', name: '微信' },
  { key: 'qq', icon: '🐧', name: 'QQ' },
  { key: 'dingtalk', icon: '💬', name: '钉钉' },
  { key: 'github', icon: '😺', name: 'GitHub' },
];

export const StartUsingPage: React.FC = () => {
  // 管理选中的登录方式，默认选中QQ
  const [activeKey, setActiveKey] = useState<string>('qq');

  return (
    <div className="login-container">
      {/* 邀请码输入框（仅布局，可忽略） */}
      <div className="input-box">
        <span>🎁</span>
        <input placeholder="请输入邀请码" />
      </div>

      {/* 登录方式图标区域 */}
      <div className="icon-group">
        {loginTypes.map((item) => (
          <div
            key={item.key}
            // 动态添加active类
            className={`icon-item ${activeKey === item.key ? 'active' : ''}`}
            onClick={() => setActiveKey(item.key)}
          >
            {/* 三角形元素 */}
            <div className="triangle"></div>
            {/* 图标（实际项目可替换为img/svg） */}
            <div className="icon">{item.icon}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default StartUsingPage;