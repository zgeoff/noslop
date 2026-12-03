import { expect, test } from 'bun:test';
import { join } from 'node:path';
import releaseConfig from './release-please-config.json' with { type: 'json' };

test("it gives the shared release job the branch release-please names after the CLI's component", async () => {
  const text = await Bun.file(join(import.meta.dir, '.github/workflows/main.yml')).text();

  const workflow: unknown = Bun.YAML.parse(text);

  expect(workflow).toMatchObject({
    jobs: {
      release: {
        with: {
          'release-branch': `release-please--branches--main--components--${releaseConfig.packages['.'].component}`,
        },
      },
    },
  });
});

test('it runs the pack job only when pick-tests picked it, and publishes only a packed tarball', async () => {
  const text = await Bun.file(join(import.meta.dir, '.github/workflows/main.yml')).text();

  const workflow: unknown = Bun.YAML.parse(text);

  expect(workflow).toMatchObject({
    jobs: {
      pack: {
        if: expect.stringMatching(
          /needs\.pick-tests\.result == 'success' && fromJSON\(needs\.pick-tests\.outputs\.runs\)\['pack'\]/u,
        ),
      },
      'publish-release': {
        if: expect.stringContaining("needs.pack.result == 'success'"),
      },
    },
  });
});
