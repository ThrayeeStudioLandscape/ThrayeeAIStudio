import mysql from "mysql2/promise";
import process from "node:process";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required.");
}

const pool = mysql.createPool(databaseUrl);

export default pool;