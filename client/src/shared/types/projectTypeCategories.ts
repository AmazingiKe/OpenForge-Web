export interface ProjectTypeCategory {
  id: string;
  code: string;
  name: string;
  nameEn?: string;
  shortName?: string;
  note?: string;
  sort: number;
  isActive: boolean;
  isSystem: boolean;
  color?: string;
  createdAt?: string;
  updatedAt?: string;
}
