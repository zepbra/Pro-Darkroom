import React from 'react';

export type InspectorTabId = 'edit' | 'optics' | 'masking' | 'detail';

interface TabItem {
  id: InspectorTabId;
  label: string;
  shortcut: string;
  icon: React.ReactNode;
}

const TABS: TabItem[] = [
  {
    id: 'edit',
    label: 'Edit',
    shortcut: '1',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" />
        <line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" />
        <line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" />
        <line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" />
        <line x1="17" y1="16" x2="23" y2="16" />
      </svg>
    ),
  },
  {
    id: 'optics',
    label: 'Crop & Optics',
    shortcut: '2',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M6 2v14a2 2 0 0 0 2 2h14" /><path d="M18 22V8a2 2 0 0 0-2-2H2" />
      </svg>
    ),
  },
  {
    id: 'masking',
    label: 'Masking',
    shortcut: '3',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />
        <circle cx="12" cy="12" r="4" />
      </svg>
    ),
  },
  {
    id: 'detail',
    label: 'Detail & Batch',
    shortcut: '4',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" />
      </svg>
    ),
  },
];

interface InspectorTabsProps {
  activeTab: InspectorTabId;
  onChange: (tab: InspectorTabId) => void;
}

export const InspectorTabs: React.FC<InspectorTabsProps> = ({ activeTab, onChange }) => {
  return (
    <div className="inspector-rail" role="tablist" aria-label="Studio Tool Panels" aria-orientation="vertical">
      {TABS.map((tab) => {
        const selected = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-label={`${tab.label} (${tab.shortcut})`}
            title={`${tab.label} (${tab.shortcut})`}
            className={`inspector-rail-btn ${selected ? 'is-active' : ''}`}
            onClick={() => onChange(tab.id)}
          >
            {tab.icon}
            <span className="inspector-rail-label">{tab.label.split(' ')[0]}</span>
          </button>
        );
      })}
    </div>
  );
};