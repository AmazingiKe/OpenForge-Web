/**
 * 任务表单初始值
 */
import { format, addDays } from 'date-fns';
import type { TaskFormData } from '../types';
import type { Currency } from '@/shared/types';

export const createInitialTaskForm = (): TaskFormData => ({
  name: '',
  code: '',
  workKindId: '',
  duration: 3,
  userId: '',
  projectId: '',
  isNonProjectExpense: false,
  startDate: format(new Date(), 'yyyy-MM-dd'),
  endDate: format(addDays(new Date(), 3), 'yyyy-MM-dd'),
  startHalfDay: 'AM',
  endHalfDay: 'PM',
  revenue: 0,
  location: '',
  quantity: 1,
  unitPrice: 0,
  amount: 0,
  currency: 'CNY' as Currency,
  occurredAt: '',
  supplier: '',
  categoryCode: '',
  invoice: '',
  extraOccurrenceMode: 'point',
  isManualName: false,
  isManualCode: false,
  pipelineStepIds: [],
  appendStepSuffixToName: true,
  additionalTimeSpans: [],
});
