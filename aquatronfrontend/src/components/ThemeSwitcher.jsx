import React, { useState } from 'react';
import './ThemeSwitcher.css';

const ThemeSwitcher = ({ onThemeChange, initialTheme = 'light', mode }) => {
  const [theme, setTheme] = useState(initialTheme);

  // 0 = light, 1 = dark
  const [position, setPosition] = useState(initialTheme === 'dark' ? 1 : 0);
  // Snap to 0 or 1 only
  const snap = (val) => (val > 0.5 ? 1 : 0);

  const handleToggle = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
    setPosition(newTheme === 'dark' ? 1 : 0);
    if (onThemeChange) onThemeChange(newTheme);
  };

  // Drag logic: snap to left/right
  const handleDrag = (e) => {
    const rect = e.target.parentNode.getBoundingClientRect();
    const x = e.type === 'touchmove' ? e.touches[0].clientX : e.clientX;
    const percent = Math.min(Math.max((x - rect.left) / rect.width, 0), 1);
    const snapped = snap(percent);
    setPosition(snapped);
    const newTheme = snapped === 1 ? 'dark' : 'light';
    if (theme !== newTheme) {
      setTheme(newTheme);
      if (onThemeChange) onThemeChange(newTheme);
    }
  };

  const labelStyle = mode === 'dark' ? { color: '#00bfff' } : {};
  return (
    <div className="theme-switcher">
      <span className="theme-label" style={labelStyle}>Light Mode</span>
      <div
        className="theme-slider"
        onClick={handleToggle}
        onMouseMove={e => e.buttons === 1 && handleDrag(e)}
        onTouchMove={handleDrag}
      >
        <div
          className="theme-toggle"
          style={{ left: position === 1 ? '54px' : '3px' }}
        >
          {theme === 'light' ? (
            <span className="icon sun">☀️</span>
          ) : (
            <span className="icon moon">🌙</span>
          )}
        </div>
      </div>
      <span className="theme-label" style={labelStyle}>Dark Mode</span>
    </div>
  );
};

export default ThemeSwitcher;
