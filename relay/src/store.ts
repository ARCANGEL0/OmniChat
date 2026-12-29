import { Database } from 'bun:sqlite';

const DAY = 24 * 3600 * 1000;

export interface StoredRoom {
  authHash: string;
  lastSeen: number;
}

/**
 * What the relay keeps on disk: per room, a hash of its id, a hash of its token and when it was
 * last used. Nothing about the people using it, and nothing of what passes through.
 */
export class RoomStore {
  private db: Database;

  constructor(file: string, private readonly now: () => number = Date.now) {
    this.db = new Database(file, { create: true });
    this.db.run('PRAGMA journal_mode = WAL');
    this.db.run('CREATE TABLE IF NOT EXISTS rooms (room TEXT PRIMARY KEY, auth_hash TEXT NOT NULL, last_seen INTEGER NOT NULL)');
    this.db.run('CREATE TABLE IF NOT EXISTS traffic (day TEXT PRIMARY KEY, bytes INTEGER NOT NULL)');
  }

  find(room: string): StoredRoom | undefined {
    const row = this.db.query<{ auth_hash: string; last_seen: number }, [string]>('SELECT auth_hash, last_seen FROM rooms WHERE room = ?').get(room);
    return row ? { authHash: row.auth_hash, lastSeen: row.last_seen } : undefined;
  }

  create(room: string, authHash: string): void {
    this.db.query('INSERT INTO rooms (room, auth_hash, last_seen) VALUES (?, ?, ?)').run(room, authHash, this.now());
  }

  /** Writes at most once a day per room; that's all the 90-day cleanup needs. */
  touch(room: string, lastSeen: number): void {
    if (this.now() - lastSeen > DAY) this.db.query('UPDATE rooms SET last_seen = ? WHERE room = ?').run(this.now(), room);
  }

  removeIdle(maxAgeMs: number): number {
    return this.db.query('DELETE FROM rooms WHERE last_seen < ?').run(this.now() - maxAgeMs).changes;
  }

  count(): number {
    return this.db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM rooms').get()!.n;
  }

  addTraffic(day: string, bytes: number): void {
    if (bytes > 0) this.db.query('INSERT INTO traffic (day, bytes) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET bytes = bytes + excluded.bytes').run(day, bytes);
  }

  /** Bytes sent from `firstDay` (YYYY-MM-DD) on. */
  trafficSince(firstDay: string): number {
    return this.db.query<{ total: number | null }, [string]>('SELECT SUM(bytes) AS total FROM traffic WHERE day >= ?').get(firstDay)!.total ?? 0;
  }

  close(): void {
    this.db.close();
  }
}
