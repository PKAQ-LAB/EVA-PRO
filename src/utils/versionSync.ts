type Snapshot = 'dictionary' | 'menus';
type Version = [string, string, string];

/**
 * 解析响应版本。
 * 验证字典、菜单和权限三段数字并消除前导零。
 */
function parseVersion(headers: Record<string, unknown>): Version | undefined {
  const value = headers['x-eva-version'] ?? headers['X-EVA-Version'];

  // 拒绝不符合三段数字约定的版本头。
  if (typeof value !== 'string' || !/^\d+\.\d+\.\d+$/.test(value)) return;
  return value
    .split('.')
    .map((part) => part.replace(/^0+(?=\d)/, '')) as Version;
}

// 服务端版本号可以超过 JS 的安全整数范围。
/**
 * 比较版本先后。
 * 先比较位数再比较字典序，避免大整数精度损失。
 */
function newer(value: string, previous?: string) {
  return (
    previous === undefined ||
    value.length > previous.length ||
    (value.length === previous.length && value > previous)
  );
}

const fields = { dictionary: [0], menus: [1, 2] } as const;

/**
 * 创建会话版本跟踪器。
 * 分别记录已观察到和已经应用的三类版本。
 */
export function createVersionSync() {
  // 看到版本不代表已拿到相应数据。两个初始化请求只确认各自的快照。
  const observed: string[] = [];
  const applied: string[] = [];
  let notify: ((source?: Snapshot) => void) | undefined;

  /**
   * 接收响应版本。
   * 拒绝过期快照，并通知其他需要更新的数据源。
   */
  function observe(
    headers: Record<string, unknown> = {},
    source?: Snapshot,
    afterDictionaryWrite = false,
  ) {
    const version = parseVersion(headers);

    // 缺失有效版本时不改变快照状态。
    if (!version) return;

    // 仅在收到快照内容时确认已应用版本。
    if (source) {
      // 禁止旧快照覆盖更新版本的数据。
      if (
        fields[source].some((i) => applied[i] && newer(applied[i], version[i]))
      )
        throw new Error('快照版本已过期');

      // 按快照类型分别登记已应用的版本。
      for (const i of fields[source]) applied[i] = version[i];
    }
    let changed = false;
    version.forEach((part, i) => {
      // 仅记录比已观察值更新的版本。
      if (newer(part, observed[i])) {
        observed[i] = part;
        changed = true;
      }
    });
    // 快照只提示另一类数据更新，失败时等待下一次业务响应，不递归重试。
    if (!source || changed)
      notify?.(afterDictionaryWrite ? 'dictionary' : source);
  }

  /**
   * 订阅版本变化。
   * 为字典和菜单分别登记加载入口并合并并发请求。
   */
  function subscribe(loaders: Record<Snapshot, () => Promise<unknown>>) {
    const busy = new Set<Snapshot>();

    /**
     * 核对快照是否落后。
     * 只为版本落后且未在加载的快照发起更新。
     */
    const check = (kind: Snapshot) => {
      const indexes = fields[kind];

      // 跳过正在加载或已是最新的快照。
      if (
        busy.has(kind) ||
        !indexes.some((i) => observed[i] && newer(observed[i], applied[i]))
      )
        return;
      const target = [...observed];
      busy.add(kind);

      /**
       * 结束当前快照加载。
       * 若加载期间出现更新版本，则补做下一轮检查。
       */
      const finish = () => {
        busy.delete(kind);

        // 加载期间若出现更高版本则补做检查。
        if (
          notify === run &&
          indexes.some((i) => newer(observed[i], target[i]))
        )
          check(kind);
      };
      void loaders[kind]().then(finish, finish);
    };

    /**
     * 检查关联快照。
     * 跳过当前响应所属的数据源，避免同步请求递归触发。
     */
    function run(source?: Snapshot) {
      // 字典响应不触发自身的递归刷新。
      if (source !== 'dictionary') check('dictionary');

      // 菜单响应只检查其他快照。
      if (source !== 'menus') check('menus');
    }
    notify = run;
    run();
    return () => {
      // 旧订阅释放时不清除新的通知入口。
      if (notify === run) notify = undefined;
    };
  }
  return { observe, subscribe };
}

let versions = createVersionSync();

/**
 * 读取当前版本跟踪器。
 * 让本次会话的响应共享同一组版本状态。
 */
export const sessionVersions = () => versions;

/**
 * 重置版本跟踪器。
 * 会话切换后重新记录字典、菜单和权限版本。
 */
export function resetSessionVersions() {
  versions = createVersionSync();
}
