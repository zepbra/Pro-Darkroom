import React from 'react';

export interface FilmstripItem {
  id: string;
  file: File;
  name: string;
  thumbUrl: string;
  hasEdits: boolean;
}

interface FilmstripProps {
  items: FilmstripItem[];
  activeId: string | null;
  hasCopiedSettings: boolean;
  onSelect: (id: string) => void;
  onStep: (delta: -1 | 1) => void;
  onCopySettings: () => void;
  onPasteSettings: () => void;
  onAddFiles: (files: FileList) => void;
  onRemove: (id: string) => void;
}

export const Filmstrip: React.FC<FilmstripProps> = ({
  items,
  activeId,
  hasCopiedSettings,
  onSelect,
  onStep,
  onCopySettings,
  onPasteSettings,
  onAddFiles,
  onRemove,
}) => {
  if (items.length === 0) return null;

  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === activeId)
  );

  return (
    <div className="filmstrip-bar" role="region" aria-label="Session Filmstrip">
      {items.length > 1 && (
        <div className="filmstrip-nav-group">
          <button
            type="button"
            className="filmstrip-action-btn icon-only"
            onClick={() => onStep(-1)}
            title="Previous Photo (←)"
            aria-label="Previous Photo"
          >
            ◀
          </button>
          <span className="filmstrip-counter">
            {activeIndex + 1}/{items.length}
          </span>
          <button
            type="button"
            className="filmstrip-action-btn icon-only"
            onClick={() => onStep(1)}
            title="Next Photo (→)"
            aria-label="Next Photo"
          >
            ▶
          </button>
        </div>
      )}

      <div className="filmstrip-track" role="listbox" aria-label="Photos">
        {items.map((item, idx) => {
          const isActive = item.id === activeId;
          return (
            <div
              key={item.id}
              role="option"
              aria-selected={isActive}
              tabIndex={0}
              className={`filmstrip-item ${isActive ? 'is-active' : ''}`}
              onClick={() => onSelect(item.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(item.id);
                }
              }}
              title={`${idx + 1}. ${item.name}`}
            >
              <img src={item.thumbUrl} alt={item.name} className="filmstrip-thumb" />
              <span className="filmstrip-index">{idx + 1}</span>
              {item.hasEdits && <span className="filmstrip-edited-dot" title="Edited" />}
              {items.length > 1 && (
                <button
                  type="button"
                  className="filmstrip-remove"
                  aria-label={`Remove ${item.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(item.id);
                  }}
                >
                  ✕
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="filmstrip-tools-group">
        <button
          type="button"
          className="filmstrip-action-btn"
          onClick={onCopySettings}
          title="Copy Color & Tone Settings (Ctrl+Shift+C)"
        >
          📋 Copy
        </button>
        <button
          type="button"
          className={`filmstrip-action-btn ${hasCopiedSettings ? 'is-ready' : ''}`}
          onClick={onPasteSettings}
          disabled={!hasCopiedSettings}
          title="Paste Settings to Current Photo (Ctrl+Shift+V)"
        >
          📥 Paste
        </button>

        <label className="filmstrip-add-btn" title="Add more photos to session">
          <span>+</span>
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onAddFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
        </label>
      </div>
    </div>
  );
};