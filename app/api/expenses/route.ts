import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { toTitleCase } from '@/lib/formatters';

export const dynamic = 'force-dynamic';

async function ensureExpensesTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "ShopExpense" (
      "id" SERIAL PRIMARY KEY,
      "date" TIMESTAMP(3) NOT NULL,
      "name" TEXT NOT NULL,
      "amount" DOUBLE PRECISION NOT NULL,
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 403 });
    }

    await ensureExpensesTable();

    const expenses = await prisma.$queryRawUnsafe<
      Array<{ id: number; date: Date; name: string; amount: number; createdAt: Date }>
    >(`
      SELECT
        "id",
        "date",
        "name",
        "amount",
        "created_at" AS "createdAt"
      FROM "ShopExpense"
      ORDER BY "date" DESC, "id" DESC
    `);

    return NextResponse.json(expenses);
  } catch (error) {
    console.error('Get expenses error:', error);
    return NextResponse.json({ error: 'Failed to fetch expenses' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 403 });
    }

    await ensureExpensesTable();

    const body = await req.json();
    const rawDate = String(body?.date || '').trim();
    const rawName = String(body?.name || '').trim();
    const amountVal = Number(body?.amount);

    if (!rawDate || !rawName || isNaN(amountVal) || amountVal <= 0) {
      return NextResponse.json(
        { error: 'Date, expense name, and a positive amount are required' },
        { status: 400 }
      );
    }

    const parsedDate = new Date(rawDate);
    if (isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
    }

    const normalizedName = toTitleCase(rawName);
    const roundedAmount = Number(amountVal.toFixed(2));

    const inserted = await prisma.$queryRawUnsafe<
      Array<{ id: number; date: Date; name: string; amount: number; createdAt: Date }>
    >(
      `INSERT INTO "ShopExpense" ("date", "name", "amount") VALUES ($1, $2, $3) RETURNING "id", "date", "name", "amount", "created_at" AS "createdAt"`,
      parsedDate,
      normalizedName,
      roundedAmount
    );

    return NextResponse.json(inserted[0], { status: 201 });
  } catch (error) {
    console.error('Create expense error:', error);
    return NextResponse.json({ error: 'Failed to create expense' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 403 });
    }

    await ensureExpensesTable();

    const body = await req.json();
    const id = Number(body?.id);
    const rawDate = String(body?.date || '').trim();
    const rawName = String(body?.name || '').trim();
    const amountVal = Number(body?.amount);

    if (!id || isNaN(id) || !rawDate || !rawName || isNaN(amountVal) || amountVal <= 0) {
      return NextResponse.json(
        { error: 'Expense ID, date, expense name, and a positive amount are required' },
        { status: 400 }
      );
    }

    const parsedDate = new Date(rawDate);
    if (isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
    }

    const normalizedName = toTitleCase(rawName);
    const roundedAmount = Number(amountVal.toFixed(2));

    const updated = await prisma.$queryRawUnsafe<
      Array<{ id: number; date: Date; name: string; amount: number; createdAt: Date }>
    >(
      `UPDATE "ShopExpense" SET "date" = $1, "name" = $2, "amount" = $3 WHERE "id" = $4 RETURNING "id", "date", "name", "amount", "created_at" AS "createdAt"`,
      parsedDate,
      normalizedName,
      roundedAmount,
      id
    );

    if (updated.length === 0) {
      return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    }

    return NextResponse.json(updated[0]);
  } catch (error) {
    console.error('Update expense error:', error);
    return NextResponse.json({ error: 'Failed to update expense' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 403 });
    }

    await ensureExpensesTable();

    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get('id'));
    if (!id || isNaN(id)) {
      return NextResponse.json({ error: 'Valid Expense ID is required' }, { status: 400 });
    }

    await prisma.$executeRawUnsafe(`DELETE FROM "ShopExpense" WHERE "id" = $1`, id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete expense error:', error);
    return NextResponse.json({ error: 'Failed to delete expense' }, { status: 500 });
  }
}
