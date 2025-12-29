import { Avatar, Button } from "antd";
import { DoubleRightOutlined, DoubleLeftOutlined } from "@ant-design/icons";
import styles from "./CommunityProject.module.css";

interface ProjectDetailProps {
  showAgentDetail: boolean;
  onToggleAgentDetail: () => void;
}

const ProjectDetail = ({
  showAgentDetail,
  onToggleAgentDetail,
}: ProjectDetailProps) => {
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
                <Button className={styles.tryBtn}>Try Now</Button>
              </div>
            ) : (
              <div className={styles.footerBody}>
                <Button className={styles.tryBtnFull}>
                  <div className={styles.buttonContent}>
                    <span className={styles.mainText}>Try Now</span>
                    <span className={styles.subText}>$140 / 轮</span>
                  </div>
                </Button>
              </div>
            )}
          </div>
          <div className={styles.infoItem}>
            <div className={styles.infoItemTitle}>Describe:</div>
            <div className={styles.infoItemDesc}>
              User behavior analysis, Performance metrics monitoring, AI
              Workflow. User behavior analysis.User behavior analysis,
              Performance metrics monitoring, AI Workflow.User behavior
              analysis.User behavior analysis, Performance metrics monitoring
            </div>
          </div>
          <div className={styles.infoItem}>
            <div className={styles.infoItemTitle}>Agent Team:</div>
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
                User behavior analysis.User behavior analysis, Performance
                metrics monitoring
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
            <div className={styles.infoItemTitle}>Comment:</div>
            <div className={styles.commentList}>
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
                    I made this comment a little bit bigger than the original.I
                    made this comment a little bit bigger than the original.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProjectDetail;
