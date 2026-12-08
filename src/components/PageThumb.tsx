import type { CSSProperties, ReactNode } from 'react';

interface Props {
  src: string | null;
  label: ReactNode;
  color?: string;
  rotation?: number;
  selected?: boolean;
  dimmed?: boolean;
  badges?: ReactNode;
  actions?: ReactNode;
  onClick?: () => void;
  style?: CSSProperties;
  title?: string;
}

export function PageThumb({ src, label, color, rotation = 0, selected, dimmed, badges, actions, onClick, style, title }: Props) {
  return (
    <div
      className={`thumb${selected ? ' selected' : ''}${dimmed ? ' dimmed' : ''}${onClick ? ' clickable' : ''}`}
      style={{ ...style, ['--accent' as string]: color ?? '#999' }}
      onClick={onClick}
      title={title}
    >
      <div className="thumb-img">
        {src ? (
          <img
            src={src}
            alt=""
            draggable={false}
            style={{
              transform: `rotate(${rotation}deg)`,
              // Une page tournée d'un quart de tour doit tenir dans le cadre une fois pivotée
              ...(rotation % 180 !== 0 ? { maxWidth: 'var(--thumb-h)', maxHeight: 'var(--thumb-w)' } : null),
            }}
          />
        ) : (
          <div className="thumb-loading" />
        )}
        {badges && <div className="thumb-badges">{badges}</div>}
        {actions && <div className="thumb-actions" onPointerDown={(e) => e.stopPropagation()}>{actions}</div>}
      </div>
      <div className="thumb-label">{label}</div>
    </div>
  );
}
