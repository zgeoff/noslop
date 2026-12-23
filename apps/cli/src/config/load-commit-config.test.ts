import { expect, test } from 'bun:test';
import { createGitHubConnection } from '@noslop/github';
import { github } from '@noslop/github/test-utils/github-network';
import { loadCommitConfig } from './load-commit-config';

function setupTest() {
  return {
    load: (commit: string) =>
      loadCommitConfig(
        () => createGitHubConnection(null),
        { owner: 'example', repo: 'app', number: 9 },
        commit,
      ),
  };
}

test('it names a file read through a link that leaves the repo when another rules file is missing', async () => {
  const ctx = setupTest();
  const commit = 'a'.repeat(40);

  github.repos.seed({ fullName: 'example/app' });

  github.commits.seed({
    repo: 'example/app',
    sha: commit,
    files: {
      'review.json': '{ "rules": ["missing.md", "skills/style.md"] }\n',
      skills: { symlink: '../outside' },
    },
  });

  await expect(ctx.load(commit)).rejects.toThrowWithMessage(
    Error,
    /does not exist; the config at a{12} reads files through symlinks that leave the repo, which GitHub cannot serve: skills\/style\.md \(under skills, a link to \.\.\/outside\)$/u,
  );
});

test("it names a parent config's rules file read through a link that leaves the parent's repo", async () => {
  const ctx = setupTest();
  const commit = 'a'.repeat(40);

  github.repos.seed({ fullName: 'example/app' });

  github.commits.seed({
    repo: 'example/app',
    sha: commit,
    files: { 'review.json': '{ "extends": "github:example/noslop-config/review.json@v2" }\n' },
  });

  github.repos.seed({ fullName: 'example/noslop-config' });

  github.branches.seed({
    repo: 'example/noslop-config',
    name: 'v2',
    files: {
      'review.json': '{ "rules": ["skills/style.md"] }\n',
      skills: { symlink: '/opt/skills' },
    },
  });

  await expect(ctx.load(commit)).rejects.toThrowWithMessage(
    Error,
    `the config at aaaaaaaaaaaa reads files through symlinks that leave the repo, which GitHub cannot serve: github:example/noslop-config/skills/style.md (under skills, a link to /opt/skills)`,
  );
});
