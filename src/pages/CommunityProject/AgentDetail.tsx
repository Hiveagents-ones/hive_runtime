import styles from "./CommunityProject.module.css";
import AgentDetailBgImg from "@/assets/agent-detail-bg.png";
import { agentList } from "@/data/MockCommunity";

const AgentDetail = () => {
  return (
    <div className={styles.agentDetailContainer}>
      <div className={styles.agentDetailBody}>
        <div className={styles.agentList}>
          {agentList.map((item) => {
            return (
              <div className={styles.agentItem} key={item.id}>
                <img
                  src={item.avatar}
                  alt="头像"
                  className={styles.agentAvatar}
                />
                <img
                  src={AgentDetailBgImg}
                  alt="项目图片"
                  className={styles.agentItemImg}
                />
                <div className={styles.agentDetail}>
                  <div className={styles.agentName}>{item.name}</div>
                  <div className={styles.agentJob}>{item.job}</div>
                  <div className={styles.agentDescInfo}>
                    <span className={styles.agentDescTitle}>Describe:</span>
                    {item.description}
                  </div>
                  <div className={styles.agentFooter}>
                    <div className={styles.footerItem}>
                      <div className={styles.footerItemTitle}>Price:</div>
                      <div className={styles.footerItemValue}>
                        ${item.price}
                      </div>
                    </div>
                    <div className={styles.footerItem}>
                      <div className={styles.footerItemTitle}>Rating:</div>
                      <div className={styles.footerItemValue}>{item.rate}</div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className={styles.agentPreview}></div>
      </div>
    </div>
  );
};

export default AgentDetail;
