import { DatabaseSync } from 'node:sqlite';

/** Cloudflare D1, faked with Node's own SQLite in memory, so the tests run the real SQL. */
export class FakeD1 {
  db = new DatabaseSync(':memory:');
  prepare(sql: string) {
    const db = this.db;
    const statement = (values: unknown[]) => ({
      bind: (...more: unknown[]) => statement([...values, ...more]),
      first: async <T>() => ((db.prepare(sql).get(...(values as never[])) as T | undefined) ?? null),
      run: async () => db.prepare(sql).run(...(values as never[])),
    });
    return statement([]);
  }
  async batch(statements: { run: () => Promise<unknown> }[]) {
    const out = [];
    for (const s of statements) out.push(await s.run());
    return out;
  }
}
