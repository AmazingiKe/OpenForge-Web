import { Vendor } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// --- Mappers ---

function mapVendorFromApi(data: any): Vendor {
  return {
    id: data.id,
    name: data.name,
    nickname: data.nickname,
    vendorTypeId: data.vendor_type_id,
    isActive: data.is_active,
    categories: data.categories,
    note: data.note,
    avatar: data.avatar,
  };
}

function mapVendorToApi(vendor: Partial<Vendor> & { id: string }): any {
  return {
    id: vendor.id,
    name: vendor.name,
    nickname: vendor.nickname,
    vendor_type_id: vendor.vendorTypeId,
    is_active: vendor.isActive,
    categories: vendor.categories,
    note: vendor.note,
    avatar: vendor.avatar,
  };
}

// --- API ---

export const vendorsApi = {
  /** 获取供应商列表 */
  getAll: async (): Promise<Vendor[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/organization/vendors`);
    return data.map(mapVendorFromApi);
  },
  /** 获取供应商详情 */
  get: async (id: string): Promise<Vendor> => {
    const data = await fetchJson<any>(`${BASE_API}/organization/vendors/${id}`);
    return mapVendorFromApi(data);
  },
  /** 创建供应商 */
  create: async (vendor: Vendor): Promise<Vendor> => {
    const data = await fetchJson<any>(`${BASE_API}/organization/vendors`, {
      method: 'POST',
      body: JSON.stringify(mapVendorToApi(vendor)),
    });
    return mapVendorFromApi(data);
  },
  /** 更新供应商 */
  update: async (id: string, vendor: Partial<Vendor>): Promise<Vendor> => {
    const apiData: any = {};
    if (vendor.name !== undefined) apiData.name = vendor.name;
    if (vendor.nickname !== undefined) apiData.nickname = vendor.nickname;
    if (vendor.vendorTypeId !== undefined) apiData.vendor_type_id = vendor.vendorTypeId;
    if (vendor.isActive !== undefined) apiData.is_active = vendor.isActive;
    if (vendor.categories !== undefined) apiData.categories = vendor.categories;
    if (vendor.note !== undefined) apiData.note = vendor.note;
    if (vendor.avatar !== undefined) apiData.avatar = vendor.avatar;

    const data = await fetchJson<any>(`${BASE_API}/organization/vendors/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapVendorFromApi(data);
  },
  /** 删除供应商 */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/organization/vendors/${id}`, { method: 'DELETE' });
  },
};
