import React, { useState, useEffect, useRef } from 'react';

interface EditableValueBadgeProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  suffix?: string;
  showPlusSign?: boolean;
  disabled?: boolean;
  onChange: (newValue: number) => void;
}

export const EditableValueBadge: React.FC<EditableValueBadgeProps> = ({
  value,
  min,
  max,
  step = 1,
  defaultValue = 0,
  suffix = '',
  showPlusSign = true,
  disabled = false,
  onChange,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const inputRef = useRef<HTMLInputElement>(null);

  const precision = step < 1 ? Math.ceil(-Math.log10(step)) : 0;

  const normalize = (num: number) => {
    const clamped = Math.min(max, Math.max(min, num));
    return Number(clamped.toFixed(precision));
  };

  useEffect(() => {
    if (!isEditing) {
      setDraft(String(value));
    }
  }, [value, isEditing]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const commitValue = (raw: string) => {
    const cleaned = raw.trim().replace(/^\+/, '');
    const parsed = cleaned === '' ? NaN : Number(cleaned);
    if (Number.isFinite(parsed)) {
      const finalVal = normalize(parsed);
      onChange(finalVal);
      setDraft(String(finalVal));
    } else {
      setDraft(String(value));
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitValue(draft);
    } else if (e.key === 'Escape') {
      setDraft(String(value));
      setIsEditing(false);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const delta = e.key === 'ArrowUp' ? step : -step;
      const next = normalize(value + delta);
      onChange(next);
      setDraft(String(next));
    }
  };

  const formattedDisplay = `${showPlusSign && value > 0 ? '+' : ''}${value}${suffix}`;
  const isModified = value !== defaultValue;

  if (isEditing && !disabled) {
    return (
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        aria-label="Enter parameter value"
        className="editable-value-input"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commitValue(draft)}
        onKeyDown={handleKeyDown}
        onClick={(e) => e.stopPropagation()}
      />
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      className={`editable-value-badge${isModified ? ' modified' : ''}`}
      title="Click to enter value directly"
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) setIsEditing(true);
      }}
    >
      {formattedDisplay}
    </button>
  );
};
