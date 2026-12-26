import { Menu } from 'lucide-react';
import { content, type Lang } from './content';
import { BASE, DOCS, GITHUB, REPO } from './links';
import { ThemeToggle } from './theme';

/** The bar at the top of the home page. The docs have their own. */
export function Header({ lang }: { lang: Lang }) {
  const t = content[lang];
  const home = `${BASE}${lang === 'en' ? '/' : '/de/'}`;
  return (
    <header className="wrap nav">
      <a href={home} className="brand">
        <img src={`${BASE}/icon.svg`} alt="" width={32} height={32} />
        Saman
      </a>
      <nav>
        <a href="#product">{t.nav.product}</a>
        <a href="#install">{t.nav.install}</a>
        <a href="#faq">{t.nav.faq}</a>
        <a href={DOCS}>
          {t.nav.docs}
        </a>
      </nav>
      <div className="nav-end">
        <a href={`${BASE}${lang === 'en' ? '/de/' : '/'}`} hrefLang={lang === 'en' ? 'de' : 'en'} className="nav-lang">
          {t.nav.other}
        </a>
        {/* On a phone there is no room for the links: the docs stay in the bar, the rest is in the menu. */}
        <a href={DOCS} className="nav-docs">
          {t.nav.docs}
        </a>
        <ThemeToggle label={t.theme} />
        <details className="nav-menu" onClick={(e) => (e.target as Element).closest('a') && e.currentTarget.removeAttribute('open')}>
          <summary aria-label={t.nav.menu}>
            <Menu size={20} aria-hidden />
          </summary>
          <div>
            <a href={DOCS}>{t.nav.docs}</a>
            <a href="#product">{t.nav.product}</a>
            <a href="#install">{t.nav.install}</a>
            <a href="#faq">{t.nav.faq}</a>
            <a href={GITHUB}>GitHub</a>
            <a href={`${BASE}${lang === 'en' ? '/de/' : '/'}`} hrefLang={lang === 'en' ? 'de' : 'en'}>
              {t.nav.other}
            </a>
          </div>
        </details>
      </div>
    </header>
  );
}

export function Footer({ lang }: { lang: Lang }) {
  const t = content[lang];
  return (
    <footer>
      <div className="wrap foot">
        <span className="brand">
          <img src={`${BASE}/icon.svg`} alt="" width={28} height={28} />
          {t.footer.tagline}
        </span>
        <nav>
          <a href={DOCS}>{t.footer.docs}</a>
          <a href={`${GITHUB}/extension-sdk`}>{t.footer.apps}</a>
          <a href={`${REPO}/blob/main/LICENSE`}>{t.footer.license}</a>
          <a href={`${GITHUB}/.github/blob/main/SECURITY.md`}>{t.footer.security}</a>
        </nav>
      </div>
    </footer>
  );
}
