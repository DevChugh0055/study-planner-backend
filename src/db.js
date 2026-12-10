const mysql = require('mysql2/promise');

const config = {
  socketPath: '/tmp/mysql.sock', // Make sure this is here
  user: 'root',
  password: '9995',
  database: 'study_planner',
  dateStrings: true,
  decimalNumbers: true,
  allowPublicKeyRetrieval: true
};

// Keep this line exactly as it was originally
module.exports = { config, pool: mysql.createPool(config) };