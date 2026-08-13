import { User, UserRate } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// --- Mappers ---

function mapUserFromApi(data: any): User {
  // 后端直接使用 is_active (boolean) 字段
  // 修复：直接读取 data.is_active，默认为 true（兼容旧数据）
  const isActive = typeof data.is_active === 'boolean' ? data.is_active : true;

  return {
    id: data.id,
    name: data.name,
    nickname: data.nickname,
    email: data.email,
    phone: data.phone,
    avatar: data.avatar,
    departmentId: data.department_id,
    levelId: data.level_id,
    isActive: isActive,
    typeId: data.type_id,
    roleId: data.role_id ?? null,
    isPendingApproval: !!data.is_pending_approval,
  };
}

function mapUserToApi(user: Partial<User> & { id: string }): any {
  return {
    id: user.id,
    name: user.name,
    nickname: user.nickname,
    email: user.email,
    phone: user.phone,
    avatar: user.avatar,
    department_id: user.departmentId,
    level_id: user.levelId,
    // 前端的 isActive 映射到后端的 is_active (后端会处理 status_id)
    is_active: user.isActive,
    type_id: user.typeId,
  };
}

function mapUserRateFromApi(data: any): UserRate {
  return {
    id: data.id,
    userId: data.user_id,
    rate: data.rate,
    currency: data.currency,
    rateUnit: data.rate_unit,
    effectiveFrom: data.effective_from,
    effectiveTo: data.effective_to,
    note: data.note,
    isActive: data.is_active,
  };
}

function mapUserRateToApi(rate: Partial<UserRate> & { id: string; userId: string }): any {
  return {
    id: rate.id,
    user_id: rate.userId,
    rate: rate.rate,
    currency: rate.currency,
    rate_unit: rate.rateUnit,
    effective_from: rate.effectiveFrom,
    effective_to: rate.effectiveTo,
    note: rate.note,
    is_active: rate.isActive,
  };
}

// --- API ---

export const usersApi = {
  /** 获取用户列表 */
  getAll: async (): Promise<User[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/organization/users`);
    return data.map(mapUserFromApi);
  },
  /** 获取用户详情 */
  get: async (id: string): Promise<User> => {
    const data = await fetchJson<any>(`${BASE_API}/organization/users/${id}`);
    return mapUserFromApi(data);
  },
  /** 创建用户 */
  create: async (user: User): Promise<User> => {
    const data = await fetchJson<any>(`${BASE_API}/organization/users`, {
      method: 'POST',
      body: JSON.stringify(mapUserToApi(user)),
    });
    return mapUserFromApi(data);
  },
  /** 更新用户信息 */
  update: async (id: string, user: Partial<User>): Promise<User> => {
    const apiData: any = {};
    if (user.name !== undefined) apiData.name = user.name;
    if (user.nickname !== undefined) apiData.nickname = user.nickname;
    if (user.email !== undefined) apiData.email = user.email;
    if (user.phone !== undefined) apiData.phone = user.phone;
    if (user.avatar !== undefined) apiData.avatar = user.avatar;
    if (user.departmentId !== undefined) apiData.department_id = user.departmentId;
    if (user.levelId !== undefined) apiData.level_id = user.levelId;
    if (user.isActive !== undefined) apiData.is_active = user.isActive;
    if (user.typeId !== undefined) apiData.type_id = user.typeId;

    const data = await fetchJson<any>(`${BASE_API}/organization/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapUserFromApi(data);
  },
  /** 删除用户 */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/organization/users/${id}`, { method: 'DELETE' });
  },
  /** 全量替换某用户角色 (单角色语义; roleId=null 等同于解绑全部) */
  setRole: async (id: string, roleId: string | null): Promise<void> => {
    await fetchJson(`${BASE_API}/organization/users/${id}/role`, {
      method: 'PUT',
      body: JSON.stringify({ role_id: roleId }),
    });
  },
};

export const userRatesApi = {
  /** 获取用户费率列表 */
  getAll: async (): Promise<UserRate[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/organization/user-rates`);
    return data.map(mapUserRateFromApi);
  },
  /** 按用户获取费率记录 */
  getByUser: async (userId: string): Promise<UserRate[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/organization/user-rates/user/${userId}`);
    return data.map(mapUserRateFromApi);
  },
  /** 创建用户费率 */
  create: async (rate: UserRate): Promise<UserRate> => {
    const data = await fetchJson<any>(`${BASE_API}/organization/user-rates`, {
      method: 'POST',
      body: JSON.stringify(mapUserRateToApi(rate)),
    });
    return mapUserRateFromApi(data);
  },
  /** 更新用户费率 */
  update: async (id: string, rate: Partial<UserRate>): Promise<UserRate> => {
    const apiData: any = {};
    if (rate.rate !== undefined) apiData.rate = rate.rate;
    if (rate.currency !== undefined) apiData.currency = rate.currency;
    if (rate.rateUnit !== undefined) apiData.rate_unit = rate.rateUnit;
    if (rate.effectiveFrom !== undefined) apiData.effective_from = rate.effectiveFrom;
    if (rate.effectiveTo !== undefined) apiData.effective_to = rate.effectiveTo;
    if (rate.note !== undefined) apiData.note = rate.note;
    if (rate.isActive !== undefined) apiData.is_active = rate.isActive;

    const data = await fetchJson<any>(`${BASE_API}/organization/user-rates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapUserRateFromApi(data);
  },
  /** 删除用户费率 */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/organization/user-rates/${id}`, { method: 'DELETE' });
  },
};
