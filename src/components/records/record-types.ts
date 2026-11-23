import type { Company, Opportunity, Person, TargetType } from '@/lib/types';
import { personName } from '@/lib/types';

export type AnyRecord = Company | Person | Opportunity;

export const TARGET_LABEL: Record<TargetType, string> = {
  company: '公司',
  person: '联系人',
  opportunity: '商机',
};

/** 目标类型 → API 路径 */
export const ENTITY_PATH: Record<TargetType, string> = {
  company: 'companies',
  person: 'people',
  opportunity: 'opportunities',
};

export function recordName(record: AnyRecord | undefined, targetType: TargetType): string {
  if (!record) return '';
  if (targetType === 'person') return personName(record as Person);
  return (record as Company | Opportunity).name;
}
