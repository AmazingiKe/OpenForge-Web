import React, { useState } from 'react';
import {
  DateField,
  DateRangeField,
  MonthYearView,
  DateTimeRangeField,
  TimePicker,
  DateRangeFieldWithHalfDay,
  type DateTimeRangeWithHalfDay,
} from '@/shared/components/date';
import { DemoEcho } from '../components/DemoEcho';

/**
 * 职责：日期与时间类控件的自包含 live demo。
 * 场景：DebugPanel 右侧文档区「日期与时间」分组的预览。
 * 可替换性：每个 demo 自管 state；registry 仅引用组件。
 */

export const DateFieldDemo: React.FC = () => {
  const [value, setValue] = useState('2026-02-11');
  return (
    <div className="overflow-visible">
      <DateField label="日期选择" value={value} onChange={setValue} />
      <DemoEcho>value: {value}</DemoEcho>
    </div>
  );
};

export const TimePickerDemo: React.FC = () => {
  const [value, setValue] = useState('09:30');
  return (
    <div className="overflow-visible">
      <TimePicker label="时间选择" value={value} onChange={setValue} timeStep={15} />
      <DemoEcho>选中时间: {value || '未选择'}</DemoEcho>
    </div>
  );
};

export const DateRangeFieldDemo: React.FC = () => {
  const [range, setRange] = useState({ start: '2026-02-01', end: '2026-02-28' });
  return (
    <div className="overflow-visible">
      <DateRangeField label="任务执行周期" value={range} onChange={setRange} />
      <DemoEcho>Start: {range.start} | End: {range.end}</DemoEcho>
    </div>
  );
};

export const MonthYearViewDemo: React.FC = () => {
  const [month, setMonth] = useState('2026-02');
  return (
    <div>
      <div className="flex justify-center">
        <MonthYearView
          year={2026}
          value={month}
          onSelectMonth={(y, m) => setMonth(`${y}-${String(m).padStart(2, '0')}`)}
          onChangeYear={() => {}}
          monthData={{
            '2026-01': '¥20,000',
            '2026-02': '¥15,000',
            '2026-03': '¥32,000',
          }}
        />
      </div>
      <DemoEcho>选中月份: {month}</DemoEcho>
    </div>
  );
};

export const DateTimeRangeFieldDemo: React.FC = () => {
  const [range, setRange] = useState({
    start: '2026-02-11T09:00',
    end: '2026-02-11T18:00',
  });
  return (
    <div className="overflow-visible">
      <DateTimeRangeField label="会议时间安排" value={range} onChange={setRange} />
      <DemoEcho>ISO: {range.start} ~ {range.end}</DemoEcho>
    </div>
  );
};

export const DateRangeFieldWithHalfDayDemo: React.FC = () => {
  const [range, setRange] = useState<DateTimeRangeWithHalfDay>({
    start: '2026-02-11',
    startHalfDay: 'AM',
    end: '2026-02-15',
    endHalfDay: 'PM',
  });
  return (
    <div className="overflow-visible">
      <DateRangeFieldWithHalfDay label="任务时间范围" value={range} onChange={setRange} />
      <DemoEcho>
        {range.start} {range.startHalfDay} ~ {range.end} {range.endHalfDay}
      </DemoEcho>
    </div>
  );
};
