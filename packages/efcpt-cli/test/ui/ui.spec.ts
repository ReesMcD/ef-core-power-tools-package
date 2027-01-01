// Browser tests of the built web UI (dist/web, run `npm run build` first) against the fake engine.
import { access, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { parseCliArgs } from '../../src/args.js';
import { UiController } from '../../src/server/controller.js';
import { startUiServer, type UiServer } from '../../src/server/server.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const fakeEngine = path.join(root, 'test/fixtures/fake-engine.mjs');
const sampleProject = path.join(root, 'test/fixtures/sample-project');
const webRoot = path.join(root, 'dist/web');
const vsFixture = path.join(root, 'test/fixtures/vs-config/efpt.config.json');

let server: UiServer | undefined;

test.afterEach(async () => {
  await server?.close();
  server = undefined;
});

async function startUi(
  options: {
    env?: Record<string, string>;
    setup?: (dir: string) => Promise<void>;
    envFromSetup?: () => Record<string, string>;
  } = {},
) {
  const dir = await mkdtemp(path.join(tmpdir(), 'efcpt-cli-browser-'));
  await cp(sampleProject, dir, { recursive: true });
  await options.setup?.(dir);
  const controller = new UiController({
    args: parseCliArgs(['--engine', fakeEngine]),
    env: options.envFromSetup?.() ?? options.env ?? { SAMPLE_SHOP_DB: 'Data Source=shop.db' },
    cwd: dir,
    io: { out: () => {}, err: () => {} },
  });
  await controller.init();
  server = await startUiServer({ controller, webRoot });
  const config = async () =>
    JSON.parse((await readFile(path.join(dir, 'efcpt-config.json'), 'utf8')).replace(/^\uFEFF/, ''));
  return { url: server.launchUrl, dir, config };
}

/** A project with two connection strings in its user secrets (where dotnet keeps them: $HOME or %APPDATA%). */
async function withUserSecrets(dir: string): Promise<Record<string, string>> {
  const home = await mkdtemp(path.join(tmpdir(), 'efcpt-cli-home-'));
  const secrets =
    process.platform === 'win32'
      ? path.join(home, 'Microsoft', 'UserSecrets', 'sample-secrets')
      : path.join(home, '.microsoft', 'usersecrets', 'sample-secrets');
  await mkdir(secrets, { recursive: true });
  await writeFile(
    path.join(secrets, 'secrets.json'),
    JSON.stringify({
      'ConnectionStrings:Shop': 'Data Source=shop.db',
      'ConnectionStrings:Audit': 'Data Source=audit.db',
    }),
  );
  const csproj = path.join(dir, 'Sample.csproj');
  await writeFile(
    csproj,
    (await readFile(csproj, 'utf8')).replace(
      '</RootNamespace>',
      '</RootNamespace>\n    <UserSecretsId>sample-secrets</UserSecretsId>',
    ),
  );
  // nothing configured: efcpt-cli should find the user secrets by itself
  const config = JSON.parse(await readFile(path.join(dir, 'efcpt-config.json'), 'utf8'));
  delete config['efcpt-cli'];
  await writeFile(path.join(dir, 'efcpt-config.json'), JSON.stringify(config, null, 2));
  return process.platform === 'win32' ? { APPDATA: home } : { HOME: home };
}

test('shows the project and database objects, and saves selection changes', async ({ page }) => {
  const ui = await startUi();
  await page.goto(ui.url);

  await expect(page.getByText('Sample · EF Core 10')).toBeVisible();
  await expect(page.getByText('environment variable SAMPLE_SHOP_DB · sqlite')).toBeVisible();

  const customers = page.getByRole('checkbox', { name: 'Customers', exact: true });
  await expect(customers).toBeChecked(); // refresh-object-lists is on: new objects are generated
  await expect(page.getByText('3 of 3 selected')).toBeVisible();

  await customers.uncheck();
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await expect(page.getByText('2 of 3 selected')).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Unsaved changes')).toBeHidden();

  const saved = await ui.config();
  expect(saved.tables).toContainEqual({ name: 'Customers', exclude: true });
  expect(saved['efcpt-cli'].connection).toEqual({ env: 'SAMPLE_SHOP_DB' });
});

test('group checkbox, filter, column exclusion and wildcard rules', async ({ page }) => {
  const ui = await startUi();
  await page.goto(ui.url);

  // Tables group: untick all, tri-state after ticking one
  const tablesGroup = page.getByRole('checkbox', { name: 'Select all in Tables' });
  await tablesGroup.uncheck();
  await expect(page.getByText('1 of 3 selected')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Orders', exact: true }).check();
  await expect(tablesGroup).toHaveAttribute('aria-checked', 'mixed');

  // Open Orders in the inspector and exclude a column; primary keys can't be excluded
  await page.getByRole('button', { name: 'Orders', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /^Id INTEGER/ })).toBeDisabled();
  await page.getByRole('checkbox', { name: /^Notes TEXT/ }).uncheck();
  await expect(page.getByText('3 columns · 1 excluded')).toBeVisible();
  await expect(page.getByTitle('1 column excluded')).toBeVisible();

  // Filter
  await page.getByLabel('Filter objects').fill('big');
  await expect(page.getByRole('checkbox', { name: 'Orders', exact: true })).toBeHidden();
  await expect(page.getByRole('checkbox', { name: 'BigOrders', exact: true })).toBeVisible();
  await page.getByLabel('Filter objects').fill('');

  // Wildcard rule on views, from the Views overview
  await page.getByRole('button', { name: 'Views', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Views' })).toBeVisible();
  await page.getByLabel('New exclusion rule').fill('Big*');
  await page.getByRole('button', { name: 'Add rule' }).click();
  await expect(page.getByRole('checkbox', { name: 'BigOrders', exact: true })).not.toBeChecked();

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Unsaved changes')).toBeHidden();
  const saved = await ui.config();
  expect(saved.tables).toEqual(
    expect.arrayContaining([
      { name: 'Customers', exclude: true },
      { name: 'Orders', excludedColumns: ['Notes'] },
    ]),
  );
  expect(saved.views).toEqual([{ exclusionWildcard: 'Big*' }]);
});

test('settings form writes only changed options, and generation shows the result', async ({ page }) => {
  const ui = await startUi();
  await page.goto(ui.url);
  await page.getByRole('tab', { name: 'Settings' }).click();

  const annotations = page.getByLabel(/Use DataAnnotation attributes/);
  await expect(annotations).not.toBeChecked();
  await annotations.check();
  await expect(page.getByLabel(/Use nullable reference types/)).toBeChecked(); // engine default
  await expect(page.getByLabel('Global path to T4 templates')).toBeDisabled();
  await page.getByRole('textbox', { name: 'Name of DbContext class' }).fill('StoreContext');

  await page.getByRole('button', { name: 'Save & Generate' }).click();
  await expect(page.getByRole('heading', { name: 'Generated 1 file' })).toBeVisible();

  const saved = await ui.config();
  expect(saved['code-generation']).toEqual({ 'refresh-object-lists': true, 'use-data-annotations': true });
  expect(saved.names['dbcontext-name']).toBe('StoreContext');
});

test('asks for a connection when none is configured, without saving it', async ({ page }) => {
  const ui = await startUi({ env: {} });
  await page.goto(ui.url);

  await expect(page.getByRole('heading', { name: 'Database connection' })).toBeVisible();
  await expect(page.getByText('SAMPLE_SHOP_DB (from efcpt-cli.connection.env) is not set')).toBeVisible();
  await page
    .getByLabel('Connection string, or path to a .dacpac')
    .fill('Data Source=typed.db;Password=hunter2');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();

  await expect(page.getByRole('checkbox', { name: 'Customers', exact: true })).toBeVisible();
  await expect(page.getByText('entered in the UI')).toBeVisible();
  expect(await page.content()).not.toContain('hunter2');
  expect(JSON.stringify(await ui.config())).not.toContain('hunter2');
});

test('lets you pick one of several configs, or create a new one', async ({ page }) => {
  const ui = await startUi({ setup: (dir) => writeFile(path.join(dir, 'billing.efcpt.json'), '{}') });
  await page.goto(ui.url);

  await expect(page.getByRole('heading', { name: 'Choose a config' })).toBeVisible();
  await page.getByRole('button', { name: 'billing.efcpt.json' }).click();
  await expect(page.getByLabel('Config file')).toHaveValue('billing.efcpt.json');

  await page.getByLabel('Config file').selectOption('__new');
  await page.getByLabel(/Create a new config/).fill('Data/Sales/efcpt-config.json');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByLabel('Config file')).toHaveValue(path.join('Data', 'Sales', 'efcpt-config.json'));

  const created = JSON.parse(await readFile(path.join(ui.dir, 'Data/Sales/efcpt-config.json'), 'utf8'));
  // billing.efcpt.json has no connection, so the DbContext is named after the project
  expect(created.names).toEqual({ 'dbcontext-name': 'SampleContext', 'root-namespace': 'Sample.Shop' });
});

test('hides configs in dot folders, filters and scrolls a long list', async ({ page }) => {
  const ui = await startUi({
    setup: async (dir) => {
      for (let i = 1; i <= 30; i++) {
        await mkdir(path.join(dir, `Area${i}`, 'Data'), { recursive: true });
        await writeFile(path.join(dir, `Area${i}`, 'Data', `efpt.Area${i}Context.config.json`), '{}');
      }
      for (const tree of ['one', 'two']) {
        const folder = path.join(dir, '.claude', 'worktrees', tree, 'Data');
        await mkdir(folder, { recursive: true });
        await writeFile(path.join(folder, 'efpt.config.json'), '{}');
      }
    },
  });
  await page.setViewportSize({ width: 1000, height: 600 });
  await page.goto(ui.url);

  await expect(page.getByRole('heading', { name: 'Choose a config' })).toBeVisible();
  await expect(page.getByRole('button', { name: /\.claude/ })).toHaveCount(0);
  await expect(page.getByLabel('Config file')).toHaveCount(0);

  // The last one can be scrolled to, and the create form below the list stays reachable
  const last = page.getByRole('button', {
    name: path.join('Area9', 'Data', 'efpt.Area9Context.config.json'),
  });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await page.getByLabel(/Create a new config/).scrollIntoViewIfNeeded();
  await expect(page.getByLabel(/Create a new config/)).toBeInViewport();

  await page.getByRole('checkbox', { name: /Show 2 configs in hidden folders/ }).click();
  await expect(page.getByRole('button', { name: /\.claude/ })).toHaveCount(2);

  await page.getByLabel('Filter configs').fill('area17');
  await expect(page.getByRole('button', { name: /efpt\.Area17Context/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /efpt\.Area1Context/ })).toHaveCount(0);
  await page.getByLabel('Filter configs').press('Enter');
  await expect(page.getByLabel('Config file')).toHaveValue(
    path.join('Area17', 'Data', 'efpt.Area17Context.config.json'),
  );
  // The header's list leaves the hidden ones out too
  await expect(page.getByLabel('Config file').locator('option', { hasText: '.claude' })).toHaveCount(0);
});

test('edits a Visual Studio extension config in place', async ({ page }) => {
  const ui = await startUi({
    setup: async (dir) => {
      await rm(path.join(dir, 'efcpt-config.json'));
      await writeFile(path.join(dir, 'efpt.config.json'), await readFile(vsFixture));
    },
  });
  const vsPath = path.join(ui.dir, 'efpt.config.json');
  const original = JSON.parse((await readFile(vsPath, 'utf8')).replace(/^\uFEFF/, ''));
  await page.goto(ui.url);

  // The only config, so it opens directly. It has no connection.
  await expect(page.getByLabel('Config file')).toHaveValue('efpt.config.json');
  await expect(page.getByRole('heading', { name: 'Database connection' })).toBeVisible();
  await page.getByLabel('Connection string, or path to a .dacpac').fill('Data Source=shop.db');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();

  // As in Visual Studio, only the listed objects are generated. Exclusion rules aren't offered.
  await expect(page.getByRole('checkbox', { name: 'Customers', exact: true })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'BigOrders', exact: true })).toBeChecked();
  await expect(page.getByLabel('New exclusion rule')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'BigOrders', exact: true }).uncheck();

  // Only the options the extension has are shown
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByText(/Visual Studio extension's config/)).toBeVisible();
  await expect(page.getByLabel(/Mermaid ER diagram/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Unsaved changes')).toHaveCount(0);

  const savedText = await readFile(vsPath, 'utf8');
  expect(savedText.startsWith('\uFEFF')).toBe(true);
  const saved = JSON.parse(savedText.replace(/^\uFEFF/, ''));
  expect(saved).toEqual({
    ...original,
    Tables: original.Tables.filter((t: { Name: string }) => t.Name !== 'BigOrders'),
  });
  await expect(access(path.join(ui.dir, 'efcpt-config.json'))).rejects.toThrow();
});

test("uses a connection string from the project's user secrets, and saves the choice", async ({ page }) => {
  let env: Record<string, string> = {};
  const ui = await startUi({
    env: {},
    setup: async (dir) => {
      env = await withUserSecrets(dir);
    },
    envFromSetup: () => env,
  });
  await page.goto(ui.url);

  await expect(page.getByRole('heading', { name: 'Database connection' })).toBeVisible();
  await page.getByRole('button', { name: 'Use ConnectionStrings:Shop' }).click();
  await expect(page.getByRole('checkbox', { name: 'Customers', exact: true })).toBeVisible();
  await expect(page.getByText('user secret ConnectionStrings:Shop')).toBeVisible();
  expect((await ui.config())['efcpt-cli']).toEqual({
    connection: { 'user-secrets': 'ConnectionStrings:Shop' },
  });
});

test('refuses access without the token', async ({ page }) => {
  await startUi();
  const response = await page.goto(server!.url);
  expect(response?.status()).toBe(403);
});
