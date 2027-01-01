import { expect, it } from 'vitest';
import { startServer } from '../src/server.ts';
import { copyFixture, open, tempDir } from './helpers.ts';

it('stops promptly in the middle of a scan with a page connected', async () => {
  const session = open(copyFixture());
  const server = await startServer(session, { webDir: tempDir('web') });
  await session.watch();
  const res = await fetch(`http://127.0.0.1:${server.port}/api/events`, { headers: { authorization: `Bearer ${server.token}` } });
  const scan = session.refresh();
  const started = Date.now();
  await Promise.all([server.close(), session.close()]);
  await scan;
  expect(Date.now() - started).toBeLessThan(2000);
  await res.body!.cancel().catch(() => {});
  await expect(fetch(`http://127.0.0.1:${server.port}/`)).rejects.toThrow();
});
