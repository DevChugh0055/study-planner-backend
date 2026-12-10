const mysql = require('mysql2/promise');

const config = {
  host: process.env.DB_HOST,
  port: process.env.DB_PORT || 4000,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'test',
  ssl: {
    minVersion: 'TLSv1.2',
    rejectUnauthorized: true,
  },
  dateStrings: true,
  decimalNumbers: true,
  allowPublicKeyRetrieval: true
};

module.exports = { config, pool: mysql.createPool(config) };