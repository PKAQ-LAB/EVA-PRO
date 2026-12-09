import { Link } from '@umijs/max';
import { Button, Card, Result } from 'antd';

/**
 * 显示服务异常提示。
 * 为请求失败的页面提供返回系统首页的入口。
 */
export default () => (
  <Card variant="borderless">
    <Result
      status="500"
      title="500"
      subTitle="Sorry, something went wrong."
      extra={
        <Link to="/" prefetch>
          <Button type="primary">Back Home</Button>
        </Link>
      }
    />
  </Card>
);
