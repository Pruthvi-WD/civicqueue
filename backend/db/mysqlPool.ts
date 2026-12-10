import mysql from 'mysql2/promise';

let mysqlPool: mysql.Pool | null = null;

/**
 * Production MySQL connection pool factory.
 * Active when DB_CLIENT=mysql and MYSQL_* variables are configured in .env.
 */
export function getMysqlPool(): mysql.Pool {
  if (!mysqlPool) {
    mysqlPool = mysql.createPool({
      host: process.env.MYSQL_HOST || '127.0.0.1',
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER || 'civicqueue_app',
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE || 'civicqueue_davangere',
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      charset: 'utf8mb4',
    });
  }
  return mysqlPool;
}
