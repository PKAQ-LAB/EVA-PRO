import { resetSessionVersions } from './versionSync';

export type DictionaryMap = Record<string, Record<string, string>>;
export interface DictionaryState {
  // 当前登录用户。
  currentUser?: object;
  // 本地字典快照。
  dict?: Record<string, unknown>;
  // 字典条件请求的校验标记。
  dictEtag?: string;
  // 字典所属登录身份。
  dictOwner?: string;
  // 字典所属会话代次。
  dictGeneration?: number;
  // 本地字典同步状态。
  dictStatus?: 'loading' | 'ready' | 'stale' | 'error';
}
export type DictionaryResult =
  | {
      // 字典响应类别。
      kind: 'updated';
      // 字典快照内容。
      data: DictionaryMap;
      // 服务端返回的字典校验标记。
      etag: string;
    }
  | {
      // 字典响应类别。
      kind: 'unchanged';
      // 服务端返回的字典校验标记。
      etag: string;
    };

/**
 * 标记字典快照完整性错误。
 * 将校验标记或数据结构异常与暂时的网络失败分开处理。
 */
export class DictionaryIntegrityError extends Error {}

let generation = 0;
const invalidators = new Set<() => void>();
const identities = new WeakMap<object, number>();
let identitySequence = 0;

/**
 * 读取字典代次。
 * 让异步任务识别字典所属的会话轮次。
 */
export const dictionaryGeneration = () => generation;

/**
 * 开启新一轮字典同步。
 * 隔离上次登录遗留的字典结果。
 */
export function beginDictionarySession() {
  resetSessionVersions();
  generation += 1;

  // 通知各订阅方废弃旧字典。
  for (const clear of invalidators) clear();
  return generation;
}

/**
 * 监听字典失效。
 * 登记缓存失效时需要通知的订阅方。
 */
export function onDictionaryInvalidated(clear: () => void) {
  invalidators.add(clear);
  return () => {
    invalidators.delete(clear);
  };
}

/**
 * 确定字典归属。
 * 根据登录身份区分不同用户的字典快照。
 */
export function dictionaryOwner(user?: object) {
  // 没有登录身份时不生成缓存归属。
  if (!user) return undefined;
  const fields = user as Record<string, unknown>;
  const id = fields.id ?? fields.userid ?? fields.userId;

  // 有用户标识时按明确身份区分缓存。
  if (id != null)
    return JSON.stringify([String(id), String(fields.tenantId ?? '')]);
  // 未携身份字段的响应只绑定当前对象，绝不猜用户名或 JWT 声明。
  if (!identities.has(user)) identities.set(user, ++identitySequence);
  return `object:${identities.get(user)}`;
}
// 没有稳定 ID 的身份只在同一会话内继承对象标识。
/**
 * 替换当前菜单快照。
 * 将新菜单合并到对应用户的状态。
 */
export function replaceMenuSnapshot<T extends object>(
  user: T,
  change: Partial<T>,
): T {
  const next = { ...user, ...change };
  const identity = identities.get(user);

  // 替换菜单时沿用原对象的临时身份。
  if (identity !== undefined) identities.set(next, identity);
  return next;
}

/**
 * 读取属于当前身份的字典。
 * 校验归属后才允许复用已有快照。
 */
export function ownedDictionary(state?: DictionaryState) {
  return state?.dictOwner === dictionaryOwner(state?.currentUser) &&
    state?.dictOwner !== undefined &&
    state.dictGeneration === generation
    ? state.dict
    : undefined;
}

/**
 * 验证字典快照格式。
 * 检查响应结构能否用于本地字典映射。
 */
export function validDictionary(value: unknown): value is DictionaryMap {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every(
      (map) =>
        !!map &&
        typeof map === 'object' &&
        !Array.isArray(map) &&
        Object.values(map).every((label) => typeof label === 'string'),
    )
  );
}

/**
 * 组装字典状态。
 * 将字典内容、校验标记和归属信息一起保存。
 */
export function dictionaryFields(
  user: object,
  epoch: number,
  result?: DictionaryResult,
): Omit<DictionaryState, 'currentUser'> {
  return {
    dict: result?.kind === 'updated' ? result.data : undefined,
    dictEtag: result?.kind === 'updated' ? result.etag : undefined,
    dictOwner: dictionaryOwner(user),
    dictGeneration: epoch,
    dictStatus: result?.kind === 'updated' ? 'ready' : 'error',
  };
}

interface SyncOptions {
  // 判断当前同步任务是否仍有效的方法。
  current: () => boolean;
  // 读取当前快照的方法。
  read: () => DictionaryState;
  // 更新本地快照的方法。
  update: (change: Partial<DictionaryState>) => void;
  // 加载远端字典的方法。
  load: (etag?: string, signal?: AbortSignal) => Promise<DictionaryResult>;
}

/**
 * 创建字典同步任务。
 * 协调并发加载并隔离已过期的会话结果。
 */
export function createDictionarySync(options: SyncOptions) {
  let active = true;
  let inflight: Promise<Record<string, unknown> | undefined> | undefined;
  let followup = false;
  const abort = new AbortController();

  /**
   * 核对同步任务归属。
   * 防止旧会话的异步结果替换新数据。
   */
  const current = () => active && options.current();

  /**
   * 执行字典同步。
   * 读取字典后核验身份再更新快照。
   */
  const run = (
    reason: 'background' | 'manual' | 'write',
  ): Promise<Record<string, unknown> | undefined> => {
    // 失效的同步任务不再发出请求。
    if (!current()) return Promise.resolve(undefined);

    // 复用进行中的字典读取。
    if (inflight) {
      // 保存发生在加载期间时追加一次同步。
      if (reason === 'write') followup = true;
      return inflight;
    }
    inflight = (async () => {
      let background = reason === 'background';

      // 仅为仍然有效的会话补做写后同步。
      do {
        followup = false;
        const before = options.read();
        const etag = before.dict ? before.dictEtag : undefined;
        try {
          const result = await options.load(etag, abort.signal);

          // 不采纳会话切换前返回的字典。
          if (!current()) return undefined;

          // 服务端未修改时复核已有快照。
          if (result.kind === 'unchanged') {
            // 校验标记不一致时禁止复用本地字典。
            if (!before.dict || !etag || result.etag !== etag)
              throw new DictionaryIntegrityError('无可复用字典快照');
            options.update({ dictStatus: 'ready' });
          } else {
            // 字典结构不完整时拒绝更新。
            if (!validDictionary(result.data))
              throw new DictionaryIntegrityError('字典结构无效');
            options.update({
              dict: result.data,
              dictEtag: result.etag,
              dictStatus: 'ready',
            });
          }
        } catch (error) {
          // 忽略过期同步任务的异常。
          if (!current()) return undefined;

          // 完整性异常时将快照标为不可用。
          if (error instanceof DictionaryIntegrityError) {
            options.update({
              dict: undefined,
              dictEtag: undefined,
              dictStatus: 'error',
            });
          }
          // 区分首次读取失败和后台校验失败。
          else if (!background || !before.dict) {
            // 自动校验失联时保留已验证的快照和页面状态，等待下一次业务响应。
            options.update({
              dictStatus: options.read().dict ? 'stale' : 'error',
            });
          }
        }
        // 只有用户写入才会排队补刷，不能吞掉保存后的刷新失败。
        background = false;
      } while (followup && current());
      return current() ? options.read().dict : undefined;
    })().finally(() => {
      inflight = undefined;
    });
    return inflight;
  };
  return {
    synchronize: (afterWrite = false) => run(afterWrite ? 'write' : 'manual'),
    synchronizeInBackground: () => run('background'),
    dispose: () => {
      active = false;
      followup = false;
      abort.abort();
    },
  };
}
