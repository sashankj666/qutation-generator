const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config();

const { initializeDatabase } = require('./schema');

const dbClient = String(
  process.env.DB_CLIENT || (process.env.COLAB_RELEASE_TAG ? 'sqlite' : 'mysql')
).trim().toLowerCase();

function isReadQuery(sql) {
  const normalized = String(sql || '').trim().toUpperCase();
  return normalized.startsWith('SELECT') || normalized.startsWith('PRAGMA') || normalized.startsWith('WITH');
}

function createSqliteQueryRunner(db) {
  return async function query(sql, params = []) {
    if (isReadQuery(sql)) {
      const rows = await db.all(sql, params);
      return [rows];
    }

    const result = await db.run(sql, params);
    return [
      {
        insertId: result.lastID || 0,
        affectedRows: result.changes || 0
      }
    ];
  };
}

function createSqliteConnection(db) {
  const query = createSqliteQueryRunner(db);

  return {
    query,
    async beginTransaction() {
      await db.exec('BEGIN TRANSACTION');
    },
    async commit() {
      await db.exec('COMMIT');
    },
    async rollback() {
      await db.exec('ROLLBACK');
    },
    release() {}
  };
}

function createSqlitePool() {
  const sqliteDbPromise = (async () => {
    const { open } = require('sqlite');
    const sqlite3 = require('sqlite3');

    const dbFilePath = path.resolve(
      process.env.SQLITE_PATH || path.join(__dirname, '..', 'data', 'autoparts.sqlite')
    );

    fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });

    const db = await open({
      filename: dbFilePath,
      driver: sqlite3.Database
    });

    await db.exec('PRAGMA foreign_keys = ON');
    return db;
  })();

  return {
    async query(sql, params = []) {
      const db = await sqliteDbPromise;
      return createSqliteQueryRunner(db)(sql, params);
    },
    async getConnection() {
      const db = await sqliteDbPromise;
      return createSqliteConnection(db);
    }
  };
}

const pool =
  dbClient === 'sqlite'
    ? createSqlitePool()
    : mysql.createPool({
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        port: Number(process.env.DB_PORT || 3306),
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
      });

async function testConnection() {
  const connection = await pool.getConnection();

  try {
    if (dbClient === 'sqlite') {
      await connection.query('SELECT 1 AS ok');
    } else {
      await connection.ping();
    }
  } finally {
    connection.release();
  }
}

async function initDatabase() {
  await initializeDatabase(pool, dbClient);
}

module.exports = {
  dbClient,
  initDatabase,
  pool,
  testConnection
};
