/** Refuses to run destructive test setup against anything except a database whose name ends in "_test". */
export function assertTestDatabase(url: string) {
  const name = (() => { try { return new URL(url).pathname.replace(/^\//, ""); } catch { return ""; } })();
  if (!name.endsWith("_test")) {
    throw new Error(`Refusing to run tests: TEST_DATABASE_URL must point at a database whose name ends with "_test" (got "${name || "nothing"}").`);
  }
}
