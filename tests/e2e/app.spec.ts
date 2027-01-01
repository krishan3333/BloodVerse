import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type Page, expect, test as base } from '@playwright/test';

const APP = path.resolve(import.meta.dirname, '../..');

interface Launched { root: string; url: string }

/** Starts the real command on a throwaway project and stops it afterwards. */
const test = base.extend<{ launch: (prepare: (root: string) => void, args?: string[]) => Promise<Launched>; problems: string[] }>({
  launch: async ({}, use) => {
    const started: { child: ChildProcess; dir: string }[] = [];
    await use(async (prepare, args = []) => {
      const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'bloodverse e2e '));
      const root = path.join(dir, 'my project');
      fs.mkdirSync(root);
      prepare(root);
      const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(APP, 'apps/bridge/src/main.ts'), 'open', root, ...args], { env: { ...process.env, INIT_CWD: undefined } });
      started.push({ child, dir });
      const url = await new Promise<string>((resolve, reject) => {
        let out = '';
        const read = (d: Buffer) => { out += d; const m = /Open (http\S+)/.exec(out); if (m) resolve(m[1]!); };
        child.stdout!.on('data', read);
        child.stderr!.on('data', read);
        child.on('exit', () => reject(new Error(`The app stopped early: ${out}`)));
      });
      return { root, url };
    });
    for (const { child, dir } of started) {
      const gone = new Promise((r) => child.once('exit', r));
      child.kill();
      await gone;
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  },
  problems: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('request', (r) => { if (!/^(http:\/\/127\.0\.0\.1:|data:|blob:)/.test(r.url())) problems.push(`outside request: ${r.url()}`); });
    await use(problems);
  },
});

const fixture = (root: string) => {
  fs.cpSync(path.join(APP, 'fixtures/mixed-repo'), root, { recursive: true });
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd: root });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'start');
};

const details = (page: Page) => page.getByRole('complementary', { name: 'File details' });
const revision = (page: Page) => page.getByTestId('revision');

/** Moves the mouse over the city until the tooltip names the file, then clicks there. */
async function clickBuilding(page: Page, file: string) {
  const canvas = (await page.locator('canvas').boundingBox())!;
  const tip = page.getByRole('tooltip');
  for (let y = 0.2; y < 0.85; y += 0.025) {
    for (let x = 0.15; x < 0.85; x += 0.02) {
      const at = [canvas.x + canvas.width * x, canvas.y + canvas.height * y] as const;
      await page.mouse.move(...at);
      await page.waitForTimeout(20); // The tooltip follows on the next frame.
      if ((await tip.allInnerTexts()).some((t) => t.startsWith(`${file}\n`))) {
        await page.mouse.click(...at);
        return;
      }
    }
  }
  throw new Error(`No building for ${file} was found by hovering`);
}

test('explore: click a building, follow its importer, search, impact, export', async ({ page, launch, problems }) => {
  const { url, root } = await launch(fixture);
  await page.goto(url);
  await expect(revision(page)).toHaveText('Revision 1');
  expect(page.url()).not.toContain('token');
  await page.waitForTimeout(500);
  const labels = page.getByTestId('district-labels').locator('span');
  expect((await labels.allInnerTexts()).sort()).toEqual(['dir with space', 'docs', 'native', 'src', 'tools']);
  for (const label of await labels.all()) await expect(label).toBeVisible();
  await clickBuilding(page, 'src/session.ts');
  const panel = details(page);
  await expect(panel.getByRole('heading', { name: 'src/session.ts' })).toBeVisible();
  await expect(panel.getByRole('region', { name: 'Source of src/session.ts' })).toContainText('export function current(): string');
  await expect(panel).toContainText('1 direct, 2 through other files');
  await page.screenshot({ path: 'test-results/city-selected.png' });

  await panel.getByRole('button', { name: /^src\/auth\.ts line 1$/ }).click();
  await expect(panel.getByRole('heading', { name: 'src/auth.ts' })).toBeVisible();
  await panel.getByRole('button', { name: /^src\/main\.ts line 1$/ }).click();
  await expect(panel.getByRole('heading', { name: 'src/main.ts' })).toBeVisible();
  await expect(panel.locator('[data-highlighted]')).toHaveText("1import { login } from './auth';");
  await expect(panel.getByRole('button', { name: './missing not resolved' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'react external package' })).toBeVisible();
  await expect(panel.getByRole('button', { name: '<expression> computed path' })).toBeVisible();

  await page.keyboard.press('Escape');
  await page.keyboard.press('/');
  await page.keyboard.type('broken');
  await page.getByRole('list', { name: 'Search results' }).getByRole('button', { name: /^src\/broken\.ts/ }).click();
  await expect(panel).toContainText('Parse errors');

  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export graph' }).click();
  const exported = fs.readFileSync(await (await saved).path(), 'utf8');
  expect(JSON.parse(exported).schemaVersion).toBe(1);
  expect(exported).not.toContain('text.trim');
  expect(exported).not.toContain(path.basename(path.dirname(root)));
  expect(problems).toEqual([]);
});

test('live: outside edits and deletions appear without a reload', async ({ page, launch, problems }) => {
  const { url, root } = await launch(fixture);
  await page.goto(url);
  await expect(revision(page)).toHaveText('Revision 1');
  await page.getByRole('searchbox').fill('session.ts');
  await page.getByRole('list', { name: 'Search results' }).getByRole('button').first().click();
  const panel = details(page);
  await expect(panel).toContainText('clean');

  const started = Date.now();
  fs.writeFileSync(path.join(root, 'src/session.ts'), "export const current = () => 'edited outside';\n");
  await expect(panel).toContainText('edited outside', { timeout: 5000 });
  console.log(`changed file to UI: ${Date.now() - started} ms`);
  await expect(panel).toContainText('modified');
  await expect(panel.getByRole('heading', { name: 'src/session.ts' })).toBeVisible();

  fs.writeFileSync(path.join(root, 'src/fresh.ts'), "import './session';\n");
  await expect(panel.getByRole('button', { name: /src\/fresh\.ts line 1/ })).toBeVisible({ timeout: 5000 });

  fs.rmSync(path.join(root, 'src/session.ts'));
  await expect(page.getByRole('status')).toContainText('src/session.ts was deleted or moved.', { timeout: 5000 });
  await expect(page.getByRole('navigation', { name: 'Files' })).toContainText('deleted');
  expect(problems).toEqual([]);
});

test('list view works with the keyboard alone', async ({ page, launch, problems }) => {
  const { url } = await launch(fixture);
  await page.goto(url);
  await page.getByRole('button', { name: 'List view' }).press('Enter');
  await page.getByLabel('Language', { exact: true }).selectOption('python');
  const rows = page.getByRole('table').getByRole('button');
  await expect(rows).toHaveText(['tools/report.py']);
  await rows.first().press('Enter');
  await expect(details(page)).toContainText('No analyzer for python yet.');
  await expect(details(page)).toContainText('Imports are not analysed for this file.');
  expect(problems).toEqual([]);
});

test('an empty folder without Git, then its first file', async ({ page, launch }) => {
  const { url, root } = await launch(() => {});
  await page.goto(url);
  await expect(page.getByText('No files to show')).toBeVisible();
  await expect(page.getByText('Not a Git repository')).toBeVisible();
  fs.writeFileSync(path.join(root, 'first.py'), 'x = 1\n');
  await expect(page.locator('canvas')).toBeVisible({ timeout: 5000 });
});

test('a large project opens as clusters', async ({ page, launch, problems }) => {
  const { url } = await launch((root) => {
    for (let d = 0; d < 30; d++) {
      fs.mkdirSync(path.join(root, `pkg${d}`));
      for (let f = 0; f < 50; f++) fs.writeFileSync(path.join(root, `pkg${d}/f${f}.ts`), `import './f${(f + 1) % 50}';\n`.repeat(1 + (f % 9)));
    }
  }, ['--max-files', '1400']);
  await page.goto(url);
  await expect(page.getByText(/Showing [\d,.\s]+ of 1,400 files/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('status')).toContainText('Only the first 1,400 files were indexed');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/large.png' });
  expect(problems).toEqual([]);
});

test('an old link explains itself', async ({ page, launch }) => {
  const { url } = await launch(() => {});
  await page.goto(url.replace(/token=.*/, 'token=stale'));
  await expect(page.getByText('This link has expired')).toBeVisible();
});
