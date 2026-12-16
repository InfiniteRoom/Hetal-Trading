import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import * as bcrypt from 'bcryptjs';
import { Role, Department } from '@prisma/client';
import { getUserFromReq } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return NextResponse.json(
    { error: 'Method Not Allowed: Database wiping and seeding via GET is disabled for data safety.' },
    { status: 405 }
  );
}

export async function POST(req: NextRequest) {
  // 1. Strict Environment Guard: Never allow in production
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { error: 'Forbidden: Seeding is strictly forbidden in production mode.' },
      { status: 403 }
    );
  }

  // 2. Strict Authentication Guard: Only authenticated ADMIN can run seed
  const currentUser = await getUserFromReq(req);
  if (!currentUser || currentUser.role !== Role.ADMIN) {
    return NextResponse.json(
      { error: 'Forbidden: Admin authentication required to trigger database seeding.' },
      { status: 403 }
    );
  }

  // 3. Explicit Confirmation Token Guard
  const confirmationHeader = req.headers.get('x-confirm-db-wipe');
  if (confirmationHeader !== 'CONFIRM_COMPLETE_DATABASE_WIPE_DEV_ONLY') {
    return NextResponse.json(
      { error: 'Safety Check Failed: Missing x-confirm-db-wipe confirmation header.' },
      { status: 400 }
    );
  }

  try {
    console.log('API Clear DB starting by Admin:', currentUser.email);
    // Clean tables in reverse dependency order
    await prisma.auditLog.deleteMany({});
    await prisma.sales.deleteMany({});
    await prisma.user.deleteMany({});
    await prisma.client.deleteMany({});
    await prisma.product.deleteMany({});

    console.log('API Seeding users...');
    const adminPassword = bcrypt.hashSync('adminpassword', 10);
    const accountantPassword = bcrypt.hashSync('accountantpassword', 10);

    // 2 Admins
    const admin1 = await prisma.user.create({
      data: {
        email: 'admin1@example.com',
        name: 'Rajesh Patel',
        password: adminPassword,
        role: Role.ADMIN,
        isActive: true,
      },
    });

    await prisma.user.create({
      data: {
        email: 'admin2@example.com',
        name: 'Amit Raksha',
        password: adminPassword,
        role: Role.ADMIN,
        isActive: true,
      },
    });

    // 2 Accountants
    const accountant1 = await prisma.user.create({
      data: {
        email: 'accountant1@example.com',
        name: 'Nisha Sharma',
        password: accountantPassword,
        role: Role.ACCOUNTANT,
        isActive: true,
      },
    });

    const accountant2 = await prisma.user.create({
      data: {
        email: 'accountant2@example.com',
        name: 'Vikram Singh',
        password: accountantPassword,
        role: Role.ACCOUNTANT,
        isActive: true,
      },
    });

    console.log('API Seeding clients...');
    const client1 = await prisma.client.create({
      data: {
        name: 'Acme Corporation',
        mobileNumber: '9876543210',
        address: '123 Business Rd',
        state: 'New York',
        pincode: '10001',
        maxDueDays: 30,
      },
    });

    const client2 = await prisma.client.create({
      data: {
        name: 'Globex Corp',
        mobileNumber: '8765432109',
        address: '456 Tech Blvd',
        state: 'California',
        pincode: '94016',
        maxDueDays: 45,
      },
    });

    const client3 = await prisma.client.create({
      data: {
        name: 'Initech LLC',
        mobileNumber: '7654321098',
        address: '789 Office Park',
        state: 'Texas',
        pincode: '73301',
        maxDueDays: 15,
      },
    });

    console.log('API Seeding products...');
    const product1 = await prisma.product.create({
      data: {
        name: 'GST Copper Wire 10mm',
        hsnCode: 'GST-COP-10',
        purchasePrice: 45.50,
        sellingPrice: 55.00,
        gstRate: 18,
        unit: 'mtr',
        productFrom: Department.GST,
        inventory: 500,
      },
    });

    const product2 = await prisma.product.create({
      data: {
        name: 'GST PVC Conduit pipe',
        hsnCode: 'GST-PVC-PIPE',
        purchasePrice: 12.00,
        sellingPrice: 15.00,
        gstRate: 18,
        unit: 'mtr',
        productFrom: Department.GST,
        inventory: 1000,
      },
    });

    console.log('API Seeding sales ledger...');
    await prisma.sales.create({
      data: {
        billNumber: 'B-1001',
        date: new Date(new Date().setDate(new Date().getDate() - 2)),
        productId: product1.id,
        quantity: 50,
        clientId: client1.id,
        amount: 2275.00,
        extraCharges: 45.00,
        createdBy: accountant1.id,
      },
    });

    await prisma.sales.create({
      data: {
        billNumber: 'B-1001',
        date: new Date(new Date().setDate(new Date().getDate() - 2)),
        productId: product2.id,
        quantity: 100,
        clientId: client1.id,
        amount: 1200.00,
        extraCharges: 0.0,
        createdBy: accountant1.id,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Database programmatically seeded successfully!',
    });
  } catch (error: any) {
    console.error('API seeding failed:', error);
    return NextResponse.json(
      { error: 'Seeding failed', details: error.message },
      { status: 500 }
    );
  }
}
