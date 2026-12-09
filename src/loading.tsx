import { Skeleton } from 'antd';

/**
 * 显示路由加载状态。
 * 页面模块尚未就绪时展示加载提示。
 */
const Loading: React.FC = () => (
  <Skeleton style={{ padding: '24px 40px', height: '60vh' }} active />
);

export default Loading;
