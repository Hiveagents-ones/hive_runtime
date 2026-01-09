import { Avatar, Button } from "antd";
import { DoubleRightOutlined, DoubleLeftOutlined } from "@ant-design/icons";
import styles from "./CommunityProject.module.css";
import type { projectDetailProps } from "@/type/community";
import AffixLogo from "@/components/AffixLogo/AffixLogo";

const ProjectDetail = ({
  showAgentDetail,
  onToggleAgentDetail,
}: projectDetailProps) => {
  return (
    <div className={styles.projectDetailContainer}>
      <div className={styles.projectDetailBody}>
        {/* 预览区域 */}
        {!showAgentDetail ? (
          <div className={styles.preview}>
            <div className={styles.previewPlaceholder}>
              Project Preview Area
            </div>
          </div>
        ) : (
          // 当显示AgentDetail时，预览区域完全隐藏
          <div className={`${styles.preview} ${styles.hidden}`}></div>
        )}

        {/* 信息区域 */}
        <div
          className={`${styles.projectInfo} ${
            showAgentDetail ? styles.fullWidth : ""
          }`}
        >
          <div className={styles.infoFooter}>
            {!showAgentDetail ? (
              <div className={styles.footerBody}>
                <div className={styles.footerCost}>$14</div>
                <Button className={styles.tryBtn}>立即试用</Button>
              </div>
            ) : (
              <div className={styles.footerBody}>
                <Button className={styles.tryBtnFull}>
                  <div className={styles.buttonContent}>
                    <span className={styles.mainText}>立即试用</span>
                    <span className={styles.subText}>$140 / 轮</span>
                  </div>
                </Button>
              </div>
            )}
          </div>
          <div className={styles.infoItem}>
            <div className={styles.infoItemTitle}>描述:</div>
            <div className={styles.infoItemDesc}>
              让团建策划不再加班!AI智能体协同完成活动创意、预算分配、场地与行程规划、报名管理及风险预估等全流程工作。从灵感到落地，一键生成可执行方案，支持多角色协作与实时优化建议，让每一次团建都省心、省时、更精彩。支持多角色协作与实时优化建议，让每一次团建都省心、省时、更精彩。
            </div>
          </div>
          <div className={styles.infoItem}>
            <div className={styles.infoItemTitle}>智能体团队:</div>
            <div className={styles.infoItemAvatar}>
              <Avatar.Group>
                <Avatar
                  src="https://api.dicebear.com/7.x/miniavs/svg?seed=1"
                  size="small"
                  style={{ background: "#e2f4e8" }}
                />
                <Avatar
                  src="https://api.dicebear.com/7.x/miniavs/svg?seed=1"
                  size="small"
                  style={{ background: "#e2f4e8" }}
                />
                <Avatar
                  src="https://api.dicebear.com/7.x/miniavs/svg?seed=1"
                  size="small"
                  style={{ background: "#e2f4e8" }}
                />
              </Avatar.Group>
            </div>
            <div className={styles.agentDesc}>
              <div className={styles.infoItemDesc}>
                我们是一支由 AI 产品专家、企业服务顾问、数据科学家 和
                智能协作工程师组成的创新团队。
              </div>
              <div className={styles.agentLink} onClick={onToggleAgentDetail}>
                {showAgentDetail ? (
                  <DoubleLeftOutlined />
                ) : (
                  <DoubleRightOutlined />
                )}
              </div>
            </div>
          </div>
          <div className={styles.infoItem}>
            <div className={styles.infoItemTitle}>评论:</div>
            <div className={styles.commentList}>
              <AffixLogo
                positionType="absolute" // 在卡片内使用绝对定位
                style={{ position: "relative", height: "100%" }}
              >
                <div className={styles.commentItem}>
                  <img
                    src="https://api.dicebear.com/7.x/miniavs/svg?seed=1"
                    className={styles.commentAvatar}
                    alt="avatar"
                  />
                  <div className={styles.commentContent}>
                    <div className={styles.commentHeader}>
                      <div className={styles.commentName}>David Gor</div>
                      <div className={styles.commentTime}>just now</div>
                    </div>
                    <div className={styles.commentInfo}>Well done.</div>
                  </div>
                </div>
              </AffixLogo>
              <AffixLogo
                positionType="absolute" // 在卡片内使用绝对定位
                style={{ position: "relative", height: "100%" }}
              >
                <div className={styles.commentItem}>
                  <img
                    src="https://api.dicebear.com/7.x/miniavs/svg?seed=1"
                    className={styles.commentAvatar}
                    alt="avatar"
                  />
                  <div className={styles.commentContent}>
                    <div className={styles.commentHeader}>
                      <div className={styles.commentName}>David Gor</div>
                      <div className={styles.commentTime}>just now</div>
                    </div>
                    <div className={styles.commentInfo}>
                      I made this comment a little bit bigger than the
                      original.I made this comment a little bit bigger than the
                      original.
                    </div>
                  </div>
                </div>
              </AffixLogo>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProjectDetail;
