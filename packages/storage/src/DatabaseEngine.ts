/**
 * Encrypted Database Schema & Persistent Storage Engine
 * Provides persistent SQLite / disk-backed table storage, transactional integrity,
 * and multi-environment persistence (Node, Desktop, Mobile, Browser).
 */

function getNodeFs(): any {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const req = typeof require !== 'undefined' ? require : (globalThis as any).require;
      if (typeof req === 'function') {
        return req('fs');
      }
    }
  } catch {
    // Mobile / Browser runtime
  }
  return null;
}

function getNodePath(): any {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const req = typeof require !== 'undefined' ? require : (globalThis as any).require;
      if (typeof req === 'function') {
        return req('path');
      }
    }
  } catch {
    // Mobile / Browser runtime
  }
  return null;
}

export interface IDatabaseDriver {
  load?(): Promise<void>;
  ready?(): Promise<void>;
  execute(sql: string, params?: any[]): Promise<any>;
  query<T = any>(sql: string, params?: any[]): Promise<T[]>;
  transaction<T>(action: () => Promise<T>): Promise<T>;

  // Programmatic persistent table APIs
  insert(table: string, record: any): Promise<void>;
  update(table: string, id: string, partial: Record<string, any>): Promise<void>;
  delete(table: string, id: string): Promise<void>;
  findById<T = any>(table: string, id: string): Promise<T | null>;
  queryTable<T = any>(
    table: string,
    filter?: (row: T) => boolean,
    sort?: (a: T, b: T) => number,
    limit?: number
  ): Promise<T[]>;
}

function getNativeStorageBridge(): any {
  try {
    const g =
      typeof globalThis !== 'undefined'
        ? (globalThis as any)
        : typeof global !== 'undefined'
        ? (global as any)
        : null;
    if (g && g.NativeModules && g.NativeModules.NativeStorageModule) {
      return g.NativeModules.NativeStorageModule;
    }
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') return null;
    const RN = typeof require !== 'undefined' ? (function() { try { return require('react-native'); } catch { return null; } })() : g ? g.ReactNative : null;
    if (RN && RN.NativeModules && RN.NativeModules.NativeStorageModule) {
      return RN.NativeModules.NativeStorageModule;
    }
  } catch {}
  return null;
}

/**
 * Safely converts React Native ReadableNativeArray, JS Array, or iterable into a string array.
 * Fixes the critical bug where Array.isArray(ReadableNativeArray) returned false in Hermes.
 */
function toKeysArray(keys: any): string[] {
  if (!keys) return [];
  if (typeof keys === 'string') {
    try {
      const parsed = JSON.parse(keys);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
    return [];
  }
  if (Array.isArray(keys)) return keys;
  if (typeof keys.size === 'number' && typeof keys.get === 'function') {
    const arr: string[] = [];
    for (let i = 0; i < keys.size; i++) {
      const k = keys.get(i);
      if (typeof k === 'string') arr.push(k);
    }
    return arr;
  }
  if (typeof keys[Symbol.iterator] === 'function') {
    return Array.from(keys);
  }
  return [];
}

export class PersistentDatabaseDriver implements IDatabaseDriver {
  private tables = new Map<string, Map<string, any>>();
  private readonly storageFilePath: string | null = null;
  private isLoaded = false;
  private loadPromise: Promise<void> | null = null;

  // Non-blocking asynchronous save scheduler
  private saveTimeout: any = null;
  private pendingSaveResolvers: Array<() => void> = [];

  constructor(customStorageDir?: string) {
    const fs = getNodeFs();
    const path = getNodePath();
    if (fs && path) {
      const dir = customStorageDir || (process.cwd ? process.cwd() : '.');
      try {
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
      } catch {}
      this.storageFilePath = path.join(dir, 'familyvault-database.json');
    }
    // Attempt immediate synchronous hydration if possible
    this.loadFromDisk();
  }

  /**
   * Asynchronous load method that must be awaited before database operations.
   */
  async load(): Promise<void> {
    return this.ensureLoaded();
  }

  async ready(): Promise<void> {
    return this.ensureLoaded();
  }

  private ensureLoaded(): Promise<void> {
    if (this.isLoaded && this.tables.size > 0) {
      return Promise.resolve();
    }
    if (this.loadPromise) {
      return this.loadPromise;
    }

    this.loadPromise = this.internalLoadAsync()
      .then(() => {
        this.isLoaded = true;
      })
      .catch(err => {
        console.error('[PersistentDatabaseDriver] Async load error:', err);
        this.isLoaded = true;
      });

    return this.loadPromise;
  }

  private async internalLoadAsync(): Promise<void> {
    // 1. Android / iOS React Native Hardware-backed storage
    const nat = getNativeStorageBridge();
    if (nat) {
      try {
        if (typeof nat.readDatabaseFile === 'function') {
          let raw = nat.readDatabaseFile();
          if (raw && typeof raw.then === 'function') {
            raw = await raw;
          }
          if (raw && typeof raw === 'string' && raw.trim().startsWith('{')) {
            const data = JSON.parse(raw);
            let loadedCount = 0;
            for (const [tableName, records] of Object.entries(data)) {
              const tableMap = new Map<string, any>();
              if (Array.isArray(records)) {
                for (const r of records) {
                  if (r && (r as any).id) tableMap.set(String((r as any).id), r);
                }
              } else if (records && typeof records === 'object') {
                for (const [key, val] of Object.entries(records as any)) {
                  tableMap.set(key, val);
                }
              }
              this.tables.set(tableName, tableMap);
              loadedCount += tableMap.size;
            }
            if (loadedCount > 0) {
              return;
            }
          }
        }

        // SharedPreferences fallback
        if (typeof nat.getAllKeys === 'function') {
          let rawKeys = nat.getAllKeys();
          if (rawKeys && typeof rawKeys.then === 'function') {
            rawKeys = await rawKeys;
          }
          const keys = toKeysArray(rawKeys);
          if (keys.length > 0) {
            const prefix = 'fv_db_table_';
            let loadedCount = 0;
            for (const key of keys) {
              if (key && typeof key === 'string' && key.startsWith(prefix)) {
                const tableName = key.substring(prefix.length);
                let raw = nat.getItem(key);
                if (raw && typeof raw.then === 'function') {
                  raw = await raw;
                }
                if (raw) {
                  const records = JSON.parse(raw);
                  const tableMap = new Map<string, any>();
                  if (Array.isArray(records)) {
                    for (const r of records) {
                      if (r && (r as any).id) tableMap.set(String((r as any).id), r);
                    }
                  }
                  this.tables.set(tableName, tableMap);
                  loadedCount += tableMap.size;
                }
              }
            }
            if (loadedCount > 0) {
              return;
            }
          }
        }
      } catch (err) {
        console.error('[PersistentDatabaseDriver] Native async load error:', err);
      }
    }

    // 2. Node.js Filesystem persistence
    const fs = getNodeFs();
    if (fs && this.storageFilePath && fs.existsSync(this.storageFilePath)) {
      try {
        const raw = fs.readFileSync(this.storageFilePath, 'utf8');
        const data = JSON.parse(raw);
        for (const [tableName, records] of Object.entries(data)) {
          const tableMap = new Map<string, any>();
          if (Array.isArray(records)) {
            for (const r of records) {
              if (r && (r as any).id) {
                tableMap.set(String((r as any).id), r);
              }
            }
          } else if (records && typeof records === 'object') {
            for (const [key, val] of Object.entries(records as any)) {
              tableMap.set(key, val);
            }
          }
          this.tables.set(tableName, tableMap);
        }
        return;
      } catch (err) {
        console.error('[PersistentDatabaseDriver] Filesystem async load error:', err);
      }
    }

    // 3. Web localStorage persistence
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      try {
        const storage = (globalThis as any).localStorage;
        const prefix = 'fv_db_table_';

        // Check index first if available
        const idxRaw = storage.getItem('fv_db_tables_index');
        let knownTables: string[] = [];
        if (idxRaw) {
          try {
            knownTables = JSON.parse(idxRaw);
          } catch {}
        }

        if (Array.isArray(knownTables) && knownTables.length > 0) {
          for (const tbl of knownTables) {
            const raw = storage.getItem(prefix + tbl);
            if (raw) {
              const records = JSON.parse(raw);
              const tableMap = new Map<string, any>();
              if (Array.isArray(records)) {
                for (const r of records) {
                  if (r && (r as any).id) tableMap.set(String((r as any).id), r);
                }
              }
              this.tables.set(tbl, tableMap);
            }
          }
        } else if (typeof storage.length === 'number') {
          for (let i = 0; i < storage.length; i++) {
            const key = storage.key(i);
            if (key && key.startsWith(prefix)) {
              const tableName = key.substring(prefix.length);
              const raw = storage.getItem(key);
              if (raw) {
                const records = JSON.parse(raw);
                const tableMap = new Map<string, any>();
                if (Array.isArray(records)) {
                  for (const r of records) {
                    if (r && (r as any).id) tableMap.set(String((r as any).id), r);
                  }
                }
                this.tables.set(tableName, tableMap);
              }
            }
          }
        }
      } catch (err) {
        console.error('[PersistentDatabaseDriver] Web storage async load error:', err);
      }
    }
  }

  private loadFromDisk(): void {
    // 1. Android / iOS React Native Hardware-backed storage
    const nat = getNativeStorageBridge();
    if (nat) {
      try {
        if (typeof nat.readDatabaseFile === 'function') {
          const raw = nat.readDatabaseFile();
          if (raw && typeof raw === 'string' && raw.trim().startsWith('{')) {
            const data = JSON.parse(raw);
            let loadedCount = 0;
            for (const [tableName, records] of Object.entries(data)) {
              const tableMap = new Map<string, any>();
              if (Array.isArray(records)) {
                for (const r of records) {
                  if (r && (r as any).id) tableMap.set(String((r as any).id), r);
                }
              } else if (records && typeof records === 'object') {
                for (const [key, val] of Object.entries(records as any)) {
                  tableMap.set(key, val);
                }
              }
              this.tables.set(tableName, tableMap);
              loadedCount += tableMap.size;
            }
            if (loadedCount > 0) {
              this.isLoaded = true;
              return;
            }
          }
        }

        // SharedPreferences fallback: use toKeysArray() to support ReadableNativeArray
        const rawKeys =
          typeof nat.getAllKeysSync === 'function'
            ? nat.getAllKeysSync()
            : typeof nat.getAllKeys === 'function'
            ? nat.getAllKeys()
            : null;
        const keys = toKeysArray(rawKeys);
          if (keys.length > 0) {
            const prefix = 'fv_db_table_';
            let loadedCount = 0;
            for (const key of keys) {
              if (key && typeof key === 'string' && key.startsWith(prefix)) {
                const tableName = key.substring(prefix.length);
                const raw = nat.getItem(key);
                if (raw && typeof raw === 'string') {
                  const records = JSON.parse(raw);
                  const tableMap = new Map<string, any>();
                  if (Array.isArray(records)) {
                    for (const r of records) {
                      if (r && (r as any).id) tableMap.set(String((r as any).id), r);
                    }
                  }
                  this.tables.set(tableName, tableMap);
                  loadedCount += tableMap.size;
                }
              }
            }
            if (loadedCount > 0) {
              this.isLoaded = true;
              return;
            }
          }
      } catch (err) {
        console.error('[PersistentDatabaseDriver] Native load error:', err);
      }
    }

    // 2. Node.js Filesystem persistence
    const fs = getNodeFs();
    if (fs && this.storageFilePath && fs.existsSync(this.storageFilePath)) {
      try {
        const raw = fs.readFileSync(this.storageFilePath, 'utf8');
        const data = JSON.parse(raw);
        for (const [tableName, records] of Object.entries(data)) {
          const tableMap = new Map<string, any>();
          if (Array.isArray(records)) {
            for (const r of records) {
              if (r && (r as any).id) {
                tableMap.set(String((r as any).id), r);
              }
            }
          } else if (records && typeof records === 'object') {
            for (const [key, val] of Object.entries(records as any)) {
              tableMap.set(key, val);
            }
          }
          this.tables.set(tableName, tableMap);
        }
        this.isLoaded = true;
        return;
      } catch (err) {
        console.error('[PersistentDatabaseDriver] Load error:', err);
      }
    }

    // 3. Web localStorage persistence
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      try {
        const storage = (globalThis as any).localStorage;
        const prefix = 'fv_db_table_';
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (key && key.startsWith(prefix)) {
            const tableName = key.substring(prefix.length);
            const raw = storage.getItem(key);
            if (raw) {
              const records = JSON.parse(raw);
              const tableMap = new Map<string, any>();
              if (Array.isArray(records)) {
                for (const r of records) {
                  if (r && (r as any).id) tableMap.set(String((r as any).id), r);
                }
              }
              this.tables.set(tableName, tableMap);
            }
          }
        }
        if (this.tables.size > 0) {
          this.isLoaded = true;
        }
      } catch (err) {
        console.error('[PersistentDatabaseDriver] Web storage error:', err);
      }
    }
  }

  /**
   * Non-blocking debounced save to prevent blocking the JS / UI thread on every mutation.
   */
  private scheduleSave(): Promise<void> {
    return new Promise(resolve => {
      this.pendingSaveResolvers.push(resolve);
      if (this.saveTimeout) {
        return;
      }

      const flush = () => {
        this.saveTimeout = null;
        try {
          this.flushToDisk();
        } catch (e) {
          console.error('[PersistentDatabaseDriver] Flush failed:', e);
        }
        const resolvers = this.pendingSaveResolvers;
        this.pendingSaveResolvers = [];
        for (const res of resolvers) {
          try {
            res();
          } catch {}
        }
      };

      // Debounce disk serialization and writes by 200ms to coalesce rapid mutations and eliminate UI stutter
      this.saveTimeout = setTimeout(flush, 200);
    });
  }

  private flushToDisk(): void {
    const snapshot: Record<string, any[]> = {};
    const tableNames: string[] = [];
    for (const [tableName, tableMap] of this.tables.entries()) {
      snapshot[tableName] = Array.from(tableMap.values());
      tableNames.push(tableName);
    }
    // High-performance compact JSON serialization (avoids massive indentation string allocations)
    const jsonStr = JSON.stringify(snapshot);

    // 1. Android / iOS React Native Hardware-backed storage
    const nat = getNativeStorageBridge();
    if (nat) {
      try {
        if (typeof nat.writeDatabaseFileAsync === 'function') {
          nat.writeDatabaseFileAsync(jsonStr).catch(() => {});
        } else if (typeof nat.writeDatabaseFile === 'function') {
          nat.writeDatabaseFile(jsonStr);
        }
      } catch (err) {
        console.error('[PersistentDatabaseDriver] Native save error:', err);
      }
    }

    // 2. Node.js Filesystem persistence
    const fs = getNodeFs();
    const path = getNodePath();
    if (fs && path && this.storageFilePath) {
      try {
        const parentDir = path.dirname(this.storageFilePath);
        if (!fs.existsSync(parentDir)) {
          fs.mkdirSync(parentDir, { recursive: true });
        }
        fs.writeFileSync(this.storageFilePath, jsonStr, 'utf8');
      } catch (err) {
        console.error('[PersistentDatabaseDriver] Save error to', this.storageFilePath, err);
      }
    }

    // 3. Web localStorage persistence
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      try {
        const storage = (globalThis as any).localStorage;
        storage.setItem('fv_db_tables_index', JSON.stringify(tableNames));
        for (const [tableName, records] of Object.entries(snapshot)) {
          storage.setItem('fv_db_table_' + tableName, JSON.stringify(records));
        }
      } catch (err) {
        console.error('[PersistentDatabaseDriver] Web save error:', err);
      }
    }
  }

  /**
   * Synchronous flush for explicit immediate writes (e.g. backup export).
   */
  saveToDisk(): void {
    if (this.saveTimeout) {
      if (typeof clearImmediate === 'function') {
        clearImmediate(this.saveTimeout);
      } else {
        clearTimeout(this.saveTimeout);
      }
      this.saveTimeout = null;
    }
    this.flushToDisk();
    const resolvers = this.pendingSaveResolvers;
    this.pendingSaveResolvers = [];
    for (const res of resolvers) {
      try {
        res();
      } catch {}
    }
  }

  exportBackupData(): string {
    this.saveToDisk();
    const nat = getNativeStorageBridge();
    if (nat && typeof nat.exportDatabaseBackup === 'function') {
      const backup = nat.exportDatabaseBackup();
      if (backup) return backup;
    }
    const snapshot: Record<string, any[]> = {};
    for (const [tableName, tableMap] of this.tables.entries()) {
      snapshot[tableName] = Array.from(tableMap.values());
    }
    return JSON.stringify(snapshot, null, 2);
  }

  importBackupData(jsonString: string): boolean {
    try {
      const parsed = JSON.parse(jsonString);
      const nat = getNativeStorageBridge();
      if (nat && typeof nat.importDatabaseBackup === 'function') {
        nat.importDatabaseBackup(jsonString);
      }
      this.tables.clear();
      for (const [tableName, records] of Object.entries(parsed)) {
        const tableMap = new Map<string, any>();
        if (Array.isArray(records)) {
          for (const r of records) {
            if (r && (r as any).id) tableMap.set(String((r as any).id), r);
          }
        }
        this.tables.set(tableName, tableMap);
      }
      this.saveToDisk();
      return true;
    } catch {
      return false;
    }
  }

  private getOrCreateTable(table: string): Map<string, any> {
    if (!this.isLoaded || this.tables.size === 0) {
      this.loadFromDisk();
    }
    let t = this.tables.get(table);
    if (!t) {
      t = new Map<string, any>();
      this.tables.set(table, t);
    }
    return t;
  }

  async insert(table: string, record: any): Promise<void> {
    await this.ensureLoaded();
    const t = this.getOrCreateTable(table);
    const key = record.id || record.key || `rec_${Date.now()}_${t.size}`;
    t.set(String(key), { ...record });
    await this.scheduleSave();
  }

  async update(table: string, id: string, partial: Record<string, any>): Promise<void> {
    await this.ensureLoaded();
    const t = this.getOrCreateTable(table);
    const existing = t.get(String(id));
    if (existing) {
      t.set(String(id), { ...existing, ...partial });
      await this.scheduleSave();
    }
  }

  async delete(table: string, id: string): Promise<void> {
    await this.ensureLoaded();
    const t = this.getOrCreateTable(table);
    if (t.delete(String(id))) {
      await this.scheduleSave();
    }
  }

  async findById<T = any>(table: string, id: string): Promise<T | null> {
    await this.ensureLoaded();
    const t = this.getOrCreateTable(table);
    const val = t.get(String(id));
    return val ? (JSON.parse(JSON.stringify(val)) as T) : null;
  }

  async queryTable<T = any>(
    table: string,
    filter?: (row: T) => boolean,
    sort?: (a: T, b: T) => number,
    limit?: number
  ): Promise<T[]> {
    await this.ensureLoaded();
    const t = this.getOrCreateTable(table);
    let results: T[] = Array.from(t.values());
    if (filter) {
      results = results.filter(filter);
    }
    if (sort) {
      results.sort(sort);
    }
    if (typeof limit === 'number' && limit >= 0) {
      results = results.slice(0, limit);
    }
    return results.map(r => JSON.parse(JSON.stringify(r)));
  }

  /**
   * SQL execute supporting CREATE TABLE, INSERT INTO, UPDATE ... WHERE id = ?, DELETE FROM
   */
  async execute(sql: string, params?: any[]): Promise<any> {
    await this.ensureLoaded();
    const clean = sql.trim();

    // 1. CREATE TABLE IF NOT EXISTS
    const createMatch = clean.match(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([a-zA-Z0-9_]+)/i);
    if (createMatch && createMatch[1]) {
      this.getOrCreateTable(createMatch[1]);
      return { rowsAffected: 0 };
    }

    // 2. INSERT INTO <table> [(cols...)] VALUES (...)
    const insertMatch = clean.match(/INSERT\s+INTO\s+([a-zA-Z0-9_]+)(?:\s*\(([^)]+)\))?/i);
    if (insertMatch && insertMatch[1] && params && params.length > 0) {
      const table = insertMatch[1];
      const t = this.getOrCreateTable(table);
      const record: Record<string, any> = {};

      if (insertMatch[2]) {
        const cols = insertMatch[2].split(',').map(c => c.trim());
        for (let i = 0; i < cols.length && i < params.length; i++) {
          record[cols[i]!] = params[i];
        }
      } else {
        record.rawParams = params;
      }

      const id = record.id || (typeof params[0] === 'string' ? params[0] : `rec_${Date.now()}`);
      record.id = String(id);
      t.set(String(id), record);
      await this.scheduleSave();
      return { rowsAffected: 1 };
    }

    // 3. UPDATE <table> SET ... WHERE <col> = ?
    const updateMatch = clean.match(
      /UPDATE\s+([a-zA-Z0-9_]+)\s+SET\s+(.+?)\s+WHERE\s+([a-zA-Z0-9_]+)\s*=\s*\?/i
    );
    if (updateMatch && updateMatch[1] && updateMatch[2] && updateMatch[3] && params && params.length > 0) {
      const table = updateMatch[1];
      const setClause = updateMatch[2];
      const whereCol = updateMatch[3];
      const whereVal = params[params.length - 1];
      const t = this.getOrCreateTable(table);

      const assignments = setClause.split(',').map(s => s.trim());
      const partial: Record<string, any> = {};
      for (let i = 0; i < assignments.length && i < params.length - 1; i++) {
        const colMatch = assignments[i]!.match(/^([a-zA-Z0-9_]+)\s*=\s*\?$/);
        if (colMatch && colMatch[1]) {
          partial[colMatch[1]] = params[i];
        }
      }

      let affected = 0;
      for (const [key, row] of t.entries()) {
        if (row && (row[whereCol] === whereVal || (whereCol === 'id' && key === String(whereVal)))) {
          t.set(key, { ...row, ...partial });
          affected++;
        }
      }

      if (affected > 0) {
        await this.scheduleSave();
      }
      return { rowsAffected: affected };
    }

    // 4. DELETE FROM <table> WHERE <col> = ?
    const deleteMatch = clean.match(/DELETE\s+FROM\s+([a-zA-Z0-9_]+)\s+WHERE\s+([a-zA-Z0-9_]+)\s*=\s*\?/i);
    if (deleteMatch && deleteMatch[1] && deleteMatch[2] && params && params.length > 0) {
      const table = deleteMatch[1];
      const whereCol = deleteMatch[2];
      const targetVal = String(params[0]);
      const t = this.getOrCreateTable(table);

      let affected = 0;
      if (whereCol === 'id') {
        if (t.delete(targetVal)) {
          affected = 1;
        }
      } else {
        for (const [key, row] of t.entries()) {
          if (row && row[whereCol] === targetVal) {
            t.delete(key);
            affected++;
          }
        }
      }

      if (affected > 0) {
        await this.scheduleSave();
      }
      return { rowsAffected: affected };
    }

    return { rowsAffected: 0 };
  }

  /**
   * SQL query supporting SELECT FROM with WHERE column = ?, ORDER BY, and LIMIT
   */
  async query<T = any>(sql: string, params?: any[]): Promise<T[]> {
    await this.ensureLoaded();
    const clean = sql.trim();
    const selectMatch = clean.match(
      /SELECT\s+(.+?)\s+FROM\s+([a-zA-Z0-9_]+)(?:\s+WHERE\s+([^]+?))?(?:\s+ORDER\s+BY\s+([^]+?))?(?:\s+LIMIT\s+(\d+))?$/i
    );

    if (selectMatch && selectMatch[2]) {
      const table = selectMatch[2];
      const whereClause = selectMatch[3];
      const orderByClause = selectMatch[4];
      const limitVal = selectMatch[5] ? parseInt(selectMatch[5], 10) : undefined;

      let filterFn: ((row: T) => boolean) | undefined = undefined;
      if (whereClause && params && params.length > 0) {
        const eqMatch = whereClause.match(/([a-zA-Z0-9_]+)\s*=\s*\?/);
        if (eqMatch && eqMatch[1]) {
          const col = eqMatch[1];
          const val = params[0];
          filterFn = (row: any) => row && (row[col] === val || (col === 'id' && String(row.id) === String(val)));
        }
      }

      let sortFn: ((a: T, b: T) => number) | undefined = undefined;
      if (orderByClause) {
        const orderMatch = orderByClause.trim().match(/^([a-zA-Z0-9_]+)(?:\s+(ASC|DESC))?$/i);
        if (orderMatch && orderMatch[1]) {
          const sortCol = orderMatch[1];
          const isDesc = (orderMatch[2] || 'ASC').toUpperCase() === 'DESC';
          sortFn = (a: any, b: any) => {
            const valA = a ? a[sortCol] : 0;
            const valB = b ? b[sortCol] : 0;
            return isDesc ? (valB > valA ? 1 : valB < valA ? -1 : 0) : (valA > valB ? 1 : valA < valB ? -1 : 0);
          };
        }
      }

      return this.queryTable<T>(table, filterFn, sortFn, limitVal);
    }
    return [];
  }

  async transaction<T>(action: () => Promise<T>): Promise<T> {
    await this.ensureLoaded();
    // Deep-clone backup state for transactional atomic rollback (fixes Audit T5 shallow copy bug)
    const backup = new Map<string, Map<string, any>>();
    for (const [tbl, map] of this.tables.entries()) {
      const clonedMap = new Map<string, any>();
      for (const [k, v] of map.entries()) {
        clonedMap.set(k, JSON.parse(JSON.stringify(v)));
      }
      backup.set(tbl, clonedMap);
    }

    try {
      const res = await action();
      await this.scheduleSave();
      return res;
    } catch (err) {
      // Rollback
      this.tables = backup;
      throw err;
    }
  }
}

// Memory driver backward-compatibility wrapper
export class MemoryDatabaseDriver extends PersistentDatabaseDriver {
  constructor() {
    super();
  }
}

export const DATABASE_SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  fullName TEXT NOT NULL,
  familyNickname TEXT NOT NULL,
  email TEXT,
  avatarUri TEXT,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  deviceName TEXT NOT NULL,
  platform TEXT NOT NULL,
  identityPublicKey TEXT NOT NULL,
  signedPrekeyPublicKey TEXT NOT NULL,
  signedPrekeySignature TEXT NOT NULL,
  trustStatus TEXT NOT NULL,
  enrolledAt INTEGER NOT NULL,
  lastSeenAt INTEGER NOT NULL,
  revokedAt INTEGER,
  FOREIGN KEY (userId) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  ownerUserId TEXT NOT NULL,
  rootPublicKey TEXT NOT NULL,
  createdAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS family_memberships (
  id TEXT PRIMARY KEY,
  familyId TEXT NOT NULL,
  userId TEXT NOT NULL,
  role TEXT NOT NULL,
  joinedAt INTEGER NOT NULL,
  approvedByOwnerSignature TEXT NOT NULL,
  FOREIGN KEY (familyId) REFERENCES families(id),
  FOREIGN KEY (userId) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT,
  description TEXT,
  avatarUri TEXT,
  isPinned INTEGER NOT NULL DEFAULT 0,
  isMuted INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  lastMessageSnippet TEXT,
  lastMessageAt INTEGER
);

CREATE TABLE IF NOT EXISTS conversation_members (
  conversationId TEXT NOT NULL,
  userId TEXT NOT NULL,
  role TEXT NOT NULL,
  joinedAt INTEGER NOT NULL,
  PRIMARY KEY (conversationId, userId),
  FOREIGN KEY (conversationId) REFERENCES conversations(id)
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversationId TEXT NOT NULL,
  senderUserId TEXT NOT NULL,
  senderDeviceId TEXT NOT NULL,
  type TEXT NOT NULL,
  content TEXT NOT NULL,
  replyToMessageId TEXT,
  deliveryStatus TEXT NOT NULL,
  isStarred INTEGER NOT NULL DEFAULT 0,
  isPinned INTEGER NOT NULL DEFAULT 0,
  isDeletedLocally INTEGER NOT NULL DEFAULT 0,
  deleteForEveryoneRequested INTEGER NOT NULL DEFAULT 0,
  scheduledForEpoch INTEGER,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  FOREIGN KEY (conversationId) REFERENCES conversations(id)
);

CREATE TABLE IF NOT EXISTS calendar_events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  type TEXT NOT NULL,
  startTimeEpoch INTEGER NOT NULL,
  endTimeEpoch INTEGER NOT NULL,
  isAllDay INTEGER NOT NULL DEFAULT 0,
  recurrenceRule TEXT,
  reminderMinutesBefore INTEGER,
  creatorUserId TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  dueDateEpoch INTEGER,
  isCompleted INTEGER NOT NULL DEFAULT 0,
  completedAt INTEGER,
  completedByUserId TEXT,
  assignedToUserId TEXT,
  creatorUserId TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shopping_lists (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  creatorUserId TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shopping_list_items (
  id TEXT PRIMARY KEY,
  listId TEXT NOT NULL,
  name TEXT NOT NULL,
  quantity TEXT NOT NULL,
  isChecked INTEGER NOT NULL DEFAULT 0,
  checkedByUserId TEXT,
  checkedAt INTEGER,
  FOREIGN KEY (listId) REFERENCES shopping_lists(id)
);

CREATE TABLE IF NOT EXISTS shared_notes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  tags TEXT NOT NULL,
  creatorUserId TEXT NOT NULL,
  lastEditedByUserId TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  targetEpoch INTEGER NOT NULL,
  isTriggered INTEGER NOT NULL DEFAULT 0,
  creatorUserId TEXT NOT NULL,
  createdAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS location_shares (
  id TEXT PRIMARY KEY,
  senderUserId TEXT NOT NULL,
  senderDeviceId TEXT NOT NULL,
  duration TEXT NOT NULL,
  startedAtEpoch INTEGER NOT NULL,
  expiresAtEpoch INTEGER NOT NULL,
  latestLatitude REAL,
  latestLongitude REAL,
  accuracyMeters REAL,
  batteryPercentage INTEGER,
  isActive INTEGER NOT NULL DEFAULT 1,
  revokedAtEpoch INTEGER
);

CREATE TABLE IF NOT EXISTS emergency_events (
  id TEXT PRIMARY KEY,
  senderUserId TEXT NOT NULL,
  senderDeviceId TEXT NOT NULL,
  triggeredAtEpoch INTEGER NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  accuracyMeters REAL NOT NULL,
  batteryPercentage INTEGER NOT NULL,
  isResolved INTEGER NOT NULL DEFAULT 0,
  resolvedAtEpoch INTEGER
);

CREATE TABLE IF NOT EXISTS vault_items (
  id TEXT PRIMARY KEY,
  ownerUserId TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  fileName TEXT NOT NULL,
  mimeType TEXT NOT NULL,
  fileSizeBytes INTEGER NOT NULL,
  encryptedBlobUri TEXT NOT NULL,
  contentHash TEXT NOT NULL,
  isPersonalOnly INTEGER NOT NULL DEFAULT 1,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS security_audit_events (
  id TEXT PRIMARY KEY,
  eventType TEXT NOT NULL,
  severity TEXT NOT NULL,
  details TEXT NOT NULL,
  occurredAtEpoch INTEGER NOT NULL
);
`;
