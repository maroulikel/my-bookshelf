import { HugeiconsIcon } from '@hugeicons/react';

// The app's one button. Every button goes through here (see the Button row in VISION.md); the
// look comes from the variant's existing class in src/styles.css / src/addbook.css.
//   variant: 'pill' (default) | 'primary' | 'danger' | 'danger-quiet' | 'link' | 'fab' | 'back'
//            | 'close' | 'google'
//   icon:    a Hugeicons icon, shown before the label (or on its own, then give an aria-label)
// Everything else (onClick, disabled, aria-*, autoFocus, ref, …) goes to the <button>.
const VARIANTS = {
  pill: 'btn-pill',
  primary: 'btn-pill btn-primary',
  danger: 'btn-pill btn-danger',
  'danger-quiet': 'btn-pill btn-danger-quiet',
  link: 'link-btn',
  fab: 'fab',
  back: 'back-btn',
  close: 'close-btn',
  google: 'btn-google',
};

export default function Button({
  variant = 'pill', icon, iconSize = 16, iconStroke = 1.6, className, type = 'button', children, ...rest
}) {
  const classes = [VARIANTS[variant] || VARIANTS.pill, className].filter(Boolean).join(' ');
  return (
    <button type={type} className={classes} {...rest}>
      {icon && (
        <HugeiconsIcon
          className={children ? 'btn-icon' : undefined}
          icon={icon}
          size={iconSize}
          strokeWidth={iconStroke}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
}
