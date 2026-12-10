const fs = require('fs');
const path = require('path');
const mysql = require('mysql2');

// Hardcode the credentials to guarantee it works
const conn = mysql.createConnection({
  socketPath: '/tmp/mysql.sock', // <--- THIS is the magic fix
  port: 3306,
  user: 'root',
  password: '9995',
  database: 'study_planner',
  multipleStatements: true,
  allowPublicKeyRetrieval: true
});

conn.connect((err) => {
  if (err) {
    console.error('FAILED TO CONNECT:', err.code, err.message);
    return;
  }
  
  console.log('Connected to MySQL!');
  
  try {
    const schemaPath = path.join(__dirname, '..', 'schema.sql');
    const schema = fs.readFileSync(schemaPath, 'utf8');
    
    console.log('Executing schema.sql...');
    
    conn.query(schema, (err, results) => {
      if (err) {
        console.error('FAILED TO RUN SCHEMA:', err.message);
      } else {
        console.log('Database is ready.');
      }
      
      conn.end();
    });
  } catch (fsErr) {
    console.error('FAILED TO READ schema.sql:', fsErr.message);
    conn.end();
  }
});