type Snapshot = 'dictionary' | 'menus';
type Version = [string, string, string];

function parseVersion(headers: Record<string, unknown>): Version | undefined {
  const value = headers['x-eva-version'] ?? headers['X-EVA-Version'];
  if (typeof value !== 'string' || !/^\d+\.\d+\.\d+$/.test(value)) return;
  return value
    .split('.')
    .map((part) => part.replace(/^0+(?=\d)/, '')) as Version;
}

// 服务端版本号可以超过 JS 的安全整数范围。
function newer(value: string, previous?: string) {
  return (
    previous === undefined ||
    value.length > previous.length ||
    (value.length === previous.length && value > previous)
  );
}

const fields = { dictionary: [0], menus: [1, 2] } as const;

export function createVersionSync() {
  // 看到版本不代表已拿到相应数据。两个初始化请求只确认各自的快照。
  const observed: string[] = [];
  const applied: string[] = [];
  let notify: ((source?: Snapshot) => void) | undefined;

  function observe(
    headers: Record<string, unknown> = {},
    source?: Snapshot,
    afterDictionaryWrite = false,
  ) {
    const version = parseVersion(headers);
    if (!version) return;
    if (source) {
      if (
        fields[source].some((i) => applied[i] && newer(applied[i], version[i]))
      )
        throw new Error('快照版本已过期');
      for (const i of fields[source]) applied[i] = version[i];
    }
    let changed = false;
    version.forEach((part, i) => {
      if (newer(part, observed[i])) {
        observed[i] = part;
        changed = true;
      }
    });
    // 快照只提示另一类数据更新，失败时等待下一次业务响应，不递归重试。
    if (!source || changed)
      notify?.(afterDictionaryWrite ? 'dictionary' : source);
  }

  function subscribe(loaders: Record<Snapshot, () => Promise<unknown>>) {
    const busy = new Set<Snapshot>();
    const check = (kind: Snapshot) => {
      const indexes = fields[kind];
      if (
        busy.has(kind) ||
        !indexes.some((i) => observed[i] && newer(observed[i], applied[i]))
      )
        return;
      const target = [...observed];
      busy.add(kind);
      const finish = () => {
        busy.delete(kind);
        if (
          notify === run &&
          indexes.some((i) => newer(observed[i], target[i]))
        )
          check(kind);
      };
      void loaders[kind]().then(finish, finish);
    };
    function run(source?: Snapshot) {
      if (source !== 'dictionary') check('dictionary');
      if (source !== 'menus') check('menus');
    }
    notify = run;
    run();
    return () => {
      if (notify === run) notify = undefined;
    };
  }
  return { observe, subscribe };
}

let versions = createVersionSync();
export const sessionVersions = () => versions;
export function resetSessionVersions() {
  versions = createVersionSync();
}
