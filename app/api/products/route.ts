import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { Role, Department } from '@prisma/client';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const products = await prisma.product.findMany({
      orderBy: [
        { name: 'asc' },
        { hsnCode: 'asc' },
      ],
    });

    if (products.length > 0 && (products[0] as any).serialNumber === undefined) {
      const serialRows = await prisma.$queryRawUnsafe<{ id: number; serial_number: string | null }[]>(
        `SELECT id, "serial_number" FROM "Product"`
      );
      const serialMap = new Map(serialRows.map((r) => [r.id, r.serial_number]));
      return NextResponse.json(
        products.map((p) => ({
          ...p,
          serialNumber: serialMap.get(p.id) ?? null,
        }))
      );
    }

    return NextResponse.json(products);
  } catch (error: any) {
    console.error('Fetch products error:', error);
    return NextResponse.json({ error: 'Failed to fetch products' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only Admin and Accountant can manage products
    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json({ error: 'Forbidden: Insufficient permissions' }, { status: 403 });
    }

    const { name, hsnCode, purchasePrice, sellingPrice, gstRate, unit, inventory } = await req.json();
    const productFrom = Department.GST;

    if (!name || !hsnCode || purchasePrice === undefined) {
      return NextResponse.json(
        { error: 'Name, HSN code, and purchase price are required' },
        { status: 400 }
      );
    }

    const pPriceVal = Number(purchasePrice);
    const sPriceVal = sellingPrice !== undefined ? Number(sellingPrice) : 0;
    const invVal = inventory ? Number(inventory) : 0;

    if (isNaN(pPriceVal) || pPriceVal < 0 || isNaN(sPriceVal) || sPriceVal < 0 || isNaN(invVal) || invVal < 0) {
      return NextResponse.json(
        { error: 'Purchase price, selling price, and inventory must be non-negative numbers' },
        { status: 400 }
      );
    }

    // Auto-generate next sequential serial number (PR-00001, PR-00002, ...)
    const existingSerialRows = await prisma.$queryRawUnsafe<{ serial_number: string }[]>(
      `SELECT "serial_number" FROM "Product" WHERE "serial_number" LIKE 'PR-%'`
    );
    let maxSerialNum = 0;
    for (const row of existingSerialRows) {
      const match = /^PR-(\d+)$/i.exec(row.serial_number || '');
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxSerialNum) maxSerialNum = num;
      }
    }
    const nextSerialNumber = `PR-${String(maxSerialNum + 1).padStart(5, '0')}`;

    const product = await prisma.product.create({
      data: {
        name,
        hsnCode,
        purchasePrice: Number(purchasePrice),
        sellingPrice: sellingPrice !== undefined ? Number(sellingPrice) : 0,
        gstRate: gstRate !== undefined ? Number(gstRate) : 18,
        unit: unit || 'mtr',
        productFrom,
        inventory: inventory ? Number(inventory) : 0,
      },
    });

    await prisma.$executeRawUnsafe(
      `UPDATE "Product" SET "serial_number" = $1 WHERE id = $2`,
      nextSerialNumber,
      product.id
    );

    // Create Audit Log
    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'CREATE_PRODUCT_SUCCESS',
        meta: { productId: product.id, serialNumber: nextSerialNumber, name, hsnCode },
      },
    });

    return NextResponse.json({ ...product, serialNumber: nextSerialNumber }, { status: 201 });
  } catch (error: any) {
    console.error('Create product error:', error);
    return NextResponse.json({ error: 'Failed to create product' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json({ error: 'Forbidden: Insufficient permissions' }, { status: 403 });
    }

    const { id, name, hsnCode, purchasePrice, sellingPrice, gstRate, unit, productFrom, inventory } = await req.json();

    if (!id) {
      return NextResponse.json({ error: 'Product ID is required for updates' }, { status: 400 });
    }

    const existingProduct = await prisma.product.findUnique({
      where: { id: Number(id) },
    });

    if (!existingProduct) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }


    if (purchasePrice !== undefined && (isNaN(Number(purchasePrice)) || Number(purchasePrice) < 0)) {
      return NextResponse.json({ error: 'Purchase price cannot be negative' }, { status: 400 });
    }
    if (sellingPrice !== undefined && (isNaN(Number(sellingPrice)) || Number(sellingPrice) < 0)) {
      return NextResponse.json({ error: 'Selling price cannot be negative' }, { status: 400 });
    }
    if (inventory !== undefined && (isNaN(Number(inventory)) || Number(inventory) < 0)) {
      return NextResponse.json({ error: 'Inventory stock cannot be negative' }, { status: 400 });
    }

    const updated = await prisma.product.update({
      where: { id: Number(id) },
      data: {
        name: name || undefined,
        hsnCode: hsnCode || undefined,
        purchasePrice: purchasePrice !== undefined ? Number(purchasePrice) : undefined,
        sellingPrice: sellingPrice !== undefined ? Number(sellingPrice) : undefined,
        gstRate: gstRate !== undefined ? Number(gstRate) : undefined,
        unit: unit || undefined,
        productFrom: Department.GST,
        inventory: inventory !== undefined ? Number(inventory) : undefined,
      },
    });

    // Create Audit Log
    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'UPDATE_PRODUCT_SUCCESS',
        meta: { productId: updated.id, name: updated.name, hsnCode: updated.hsnCode },
      },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('Update product error:', error);
    return NextResponse.json({ error: 'Failed to update product' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json({ error: 'Forbidden: Insufficient permissions' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId') || searchParams.get('id');

    if (!productId) {
      return NextResponse.json({ error: 'Product ID is required' }, { status: 400 });
    }

    const pId = Number(productId);

    // Safeguard: Verify no financial transactions exist for this product before deleting
    const [salesCount, purchaseCount] = await Promise.all([
      prisma.sales.count({ where: { productId: pId } }),
      prisma.purchase.count({ where: { productId: pId } }),
    ]);

    if (salesCount > 0 || purchaseCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete product: Found ${salesCount} sales records and ${purchaseCount} purchase transactions linked to this product. Deleting it would permanently delete associated financial history.`,
        },
        { status: 400 }
      );
    }

    const deletedProduct = await prisma.product.delete({
      where: { id: pId },
    });

    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'DELETE_PRODUCT_SUCCESS',
        meta: { productId: Number(productId), name: deletedProduct.name, hsnCode: deletedProduct.hsnCode },
      },
    });

    return NextResponse.json({ message: 'Product deleted successfully', product: deletedProduct });
  } catch (error: any) {
    console.error('Delete product error:', error);
    return NextResponse.json({ error: error.message || 'Failed to delete product' }, { status: 500 });
  }
}
