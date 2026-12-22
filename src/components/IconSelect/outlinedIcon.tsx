import { AppstoreOutlined } from '@ant-design/icons';
import React from 'react';
import { outlinedGroups } from './outlined';

type LoadGroup = () => Promise<Record<string, React.ComponentType>>;
const loaders = new Map<string, LoadGroup>();
const icons = new Map<string, React.ReactElement>();

// 只登记名称与加载入口，未显示菜单图标时不请求分组脚本。
for (const [names, load] of outlinedGroups) {
  // 将每个合法组件名对应到唯一分组，便于同步排除未知图标。
  for (const name of names.split(' ')) {
    loaders.set(name, load);
  }
}

/**
 * 获取菜单或选择器使用的线框图标。
 * 首次渲染时才加载所属分组，复用同名节点，网络失败时不阻塞其他菜单。
 */
export function outlinedIcon(name: string) {
  const load = loaders.get(name);

  // 未知名称交给调用方沿用原有回退逻辑。
  if (!load) return undefined;
  const existing = icons.get(name);

  // 多个菜单共用同一组件实例，避免重复挂起。
  if (existing) return existing;
  const Icon = React.lazy(async () => {
    try {
      const group = await load();
      return { default: group[name] };
    } catch {
      icons.delete(name);
      return { default: AppstoreOutlined };
    }
  });
  const node = (
    <React.Suspense fallback={<AppstoreOutlined />}>
      <Icon />
    </React.Suspense>
  );
  icons.set(name, node);
  return node;
}
