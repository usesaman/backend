/** The pages of the docs: the few most people need are always visible, the rest waits in closed groups. */
export type Item = { text: string; slug: string };
export type Group = { text: string; items: Item[] };

const group = (text: string, items: [string, string][]): Group => ({ text, items: items.map(([slug, name]) => ({ slug, text: name })) });

export const MAIN = group('Most used', [
  ['getting-started', 'Get started'],
  ['install', 'Install with Docker'],
  ['projects', 'Boards, backlog and sprints'],
  ['issues', 'Working with issues'],
  ['operate', 'Upgrade and backup'],
  ['CONFIGURATION', 'Configuration'],
]);

export const GROUPS: Group[] = [
  group('Working with Saman', [['concepts', 'How work is organised'], ['queries', 'Searching with queries'], ['automations', 'Automations'], ['notifications', 'Notifications'], ['ai', 'AI assistant and MCP'], ['account', 'Your account']]),
  group('Wiki, service desk, assets', [['wiki', 'Wiki'], ['service-desk', 'Service desks'], ['asset-management', 'Assets'], ['operations', 'Operations']]),
  group('Running the server', [['install-native', 'Install without Docker'], ['kubernetes', 'Run on Kubernetes'], ['access', 'People and access'], ['how-it-works', 'How work works'], ['apps', 'Apps and the marketplace'], ['DATA-MIGRATION', 'Data migration']]),
  group('Security and privacy', [['SECURITY-MODEL', 'Security model'], ['privacy', 'Privacy and the GDPR']]),
  group('Developers', [['api', 'Using the API'], ['build-apps', 'Build an app'], ['DEVELOPMENT', 'Development'], ['ARCHITECTURE', 'Architecture']]),
];

export const ITEMS = [MAIN, ...GROUPS].flatMap((g) => g.items);
export const groupOf = (slug: string) => [MAIN, ...GROUPS].find((g) => g.items.some((i) => i.slug === slug));
