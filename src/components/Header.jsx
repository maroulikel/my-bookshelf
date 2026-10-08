export default function Header({ title, subtitle, onSignOut }) {
  return (
    <header className="site-header wrap">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="subtitle">{subtitle}</p>}
      </div>
      {onSignOut && <button type="button" className="link-btn" onClick={onSignOut}>Sign out</button>}
    </header>
  );
}
