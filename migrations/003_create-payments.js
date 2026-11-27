export function up(pgm) {
  pgm.sql(`
    CREATE TABLE payments (
      id uuid PRIMARY KEY,
      workshop_id integer NOT NULL REFERENCES workshops (id),
      amount_cents integer NOT NULL CHECK (amount_cents > 0),
      gateway_payment_id text NOT NULL UNIQUE,
      pix_code text NOT NULL,
      status text NOT NULL CHECK (status IN ('pending', 'approved', 'declined')),
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}

export function down(pgm) {
  pgm.dropTable('payments');
}