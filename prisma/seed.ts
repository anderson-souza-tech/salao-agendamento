import { createDb } from '../src/db';

// Salão fictício, só para desenvolvimento.
const url = process.env.DATABASE_URL ?? '';
if (!/@(127\.0\.0\.1|localhost):/.test(url)) throw new Error('O seed só roda em banco local');
const db = createDb(url);

const catalog = [
  { name: 'Cabelo', services: [['Corte', 45, 8000], ['Escova', 60, 7000], ['Coloração', 120, 22000]] },
  { name: 'Unhas', services: [['Manicure', 45, 4000], ['Pedicure', 45, 4500]] },
] as const;
const staff = [
  { name: 'Ana (exemplo)', services: ['Corte', 'Escova', 'Coloração'] },
  { name: 'Bia (exemplo)', services: ['Corte', 'Escova'] },
  { name: 'Caio (exemplo)', services: ['Manicure', 'Pedicure'] },
];

async function main() {
  if (await db.service.count()) return console.log('Banco já tem dados; nada a fazer.');
  for (const [position, category] of catalog.entries()) {
    await db.category.create({
      data: {
        name: category.name,
        position,
        services: {
          create: category.services.map(([name, durationMin, priceCents]) => ({
            name,
            durationMin,
            priceCents,
            description: `${name} (serviço de exemplo)`,
          })),
        },
      },
    });
  }
  const services = await db.service.findMany();
  for (const person of staff) {
    await db.professional.create({
      data: {
        name: person.name,
        services: {
          create: services.filter((s) => person.services.includes(s.name)).map((s) => ({ serviceId: s.id })),
        },
        // Terça a sábado, 9h às 12h e 13h às 18h.
        shifts: {
          create: [2, 3, 4, 5, 6].flatMap((weekday) => [
            { weekday, startMin: 540, endMin: 720 },
            { weekday, startMin: 780, endMin: 1080 },
          ]),
        },
      },
    });
  }
  console.log('Salão de exemplo criado.');
}

await main().finally(() => db.$disconnect());
