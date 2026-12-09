import { Spin } from 'antd';
import React from 'react';
import CubeLoading from '../CubeLoading';
import styles from './index.module.css';

/**
 * 全局/局部页面加载占位。
 * 在页面内容就绪前展示公共加载组件。
 */
const PageLoading: React.FC = () => (
  <div className={styles.contentInner}>
    <Spin indicator={<CubeLoading style={{ fontSize: 40 }} />} />
  </div>
);

export default PageLoading;
