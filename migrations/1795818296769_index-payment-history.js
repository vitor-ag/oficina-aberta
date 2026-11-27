export function up(pgm) {
  pgm.sql('CREATE INDEX payments_user_history_idx ON payments (user_id, created_at DESC, id DESC);');
}

export function down(pgm) {
  pgm.sql('DROP INDEX payments_user_history_idx;');
}
