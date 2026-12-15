import mysql from 'mysql2/promise';

export const createDbPool = (dbConfig, { useMigrateCredentials = false } = {}) => {
  const user = useMigrateCredentials ? dbConfig.migrateUser : dbConfig.user;
  const password = useMigrateCredentials
    ? dbConfig.migratePassword
    : dbConfig.password;

  const isLoopback = dbConfig.host === '127.0.0.1' || dbConfig.host === 'localhost';

  return mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port,
    database: dbConfig.database,
    user,
    password,
    charset: 'utf8mb4',
    timezone: 'Z',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    decimalNumbers: true,
    multipleStatements: false,
    ...(isLoopback ? { allowPublicKeyRetrieval: true } : {}),
  });
};

export const withTransaction = async (pool, work) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // Preserve original error when rollback also fails.
    }
    throw error;
  } finally {
    connection.release();
  }
};
