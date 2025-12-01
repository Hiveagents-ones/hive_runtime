import { type ReactNode, useEffect, useState } from 'react';
import './Header.css';
import logoDay from '../../assets/logo-day.png';
import logoNight from '../../assets/logo-night.png';

interface HeaderProps {
  /** Custom logo element (overrides default logo) */
  logo?: ReactNode;
  /** Show default logo */
  showLogo?: boolean;
  /** Logo click handler */
  onLogoClick?: () => void;
  /** Content for the center section */
  center?: ReactNode;
  /** Content for the right section */
  right?: ReactNode;
  /** Show bottom divider line */
  showDivider?: boolean;
  /** Whether header is hidden (faded out) */
  hidden?: boolean;
  /** Additional className */
  className?: string;
}

export function Header({
  logo,
  showLogo = true,
  onLogoClick,
  center,
  right,
  showDivider = true,
  hidden = false,
  className = '',
}: HeaderProps) {
  const [isDark, setIsDark] = useState(false);

  // Sync with document theme class
  useEffect(() => {
    const updateTheme = () => {
      setIsDark(document.documentElement.classList.contains('theme-dark'));
    };

    updateTheme();

    const observer = new MutationObserver(updateTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => observer.disconnect();
  }, []);

  const defaultLogo = isDark ? logoNight : logoDay;
  const theme = isDark ? 'dark' : 'light';

  return (
    <header className={`header header--${theme} ${hidden ? 'header--hidden' : ''} ${className}`}>
      <div className="header__container">
        {/* Left Section - Logo */}
        <div className="header__left">
          {logo ? (
            <div className="header__logo" onClick={onLogoClick}>
              {logo}
            </div>
          ) : showLogo ? (
            <div className="header__logo" onClick={onLogoClick}>
              <img
                src={defaultLogo}
                alt="Logo"
                className="header__logo-image"
              />
            </div>
          ) : null}
        </div>

        {/* Center Section */}
        {center && (
          <div className="header__center">
            {center}
          </div>
        )}

        {/* Right Section */}
        {right && (
          <div className="header__right">
            {right}
          </div>
        )}
      </div>

      {/* Divider Line */}
      {showDivider && <div className="header__divider" />}
    </header>
  );
}

export default Header;
