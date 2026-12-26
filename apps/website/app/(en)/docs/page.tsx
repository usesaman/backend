import type { Metadata } from 'next';
import { docsMetadata } from '../../../components/docs/seo';
import { DocsShell } from '../../../components/docs/shell';
import { DOCS } from '../../../components/links';

export const metadata: Metadata = docsMetadata('Start', 'How to use, run and build on Saman, the self-hosted work management.', DOCS);

/** Only what most people come for. Everything else is in the sidebar and the search. */
const CARDS = [
  ['getting-started', 'Get started', 'Your first project in about 15 minutes.'],
  ['install', 'Install', 'Run Saman with Docker in about 10 minutes.'],
  ['projects', 'Boards and sprints', 'Plan and follow the work of a team.'],
  ['issues', 'Issues', 'Create, edit and move the work itself.'],
  ['operate', 'Upgrade and backup', 'Keep your installation current and safe.'],
  ['CONFIGURATION', 'Configuration', 'All settings of the server.'],
];

export default function Page() {
  return (
    <DocsShell>
      <h1 className="start-title">What do you want to do?</h1>
      <ul className="cards">
        {CARDS.map(([slug, title, text]) => (
          <li key={slug}>
            <a href={`${DOCS}${slug}/`}>
              <strong>{title}</strong>
              <span>{text}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="start-hint">Something else? Search at the top, or open a topic under “More”.</p>
    </DocsShell>
  );
}
