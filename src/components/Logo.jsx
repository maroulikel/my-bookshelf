import { APP_NAME } from '../config.js';

// The logo: the app name in lowercase, Commissioner Light, with a terracotta bar underneath
// exactly as wide as the word. It's text, so it scales with its font size (header 24px, sign-in
// and invite pages 32px) and stays sharp.
export default function Logo() {
  return <span className="logo">{APP_NAME.toLocaleLowerCase('el')}</span>;
}
