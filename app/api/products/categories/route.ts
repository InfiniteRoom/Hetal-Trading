import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const hsnFilter = searchParams.get('hsnCode')?.trim();

    const products = await prisma.product.findMany({
      where: hsnFilter
        ? {
            hsnCode: {
              equals: hsnFilter,
              mode: 'insensitive',
            },
          }
        : undefined,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });

    // Ensure serialNumber is always populated even if cached Prisma Client is stale
    let enrichedProducts: Array<any> = products;
    if (products.length > 0 && (products[0] as any).serialNumber === undefined) {
      const serialRows = await prisma.$queryRawUnsafe<{ id: number; serial_number: string | null }[]>(
        `SELECT id, "serial_number" FROM "Product"`
      );
      const serialMap = new Map(serialRows.map((r) => [r.id, r.serial_number]));
      enrichedProducts = products.map((p) => ({
        ...p,
        serialNumber: serialMap.get(p.id) ?? null,
      }));
    }

    const categoryMap = new Map<
      string,
      {
        hsnCode: string;
        productCount: number;
        totalInventory: number;
        totalStockValue: number;
        gstRates: number[];
        products: any[];
      }
    >();

    for (const prod of enrichedProducts) {
      const key = (prod.hsnCode || '').trim() || 'Uncategorized';
      let bucket = categoryMap.get(key);
      if (!bucket) {
        bucket = {
          hsnCode: key,
          productCount: 0,
          totalInventory: 0,
          totalStockValue: 0,
          gstRates: [],
          products: [],
        };
        categoryMap.set(key, bucket);
      }

      bucket.productCount += 1;
      bucket.totalInventory += Number(prod.inventory || 0);
      bucket.totalStockValue += Number(prod.inventory || 0) * Number(prod.purchasePrice || 0);
      const gst = Number(prod.gstRate ?? 18);
      if (!bucket.gstRates.includes(gst)) {
        bucket.gstRates.push(gst);
      }
      bucket.products.push(prod);
    }

    const categories = Array.from(categoryMap.values())
      .map((cat) => ({
        ...cat,
        gstRates: cat.gstRates.sort((a, b) => a - b),
        totalStockValue: Math.round(cat.totalStockValue * 100) / 100,
      }))
      .sort((a, b) =>
        a.hsnCode.localeCompare(b.hsnCode, undefined, { numeric: true, sensitivity: 'base' })
      );

    return NextResponse.json(categories);
  } catch (error: any) {
    console.error('Fetch product categories error:', error);
    return NextResponse.json({ error: 'Failed to fetch product categories' }, { status: 500 });
  }
}
