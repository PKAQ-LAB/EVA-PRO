import { Avatar } from 'antd';
import dayjs from 'dayjs';
import React from 'react';
import useStyles from './index.style';

export type ArticleListContentProps = {
  // 当前组件使用的数据。
  data: {
    // 正文内容。
    content?: React.ReactNode;
    // 最后更新时间。
    updatedAt?: number;
    // 用户头像地址。
    avatar?: string;
    // 所属用户。
    owner?: string;
    // 跳转地址。
    href?: string;
  };
};

/**
 * 显示文章摘要。
 * 将正文和作者、更新时间放在同一列表项内。
 */
const ArticleListContent: React.FC<ArticleListContentProps> = ({
  data: { content, updatedAt, avatar, owner, href },
}) => {
  const { styles } = useStyles();
  return (
    <div>
      <div className={styles.description}>{content}</div>
      <div className={styles.extra}>
        <Avatar src={avatar} size="small" />
        <a href={href}>{owner}</a> 发布在 <a href={href}>{href}</a>
        <em>{dayjs(updatedAt).format('YYYY-MM-DD HH:mm')}</em>
      </div>
    </div>
  );
};

export default ArticleListContent;
