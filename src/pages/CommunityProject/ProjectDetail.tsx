import { Avatar, Button } from "antd";
import { DoubleRightOutlined } from "@ant-design/icons";
import styles from "./CommunityProject.module.css";
const ProjectDetail = () => {
  return (
    <div className={styles.projectDetailContainer}>
      <div className={styles.projectDetailBody}>
        <div className={styles.preview}></div>
        <div className={styles.projectInfo}>
          <div className={styles.infoFooter}>
            <div className={styles.footerBody}>
              <div className={styles.footerCost}>$14</div>
              <Button className={styles.tryBtn}>Try Now</Button>
            </div>
          </div>
          <div className={styles.infoItem}>
            <div className={styles.infoItemTitle}>Describe:</div>
            <div className={styles.infoItemDesc}>
              User behavior analysis,Performancemetrics monitoring, Al Workflow.
              Userbehavior analysis.User behavioranalysis, Performance
              metricsmonitoring, Al Workflow.User behavioranalysis.User behavior
              analysis,Performance metrics monitoring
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
                User behavior analysis.Userbehavior analysis, Performancemetrics
                monitoring
              </div>
              <div className={styles.agentLink}>
                <DoubleRightOutlined />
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
                />
                <div className={styles.commentContent}>
                  <div className={styles.commentHeader}>
                    <div className={styles.commentName}>David Gor</div>
                    <div className={styles.commentTime}>just now</div>
                  </div>
                  <div className={styles.commentInfo}>
                    Imade this comment a littlebit bigger than the
                    original.lmade this comment a little bitbigger than the
                    original.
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
