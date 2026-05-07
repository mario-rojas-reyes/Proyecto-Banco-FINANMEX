import mysql from 'mysql2/promise';

export const pool = mysql.createPool({
  host: 'finanmex.c380uogwsmz0.us-east-2.rds.amazonaws.com',
  user: 'admin',
  password: 'finanmex123456789',
  database: 'finanmex',
});
