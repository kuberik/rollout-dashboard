import { afterEach } from 'vitest';

/**
 * A worker talks to the main vitest process over an RPC whose replies arrive as
 * macrotasks, and an unanswered call times out after 60s ("Timeout calling
 * onTaskUpdate"). Tests that are synchronous end to end only ever await
 * microtasks, so a file of many heavy sync tests (app-truth.r3: ~7 tests, 10-16s
 * each, 90s on a CI runner) never lets those replies be read, and the worker
 * throws after every test has passed. Give the event loop one turn between tests.
 */
afterEach(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
