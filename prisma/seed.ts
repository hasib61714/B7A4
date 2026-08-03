/**
 * Seeds a realistic, demo-ready dataset:
 *   - one admin (credentials come from .env)
 *   - customers, technicians with profiles, services and weekly availability
 *   - bookings across every lifecycle status, with settled payments and reviews
 *
 * Safe to re-run: it truncates the domain tables first (never in production).
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import type { WeekDay } from '../src/generated/prisma/enums';
import { config } from '../src/config';
import { hashPassword } from '../src/shared/password';

const adapter = new PrismaPg({ connectionString: config.databaseUrl });
const prisma = new PrismaClient({ adapter });

const WORKING_DAYS: WeekDay[] = [
  'SATURDAY',
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
];

const daysFromNow = (days: number, hour = 10): Date => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date;
};

const bookingCode = (index: number): string =>
  `FIN-SEED-${String(index).padStart(4, '0')}`;

const transactionId = (index: number): string => `FINSEED${String(index).padStart(6, '0')}`;

const categories = [
  { name: 'Plumbing', icon: 'wrench', description: 'Leak repair, pipe fitting, sanitary installation' },
  { name: 'Electrical', icon: 'bolt', description: 'Wiring, switchboards, fan and light installation' },
  { name: 'Cleaning', icon: 'sparkles', description: 'Deep cleaning for homes and offices' },
  { name: 'Painting', icon: 'brush', description: 'Interior and exterior painting' },
  { name: 'Air Conditioning', icon: 'snowflake', description: 'AC servicing, gas refill and repair' },
  { name: 'Appliance Repair', icon: 'settings', description: 'Fridge, washing machine and oven repair' },
  { name: 'Carpentry', icon: 'hammer', description: 'Furniture repair, door and cabinet work' },
  { name: 'Pest Control', icon: 'bug', description: 'Termite, cockroach and rodent treatment' },
];

const technicians = [
  {
    name: 'Karim Mia',
    email: 'karim.plumber@fixitnow.com',
    phone: '+8801711000010',
    city: 'Dhaka',
    area: 'Dhanmondi',
    bio: 'Certified plumber with 12 years of residential and commercial experience.',
    experienceYears: 12,
    hourlyRate: 850,
    skills: ['Pipe fitting', 'Leak repair', 'Sanitary installation'],
    isVerified: true,
    services: [
      { category: 'Plumbing', title: 'Emergency pipe leak repair', price: 1200, durationMinutes: 90 },
      { category: 'Plumbing', title: 'Bathroom fitting installation', price: 2500, durationMinutes: 180 },
    ],
  },
  {
    name: 'Sabbir Hossain',
    email: 'sabbir.electric@fixitnow.com',
    phone: '+8801711000011',
    city: 'Dhaka',
    area: 'Mirpur',
    bio: 'Licensed electrician specialising in home wiring and safety inspections.',
    experienceYears: 8,
    hourlyRate: 900,
    skills: ['House wiring', 'Circuit breaker', 'Fan installation'],
    isVerified: true,
    services: [
      { category: 'Electrical', title: 'Full house wiring inspection', price: 1800, durationMinutes: 120 },
      { category: 'Electrical', title: 'Ceiling fan installation', price: 700, durationMinutes: 60 },
    ],
  },
  {
    name: 'Nasrin Akter',
    email: 'nasrin.clean@fixitnow.com',
    phone: '+8801711000012',
    city: 'Dhaka',
    area: 'Uttara',
    bio: 'Runs a 6-person deep-cleaning crew serving apartments and offices.',
    experienceYears: 6,
    hourlyRate: 600,
    skills: ['Deep cleaning', 'Sofa shampoo', 'Kitchen degreasing'],
    isVerified: true,
    services: [
      { category: 'Cleaning', title: 'Full apartment deep clean', price: 4500, durationMinutes: 300 },
      { category: 'Cleaning', title: 'Kitchen deep cleaning', price: 1500, durationMinutes: 120 },
    ],
  },
  {
    name: 'Rafiqul Islam',
    email: 'rafiq.ac@fixitnow.com',
    phone: '+8801711000013',
    city: 'Chattogram',
    area: 'Agrabad',
    bio: 'AC technician handling split and window units of every major brand.',
    experienceYears: 9,
    hourlyRate: 1000,
    skills: ['AC servicing', 'Gas refill', 'Compressor repair'],
    isVerified: false,
    services: [
      { category: 'Air Conditioning', title: 'Split AC full servicing', price: 1600, durationMinutes: 90 },
      { category: 'Air Conditioning', title: 'AC gas refill', price: 3200, durationMinutes: 120 },
    ],
  },
  {
    name: 'Jahangir Alam',
    email: 'jahangir.paint@fixitnow.com',
    phone: '+8801711000014',
    city: 'Dhaka',
    area: 'Bashundhara',
    bio: 'Painter and polisher, 15 years of interior finishing work.',
    experienceYears: 15,
    hourlyRate: 750,
    skills: ['Interior painting', 'Wall putty', 'Wood polish'],
    isVerified: true,
    services: [
      { category: 'Painting', title: 'Single room interior painting', price: 5500, durationMinutes: 480 },
      { category: 'Carpentry', title: 'Wooden furniture polishing', price: 2200, durationMinutes: 240 },
    ],
  },
  {
    name: 'Mizanur Rahman',
    email: 'mizan.appliance@fixitnow.com',
    phone: '+8801711000015',
    city: 'Sylhet',
    area: 'Zindabazar',
    bio: 'Appliance repair specialist for refrigerators and washing machines.',
    experienceYears: 7,
    hourlyRate: 800,
    skills: ['Refrigerator repair', 'Washing machine repair'],
    isVerified: false,
    services: [
      { category: 'Appliance Repair', title: 'Refrigerator diagnosis and repair', price: 1400, durationMinutes: 90 },
      { category: 'Pest Control', title: 'Cockroach and ant treatment', price: 2000, durationMinutes: 120 },
    ],
  },
];

const customers = [
  { name: 'Rahim Uddin', email: 'rahim@example.com', phone: '+8801711000001', city: 'Dhaka', address: 'House 12, Road 5, Dhanmondi, Dhaka' },
  { name: 'Fatema Begum', email: 'fatema@example.com', phone: '+8801711000002', city: 'Dhaka', address: 'Flat 4B, Block C, Mirpur 10, Dhaka' },
  { name: 'Tanvir Ahmed', email: 'tanvir@example.com', phone: '+8801711000003', city: 'Chattogram', address: 'Plot 22, CDA Avenue, Chattogram' },
  { name: 'Shahana Parvin', email: 'shahana@example.com', phone: '+8801711000004', city: 'Sylhet', address: 'House 7, Subhanighat, Sylhet' },
];

const DEMO_PASSWORD = 'Pass@1234';

const clearDatabase = async () => {
  if (config.isProduction) {
    throw new Error('Refusing to truncate tables in production');
  }

  // Order matters: children before parents.
  await prisma.review.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.availabilitySlot.deleteMany();
  await prisma.service.deleteMany();
  await prisma.technicianProfile.deleteMany();
  await prisma.category.deleteMany();
  await prisma.user.deleteMany();
};

const main = async () => {
  console.log('🌱 Seeding FixItNow…');
  await clearDatabase();

  const [adminPassword, demoPassword] = await Promise.all([
    hashPassword(config.admin.password),
    hashPassword(DEMO_PASSWORD),
  ]);

  // ---- Admin ------------------------------------------------------------
  const admin = await prisma.user.create({
    data: {
      name: config.admin.name,
      email: config.admin.email,
      password: adminPassword,
      role: 'ADMIN',
      phone: '+8801711000000',
      city: 'Dhaka',
    },
  });

  // ---- Categories -------------------------------------------------------
  const categoryRecords = await Promise.all(
    categories.map((category) =>
      prisma.category.create({
        data: {
          ...category,
          slug: category.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        },
      }),
    ),
  );
  const categoryByName = new Map(categoryRecords.map((row) => [row.name, row]));

  // ---- Customers --------------------------------------------------------
  const customerRecords = await Promise.all(
    customers.map((customer) =>
      prisma.user.create({
        data: { ...customer, password: demoPassword, role: 'CUSTOMER' },
      }),
    ),
  );

  // ---- Technicians, services and availability ---------------------------
  const technicianRecords = [];

  for (const technician of technicians) {
    const { services, bio, experienceYears, hourlyRate, skills, isVerified, area, ...user } =
      technician;

    const created = await prisma.user.create({
      data: {
        ...user,
        password: demoPassword,
        role: 'TECHNICIAN',
        address: `${area}, ${user.city}`,
        technicianProfile: {
          create: {
            bio,
            experienceYears,
            hourlyRate,
            skills,
            isVerified,
            city: user.city,
            area,
            address: `${area}, ${user.city}`,
            availability: {
              create: WORKING_DAYS.map((dayOfWeek) => ({
                dayOfWeek,
                startTime: '09:00',
                endTime: '18:00',
              })),
            },
            services: {
              create: services.map((service) => ({
                categoryId: categoryByName.get(service.category)!.id,
                title: service.title,
                description: `${service.title} by ${user.name}. Transparent pricing, no hidden charges.`,
                price: service.price,
                durationMinutes: service.durationMinutes,
                priceUnit: 'FIXED',
              })),
            },
          },
        },
      },
      include: { technicianProfile: { include: { services: true } } },
    });

    technicianRecords.push(created);
  }

  // ---- Bookings ---------------------------------------------------------
  /**
   * One booking per lifecycle state so every screen and filter has data, plus
   * settled payments (alternating gateways) and reviews on completed jobs.
   */
  const plan = [
    { customer: 0, technician: 0, service: 0, status: 'COMPLETED', day: -12, review: { rating: 5, comment: 'Arrived on time and fixed the leak in 30 minutes. Highly recommended.' }, provider: 'SSLCOMMERZ' },
    { customer: 1, technician: 1, service: 0, status: 'COMPLETED', day: -9, review: { rating: 4, comment: 'Good inspection, explained every issue clearly.' }, provider: 'STRIPE' },
    { customer: 2, technician: 3, service: 0, status: 'COMPLETED', day: -7, review: { rating: 5, comment: 'AC is cooling like new. Very professional service.' }, provider: 'SSLCOMMERZ' },
    { customer: 3, technician: 5, service: 0, status: 'COMPLETED', day: -5, review: { rating: 3, comment: 'Repair works but he arrived two hours late.' }, provider: 'STRIPE' },
    { customer: 0, technician: 2, service: 0, status: 'COMPLETED', day: -3, review: { rating: 5, comment: 'The flat has never been this clean. Worth every taka.' }, provider: 'SSLCOMMERZ' },
    { customer: 1, technician: 4, service: 0, status: 'IN_PROGRESS', day: 0, provider: 'SSLCOMMERZ' },
    { customer: 2, technician: 0, service: 1, status: 'PAID', day: 2, provider: 'STRIPE' },
    { customer: 3, technician: 2, service: 1, status: 'ACCEPTED', day: 3 },
    { customer: 0, technician: 1, service: 1, status: 'REQUESTED', day: 4 },
    { customer: 1, technician: 5, service: 1, status: 'REQUESTED', day: 5 },
    { customer: 2, technician: 4, service: 1, status: 'DECLINED', day: 6, declineReason: 'Fully booked for that week' },
    { customer: 3, technician: 3, service: 1, status: 'CANCELLED', day: 7, cancelReason: 'Found a cheaper option nearby' },
  ] as const;

  let index = 0;

  for (const item of plan) {
    index += 1;

    const customer = customerRecords[item.customer];
    const profile = technicianRecords[item.technician].technicianProfile!;
    const service = profile.services[item.service];
    const scheduledAt = daysFromNow(item.day, 10 + (index % 6));
    const now = new Date();

    const settled = ['PAID', 'IN_PROGRESS', 'COMPLETED'].includes(item.status);

    const booking = await prisma.booking.create({
      data: {
        bookingCode: bookingCode(index),
        customerId: customer.id,
        technicianId: profile.id,
        serviceId: service.id,
        categoryId: service.categoryId,
        scheduledAt,
        durationMinutes: service.durationMinutes,
        address: customer.address ?? 'Dhaka',
        city: customer.city,
        phone: customer.phone,
        notes: 'Please call 15 minutes before arriving.',
        amount: service.price,
        status: item.status,
        acceptedAt: ['ACCEPTED', 'PAID', 'IN_PROGRESS', 'COMPLETED'].includes(item.status)
          ? new Date(scheduledAt.getTime() - 2 * 24 * 60 * 60_000)
          : null,
        declinedAt: item.status === 'DECLINED' ? now : null,
        declineReason: 'declineReason' in item ? item.declineReason : null,
        cancelledAt: item.status === 'CANCELLED' ? now : null,
        cancelReason: 'cancelReason' in item ? item.cancelReason : null,
        paidAt: settled ? new Date(scheduledAt.getTime() - 24 * 60 * 60_000) : null,
        startedAt: ['IN_PROGRESS', 'COMPLETED'].includes(item.status) ? scheduledAt : null,
        completedAt:
          item.status === 'COMPLETED'
            ? new Date(scheduledAt.getTime() + service.durationMinutes * 60_000)
            : null,
      },
    });

    if (settled && 'provider' in item) {
      await prisma.payment.create({
        data: {
          transactionId: transactionId(index),
          bookingId: booking.id,
          customerId: customer.id,
          amount: service.price,
          currency: item.provider === 'STRIPE' ? 'USD' : 'BDT',
          provider: item.provider,
          method: item.provider === 'STRIPE' ? 'CARD' : 'MOBILE_BANKING',
          status: 'COMPLETED',
          gatewaySessionId: `seed_session_${index}`,
          gatewayReference: `seed_ref_${index}`,
          paidAt: booking.paidAt,
        },
      });
    }

    if ('review' in item && item.review) {
      await prisma.review.create({
        data: {
          bookingId: booking.id,
          customerId: customer.id,
          technicianId: profile.id,
          rating: item.review.rating,
          comment: item.review.comment,
        },
      });
    }
  }

  // ---- Recalculate technician aggregates --------------------------------
  for (const technician of technicianRecords) {
    const profileId = technician.technicianProfile!.id;

    const [ratings, completedJobs] = await Promise.all([
      prisma.review.aggregate({
        where: { technicianId: profileId },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      prisma.booking.count({ where: { technicianId: profileId, status: 'COMPLETED' } }),
    ]);

    await prisma.technicianProfile.update({
      where: { id: profileId },
      data: {
        avgRating: Number((ratings._avg.rating ?? 0).toFixed(2)),
        totalReviews: ratings._count._all,
        totalJobs: completedJobs,
      },
    });
  }

  const counts = {
    users: await prisma.user.count(),
    categories: await prisma.category.count(),
    services: await prisma.service.count(),
    bookings: await prisma.booking.count(),
    payments: await prisma.payment.count(),
    reviews: await prisma.review.count(),
  };

  console.log('✅ Seed complete\n');
  console.table(counts);
  console.log('\nAccounts (all demo users share the same password):');
  console.table([
    { role: 'ADMIN', email: admin.email, password: config.admin.password },
    { role: 'CUSTOMER', email: customers[0].email, password: DEMO_PASSWORD },
    { role: 'TECHNICIAN', email: technicians[0].email, password: DEMO_PASSWORD },
  ]);
};

main()
  .catch((error) => {
    console.error('❌ Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
