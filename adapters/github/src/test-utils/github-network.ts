import { afterEach } from 'bun:test';
import { createTestNetwork } from '@zgeoff/testing/fetch';
import { createFakeGitHub } from '@zgeoff/testing/github';

export const GITHUB_API_URL = 'https://api.github.com';
export const github = createFakeGitHub({ apiURL: GITHUB_API_URL });

// The one test network of the process, which the root bunfig lists as a preload. The webhook tests
// and the CLI relay test call test servers on ephemeral loopback ports, which the network lets
// through.
export const githubNetwork = createTestNetwork({ handlers: github.handlers });
afterEach(github.reset);
