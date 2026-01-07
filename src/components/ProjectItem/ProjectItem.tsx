import React, { useState } from "react";
import { Avatar } from "antd";
import { HeartFilled } from "@ant-design/icons";
import styles from "./ProjectItem.module.css";
import type { ProjectItemProps } from "@/type/projectItem";
import type { MouseEvent } from "react";
import AffixLogo from "@/components/AffixLogo/AffixLogo";

const ProjectItem: React.FC<ProjectItemProps> = ({
  id,
  imgSrc,
  name,
  description,
  tagList,
  avatarList,
  liked,
  isHovered = false,
  isActive = false,
  onClick,
  onLikeClick,
}) => {
  const [clickAnimation, setClickAnimation] = useState(false);

  const handleClick = (e: MouseEvent) => {
    if (onClick) {
      onClick(id, e);
    }
  };

  const handleLikeClick = (e: MouseEvent) => {
    e.stopPropagation();

    // 触发点击动画
    setClickAnimation(true);
    setTimeout(() => setClickAnimation(false), 300);

    if (onLikeClick) {
      onLikeClick(id, e);
    }
  };

  // 动态计算类名
  const getItemClassName = () => {
    const classNames = [styles.projectItem];
    if (isHovered) classNames.push(styles.hovered);
    if (isActive) classNames.push(styles.active);
    return classNames.join(" ");
  };

  // 动态计算点赞按钮类名
  const getLikeButtonClassName = () => {
    const classNames = [styles.likedContent];
    if (liked) classNames.push(styles.liked);
    if (clickAnimation) classNames.push(styles.clicked);
    if (liked) classNames.push(styles.pulse);
    return classNames.join(" ");
  };

  return (
    <AffixLogo
      position="bottom-right"
      offsetX={5}
      offsetY={5}
      positionType="absolute" // 在卡片内使用绝对定位
      style={{ position: "relative", height: "100%" }}
    >
      <div
        className={getItemClassName()}
        onClick={handleClick}
        data-project-id={id}
      >
        <div className={styles.projectItemContent}>
          {/* 点赞按钮 */}
          <div className={getLikeButtonClassName()} onClick={handleLikeClick}>
            <HeartFilled />
          </div>

          {/* 项目图片 */}
          <img src={imgSrc} className={styles.projectItemImg} alt={name} />

          {/* 标签和头像区域 */}
          <div className={styles.projectTaginfo}>
            <div className={styles.projectTagList}>
              {tagList.map((tag, tagIndex) => (
                <div className={styles.projectTag} key={tagIndex}>
                  {tag}
                </div>
              ))}
            </div>
            <Avatar.Group>
              {avatarList.map((avatar, avatarIndex) => (
                <Avatar
                  key={avatarIndex}
                  src={avatar}
                  style={{ background: "#e2f4e8" }}
                />
              ))}
            </Avatar.Group>
          </div>

          {/* 项目详情 */}
          <div className={styles.projectDetail}>
            <div className={styles.projectTitle}>{name}</div>
            <div className={styles.projectDescBody}>
              <div className={styles.projectDesc}>{description}</div>
            </div>
          </div>
        </div>
      </div>
    </AffixLogo>
  );
};

export default ProjectItem;
