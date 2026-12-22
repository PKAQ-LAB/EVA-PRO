import { describe, expect, it } from 'vitest';
import access from './access';

describe('access', () => {
  it.each(['ROLE_ADMIN', 'ROLE_TENANT_ADMIN'])(
    '允许当前范围内的管理员角色 %s 显示管理入口',
    (role) => {
      const currentUser = { authorities: ['ROLE_READER', role] };
      expect(access({ currentUser }).canAdmin).toBe(true);
    },
  );

  it('拒绝仅有旧版示例标记的用户', () => {
    const initialState = {
      currentUser: {
        userid: '1',
        name: 'Admin User',
        avatar: 'https://example.com/avatar.png',
        access: 'admin',
      },
    };

    const result = access(initialState);

    expect(result.canAdmin).toBe(false);
  });

  it('拒绝同名角色、部分匹配和格式异常的授权', () => {
    const currentUser = {
      authorities: ['admin', 'role_admin', 'ROLE_ADMIN_COPY', 'TENANT_ADMIN'],
    };
    expect(access({ currentUser }).canAdmin).toBe(false);
    const invalid = {
      authorities: 'ROLE_ADMIN',
    } as unknown as typeof currentUser;
    expect(access({ currentUser: invalid }).canAdmin).toBe(false);
  });

  it('should return canAdmin false when user has non-admin access', () => {
    const initialState = {
      currentUser: {
        userid: '2',
        name: 'Regular User',
        avatar: 'https://example.com/avatar.png',
        access: 'user',
      },
    };

    const result = access(initialState);

    expect(result.canAdmin).toBe(false);
  });

  it('should return canAdmin false when user access is undefined', () => {
    const initialState = {
      currentUser: {
        userid: '3',
        name: 'Guest User',
        avatar: 'https://example.com/avatar.png',
      },
    };

    const result = access(initialState);

    expect(result.canAdmin).toBe(false);
  });

  it('should return canAdmin false when currentUser is undefined', () => {
    const initialState = {
      currentUser: undefined,
    };

    const result = access(initialState);

    expect(result.canAdmin).toBeFalsy();
  });

  it('should return canAdmin false when initialState is undefined', () => {
    const result = access(undefined);

    expect(result.canAdmin).toBeFalsy();
  });
});
