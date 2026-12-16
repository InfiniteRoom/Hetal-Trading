import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { toTitleCase } from '@/lib/formatters';

let unitsInitialized = false;

async function ensureUnitsTableAndSeed() {
  if (unitsInitialized) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "Unit" (
      "id" SERIAL PRIMARY KEY,
      "name" TEXT NOT NULL UNIQUE,
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Seed any distinct units already present on Product rows
  const productUnits = await prisma.$queryRawUnsafe<Array<{ unit: string }>>(`
    SELECT DISTINCT TRIM("unit") AS unit
    FROM "Product"
    WHERE "unit" IS NOT NULL AND TRIM("unit") <> ''
  `);

  for (const row of productUnits) {
    const normalized = toTitleCase(row.unit.trim());
    if (!normalized) continue;
    const existing = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `SELECT "id" FROM "Unit" WHERE LOWER("name") = LOWER($1) LIMIT 1`,
      normalized
    );
    if (existing.length === 0) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO "Unit" ("name") VALUES ($1) ON CONFLICT ("name") DO NOTHING`,
        normalized
      );
    }
  }
  unitsInitialized = true;
}

export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureUnitsTableAndSeed();

    const units = await prisma.$queryRawUnsafe<
      Array<{ id: number; name: string; createdAt: Date; productCount: number }>
    >(`
      SELECT
        u."id",
        u."name",
        u."created_at" AS "createdAt",
        COUNT(p."id")::int AS "productCount"
      FROM "Unit" u
      LEFT JOIN "Product" p ON LOWER(TRIM(p."unit")) = LOWER(TRIM(u."name"))
      GROUP BY u."id", u."name", u."created_at"
      ORDER BY LOWER(u."name") ASC
    `);

    return NextResponse.json(units);
  } catch (error) {
    console.error('Get units error:', error);
    return NextResponse.json({ error: 'Failed to fetch units' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureUnitsTableAndSeed();

    const body = await req.json();
    const rawName = String(body?.name || '').trim();
    if (!rawName) {
      return NextResponse.json({ error: 'Unit name is required' }, { status: 400 });
    }

    const normalizedName = toTitleCase(rawName);

    const existing = await prisma.$queryRawUnsafe<Array<{ id: number; name: string }>>(
      `SELECT "id", "name" FROM "Unit" WHERE LOWER("name") = LOWER($1) LIMIT 1`,
      normalizedName
    );

    if (existing.length > 0) {
      return NextResponse.json(
        { unit: existing[0], alreadyExists: true },
        { status: 200 }
      );
    }

    const inserted = await prisma.$queryRawUnsafe<Array<{ id: number; name: string; createdAt: Date }>>(
      `INSERT INTO "Unit" ("name") VALUES ($1) RETURNING "id", "name", "created_at" AS "createdAt"`,
      normalizedName
    );

    return NextResponse.json(
      { unit: { ...inserted[0], productCount: 0 }, alreadyExists: false },
      { status: 201 }
    );
  } catch (error) {
    console.error('Create unit error:', error);
    return NextResponse.json({ error: 'Failed to create unit' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 403 });
    }

    await ensureUnitsTableAndSeed();

    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get('id'));
    if (!id || isNaN(id)) {
      return NextResponse.json({ error: 'Valid Unit ID is required' }, { status: 400 });
    }

    const unitRows = await prisma.$queryRawUnsafe<Array<{ id: number; name: string }>>(
      `SELECT "id", "name" FROM "Unit" WHERE "id" = $1 LIMIT 1`,
      id
    );
    if (unitRows.length === 0) {
      return NextResponse.json({ error: 'Unit not found' }, { status: 404 });
    }

    const usageRows = await prisma.$queryRawUnsafe<Array<{ cnt: number }>>(
      `SELECT COUNT(*)::int AS cnt FROM "Product" WHERE LOWER(TRIM("unit")) = LOWER(TRIM($1))`,
      unitRows[0].name
    );
    if ((usageRows[0]?.cnt || 0) > 0) {
      return NextResponse.json(
        { error: `Cannot delete "${unitRows[0].name}" because ${usageRows[0].cnt} product(s) are using it.` },
        { status: 400 }
      );
    }

    await prisma.$executeRawUnsafe(`DELETE FROM "Unit" WHERE "id" = $1`, id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete unit error:', error);
    return NextResponse.json({ error: 'Failed to delete unit' }, { status: 500 });
  }
}
