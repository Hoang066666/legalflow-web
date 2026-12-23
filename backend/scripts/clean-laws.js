#!/usr/bin/env node
require('dotenv').config();
const { pool } = require('../src/db');
const { cleanStoredLaws } = require('../src/schema');

async function main() {
  const updated = await cleanStoredLaws();
  console.log(`Cleaned stored laws: ${updated} row(s) updated.`);
}

main()
  .catch((error) => {
    console.error('Failed to clean stored laws:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => {});
  });
