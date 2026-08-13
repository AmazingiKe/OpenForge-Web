import React from 'react';
import { ChevronDown } from 'lucide-react';

/** 区块间视觉分隔线 */
export const SectionSeparator = () => (
  <div className="relative py-8">
    <div className="absolute inset-0 flex items-center" aria-hidden="true">
      <div className="w-full border-t border-surface-border border-dashed"></div>
    </div>
    <div className="relative flex justify-center">
      <span className="bg-surface-base px-2 text-text-disabled">
        <ChevronDown size={16} />
      </span>
    </div>
  </div>
);
