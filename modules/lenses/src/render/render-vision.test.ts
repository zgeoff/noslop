import { expect, test } from 'bun:test';
import { renderVision } from './render-vision';

test('it fences the vision past its own longest backtick run', () => {
  expect(renderVision('```sh\nrun\n```')).toEndWith('\n\n````markdown\n```sh\nrun\n```\n````');
});
