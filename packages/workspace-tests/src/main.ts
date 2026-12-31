// `npm test` at the repo root: every workspace's test suite at the same time.
import { runInterruptible } from './run.ts';
import { main, queryWorkspaces } from './workspaces.ts';

const write = (text: string) => process.stdout.write(text);

process.exitCode = await main({
  query: queryWorkspaces,
  run: (suites) => runInterruptible(suites, write),
  write,
});
