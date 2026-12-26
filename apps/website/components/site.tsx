'use client';

import { Accordion, Button, buttonVariants } from '@heroui/react';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { content, type Lang } from './content';
import { Scene } from './film/scene';
import { Showcase } from './film/showcase';
import { Footer, Header } from './chrome';
import { DEMO, DOCS, GITHUB, REPO } from './links';

const RAW = 'https://raw.githubusercontent.com/usesaman/saman/main/deploy';
const COMMANDS = `mkdir saman && cd saman
curl -fsSLO ${RAW}/docker-compose.yml
curl -fsSL  ${RAW}/.env.example -o .env
# fill in .env
docker compose up -d`;

function Install({ copy, copied }: { copy: string; copied: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="terminal">
      <pre>
        <code>{COMMANDS}</code>
      </pre>
      <Button
        size="sm"
        variant="secondary"
        className="terminal-copy"
        onPress={async () => {
          await navigator.clipboard.writeText(COMMANDS);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        }}
      >
        {done ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
        {done ? copied : copy}
      </Button>
    </div>
  );
}

export function Site({ lang }: { lang: Lang }) {
  const t = content[lang];
  return (
    <>
      <Header lang={lang} />

      <main>
        <div className="wrap hero">
          <h1>{t.hero.h}</h1>
          <p>{t.hero.p}</p>
          <div className="actions">
            <a className={buttonVariants({ size: 'lg' })} href={DEMO} target="_blank" rel="noopener">
              {t.hero.demo}
            </a>
            <a className={buttonVariants({ size: 'lg', variant: 'outline' })} href={GITHUB}>
              {t.hero.code}
            </a>
          </div>
          <p className="small">{t.hero.kicker}</p>
          <Showcase lang={lang} />
        </div>

        <section className="wrap" id="product" aria-labelledby="film-title">
          <h2 id="film-title">{t.film.title}</h2>
          <p className="lead">{t.film.text}</p>
          {t.film.chapters.map((c) => (
            <article key={c.scene} className="feature">
              <div>
                <h3>{c.title}</h3>
                <p>{c.text}</p>
                <ul>
                  {c.facts.map((fact) => (
                    <li key={fact}>{fact}</li>
                  ))}
                </ul>
              </div>
              <Scene lang={lang} name={c.scene} />
            </article>
          ))}
        </section>

        <section className="wrap">
          <h2>{t.more.title}</h2>
          <dl className="more">
            {t.more.items.map(([name, text]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="wrap">
          <h2>{t.ownTitle}</h2>
          <dl className="more">
            {t.own.map(([name, text]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="wrap split" id="install">
          <div>
            <h2>{t.installTitle}</h2>
            <p>{t.installText}</p>
            <a className={buttonVariants({ variant: 'primary' })} href={`${DOCS}install/`}>
              {t.installMore}
            </a>
            <h3>{t.moveTitle}</h3>
            <p>{t.moveText}</p>
            <a className="link" href={`${REPO}/tree/main/migrate`}>
              {t.moveLink}
            </a>
          </div>
          <Install copy={t.copy} copied={t.copied} />
        </section>

        <section className="wrap">
          <h2>{t.facts.title}</h2>
          <table className="facts">
            <tbody>
              {t.facts.rows.map(([name, text]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="wrap" id="docs">
          <h2>{t.guides.title}</h2>
          <p className="lead">{t.guides.text}</p>
          <ul className="guides">
            {t.guides.items.map(([name, text, page]) => (
              <li key={page}>
                <a href={`${DOCS}${page}/`}>
                  <strong>{name}</strong>
                  <span>{text}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
        <section className="wrap faq" id="faq">
          <h2>{t.faqTitle}</h2>
          <Accordion>
            {t.faq.map(([q, a], i) => (
              <Accordion.Item key={q} id={`q${i}`}>
                <Accordion.Heading>
                  <Accordion.Trigger>
                    {q}
                    <Accordion.Indicator />
                  </Accordion.Trigger>
                </Accordion.Heading>
                <Accordion.Panel>
                  <Accordion.Body>{a}</Accordion.Body>
                </Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion>
        </section>
      </main>

      <Footer lang={lang} />
    </>
  );
}
