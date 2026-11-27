export function up(pgm) {
  pgm.sql(`
    INSERT INTO workshops (name, description, starts_at, price_cents)
    VALUES
      (
        'Cerâmica à mão',
        'Modele uma peça de argila e aprenda técnicas básicas de acabamento.',
        '2026-12-12 10:00:00-03:00',
        7900
      ),
      (
        'Introdução à aquarela',
        'Experimente misturas de cores, lavados e pinceladas.',
        '2026-12-15 19:00:00-03:00',
        4990
      ),
      (
        'Encadernação artesanal',
        'Monte um caderno com costura manual e capa personalizada.',
        '2026-12-19 14:00:00-03:00',
        6500
      );
  `);
}

export function down(pgm) {
  pgm.sql(`
    DELETE FROM workshops
    WHERE (name, starts_at) IN (
      ('Cerâmica à mão', TIMESTAMPTZ '2026-12-12 10:00:00-03:00'),
      ('Introdução à aquarela', TIMESTAMPTZ '2026-12-15 19:00:00-03:00'),
      ('Encadernação artesanal', TIMESTAMPTZ '2026-12-19 14:00:00-03:00')
    );
  `);
}