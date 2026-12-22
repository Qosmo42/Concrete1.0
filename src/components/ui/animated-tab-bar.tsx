import * as React from 'react';
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';

export interface TabItem {
  icon: React.ReactNode;
  color: string;
  label?: string;
  badge?: number;
  dot?: boolean;
  ariaLabel?: string;
}

export interface AnimatedTabBarProps {
  items: TabItem[];
  defaultIndex?: number;
  /** Optional controlled active tab index so navigation stays synced with external route changes. */
  activeIndex?: number;
  onTabChange?: (index: number) => void;
  /** Fire onTabChange even when tapping the already-active tab (useful for menu/sheet toggles). */
  allowReselect?: boolean;
  className?: string;
  ariaLabel?: string;
}

export const AnimatedTabBar: React.FC<AnimatedTabBarProps> = ({
  items,
  defaultIndex = 0,
  activeIndex: controlledIndex,
  onTabChange,
  allowReselect = false,
  className = '',
  ariaLabel = 'Tab navigation',
}) => {
  const [internalIndex, setInternalIndex] = useState(defaultIndex);
  const currentIndex = controlledIndex ?? internalIndex;

  const menuRef = useRef<HTMLMenuElement>(null);
  const menuBorderRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const rawId = useId();
  const clipId = `animated-tab-clip-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const offsetMenuBorder = useCallback(() => {
    const activeItem = itemRefs.current[currentIndex];
    const menu = menuRef.current;
    const menuBorder = menuBorderRef.current;

    if (activeItem && menu && menuBorder) {
      const itemRect = activeItem.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const left = Math.round(
        itemRect.left - menuRect.left - (menuBorder.offsetWidth - itemRect.width) / 2
      );
      menuBorder.style.transform = `translate3d(${left}px, 0, 0)`;
    }
  }, [currentIndex]);

  useLayoutEffect(() => {
    offsetMenuBorder();
    const frame = window.requestAnimationFrame(offsetMenuBorder);

    const handleResize = () => {
      if (menuRef.current) {
        menuRef.current.style.setProperty('--atb-timeout', 'none');
      }
      offsetMenuBorder();
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', handleResize);
    };
  }, [offsetMenuBorder, items.length]);

  const handleItemClick = (index: number) => {
    if (menuRef.current) {
      menuRef.current.style.removeProperty('--atb-timeout');
    }
    if (currentIndex === index) {
      if (allowReselect && onTabChange) onTabChange(index);
      return;
    }
    if (controlledIndex === undefined) {
      setInternalIndex(index);
    }
    onTabChange?.(index);
  };

  return (
    <div className={`animated-tab-bar ${className}`}>
      <div className="atb-svg-defs" aria-hidden="true">
        <svg viewBox="0 0 202.9 45.5">
          <clipPath
            id={clipId}
            clipPathUnits="objectBoundingBox"
            transform="scale(0.0049285362247413 0.021978021978022)"
          >
            <path d="M6.7,45.5c5.7,0.1,14.1-0.4,23.3-4c5.7-2.3,9.9-5,18.1-10.5c10.7-7.1,11.8-9.2,20.6-14.3c5-2.9,9.2-5.2,15.2-7 c7.1-2.1,13.3-2.3,17.6-2.1c4.2-0.2,10.5,0.1,17.6,2.1c6.1,1.8,10.2,4.1,15.2,7c8.8,5,9.9,7.1,20.6,14.3c8.3,5.5,12.4,8.2,18.1,10.5 c9.2,3.6,17.6,4.2,23.3,4H6.7z" />
          </clipPath>
        </svg>
      </div>

      <menu className="atb-menu" ref={menuRef} aria-label={ariaLabel}>
        {items.map((item, index) => {
          const isActive = currentIndex === index;
          return (
            <button
              key={item.label || index}
              type="button"
              ref={(el) => {
                itemRefs.current[index] = el;
              }}
              className={`atb-item ${isActive ? 'active' : ''}`}
              style={{ '--bgColorItem': item.color } as React.CSSProperties}
              onClick={() => handleItemClick(index)}
              aria-label={item.ariaLabel || item.label || `Tab ${index + 1}`}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="atb-icon-wrap">
                {item.icon}
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="atb-badge" aria-hidden="true">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
                {item.dot && !item.badge && <span className="atb-dot" aria-hidden="true" />}
              </span>
              {item.label && <span className="atb-label">{item.label}</span>}
            </button>
          );
        })}
        <div
          className="atb-border"
          ref={menuBorderRef}
          style={{ clipPath: `url(#${clipId})` }}
          aria-hidden="true"
        />
      </menu>
    </div>
  );
};

export default AnimatedTabBar;
