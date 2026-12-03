#!/usr/bin/env node
/**
 * Este arquivo não grava. A restauração é tools/import-database.mjs.
 * Não há chave, não há fallback para a chave anon e o processo termina com erro.
 */
console.error("tools/sync-database-from-backup.mjs não grava dados.");
console.error("Use: node tools/import-database.mjs");
console.error("Para gravar: node tools/import-database.mjs --apply");
process.exit(1);
