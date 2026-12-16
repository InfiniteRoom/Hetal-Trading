import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { Role, Department } from '@prisma/client';
import { parseDateAsNoonUtc } from '@/lib/dateUtils';

export const dynamic = 'force-dynamic';

let isTableChecked = false;

async function ensurePurchaseReturnTableExist() {
  if (isTableChecked) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "PurchaseReturn" (
        "id" SERIAL PRIMARY KEY,
        "credit_note_number" TEXT NOT NULL,
        "original_bill_number" TEXT,
        "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "vendor_id" INTEGER NOT NULL REFERENCES "Vendor"("id") ON DELETE CASCADE,
        "department" "Department" NOT NULL DEFAULT 'GST',
        "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "extra_charges" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "extra_gst_rate" DOUBLE PRECISION NOT NULL DEFAULT 18,
        "total_amount" DOUBLE PRECISION NOT NULL,
        "reason" TEXT NOT NULL DEFAULT '',
        "created_by" UUID REFERENCES "User"("id") ON DELETE SET NULL,
        "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "PurchaseReturn_credit_note_number_idx" ON "PurchaseReturn"("credit_note_number");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "PurchaseReturn_original_bill_number_idx" ON "PurchaseReturn"("original_bill_number");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "PurchaseReturn_vendor_id_idx" ON "PurchaseReturn"("vendor_id");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "PurchaseReturn_date_idx" ON "PurchaseReturn"("date");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "PurchaseReturn_department_idx" ON "PurchaseReturn"("department");`);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "PurchaseReturnItem" (
        "id" SERIAL PRIMARY KEY,
        "purchase_return_id" INTEGER NOT NULL REFERENCES "PurchaseReturn"("id") ON DELETE CASCADE,
        "product_id" INTEGER NOT NULL REFERENCES "Product"("id") ON DELETE CASCADE,
        "quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "purchase_price" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "gst_rate" DOUBLE PRECISION NOT NULL DEFAULT 18,
        "discount_percent" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "discount_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "raw_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "total_amount" DOUBLE PRECISION NOT NULL
      );
    `);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "PurchaseReturnItem_purchase_return_id_idx" ON "PurchaseReturnItem"("purchase_return_id");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "PurchaseReturnItem_product_id_idx" ON "PurchaseReturnItem"("product_id");`);
    isTableChecked = true;
  } catch (err) {
    console.warn('Auto-create PurchaseReturn tables note:', err);
  }
}

// GET list of purchase returns (Credit Notes)
export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensurePurchaseReturnTableExist();

    const { searchParams } = new URL(req.url);
    const startDateParam = searchParams.get('startDate');
    const endDateParam = searchParams.get('endDate');
    const departmentParam = searchParams.get('department');
    const vendorIdParam = searchParams.get('vendorId');

    const filter: any = {};

    if (departmentParam === 'GST') {
      filter.department = Department.GST;
    }

    if (vendorIdParam) {
      filter.vendorId = Number(vendorIdParam);
    }

    if (startDateParam || endDateParam) {
      filter.date = {};
      if (startDateParam) {
        filter.date.gte = new Date(startDateParam);
      }
      if (endDateParam) {
        const end = new Date(endDateParam);
        end.setHours(23, 59, 59, 999);
        filter.date.lte = end;
      }
    }

    const returns = await (prisma as any).purchaseReturn.findMany({
      where: filter,
      include: {
        vendor: true,
        items: {
          include: {
            product: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
      orderBy: { date: 'desc' },
    });

    return NextResponse.json(returns);
  } catch (error: any) {
    console.error('Fetch purchase returns error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch purchase returns', details: error.message },
      { status: 500 }
    );
  }
}

// POST create purchase return / Credit Note (Reduces product inventory + Lowers vendor due balance)
export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Admin & Accountant permissions
    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json(
        { error: 'Forbidden: Only Admins or Accountants can record purchase returns' },
        { status: 403 }
      );
    }

    await ensurePurchaseReturnTableExist();

    const {
      creditNoteNumber,
      originalBillNumber,
      vendorId,
      date,
      items,
      extraCharges = 0,
      extraGstRate = 18,
      reason = '',
    } = await req.json();
    const department = 'GST';

    if (!creditNoteNumber || !vendorId || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: 'Credit note number, vendor ID, and at least one returned product item are required' },
        { status: 400 }
      );
    }

    // Verify vendor exists
    const vendor = await prisma.vendor.findUnique({
      where: { id: Number(vendorId) },
    });
    if (!vendor) {
      return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
    }

    // Check if creditNoteNumber already exists
    const existingReturn = await (prisma as any).purchaseReturn.findFirst({
      where: { creditNoteNumber },
    });
    if (existingReturn) {
      return NextResponse.json(
        { error: `Credit note number '${creditNoteNumber}' already exists. Please use a unique number.` },
        { status: 400 }
      );
    }

    // Pre-fetch and validate products
    const validatedItems: Array<{
      productId: number;
      productName: string;
      unit: string;
      qty: number;
      rate: number;
      gstRate: number;
      rawTotal: number;
      discPercent: number;
      discAmount: number;
      itemTotal: number;
    }> = [];

    for (const item of items) {
      const { productId, quantity, purchasePrice, discountPercent, discount } = item;
      const qtyVal = Number(quantity);

      if (!productId || isNaN(qtyVal) || qtyVal <= 0) {
        return NextResponse.json(
          { error: 'Invalid product selection or quantity value in return rows' },
          { status: 400 }
        );
      }

      const product = await prisma.product.findUnique({
        where: { id: Number(productId) },
      });

      if (!product) {
        return NextResponse.json(
          { error: `Product with ID ${productId} not found` },
          { status: 404 }
        );
      }

      const rate = purchasePrice !== undefined && purchasePrice !== null && !isNaN(Number(purchasePrice))
        ? Number(purchasePrice)
        : (product.purchasePrice || 0);

      const baseAmount = rate * qtyVal;
      const gstRate = product.gstRate || 18;
      const rawTotal = baseAmount + baseAmount * (gstRate / 100);

      let discPercent = 0;
      if (discountPercent !== undefined && discountPercent !== null && !isNaN(Number(discountPercent))) {
        discPercent = Number(discountPercent);
      } else if (discount && rawTotal > 0) {
        discPercent = (Number(discount) / rawTotal) * 100;
      }
      const discAmount = rawTotal * (discPercent / 100);
      const itemTotal = Math.max(0, rawTotal - discAmount);

      validatedItems.push({
        productId: product.id,
        productName: product.name,
        unit: product.unit || 'mtr',
        qty: qtyVal,
        rate,
        gstRate,
        rawTotal: Number(rawTotal.toFixed(2)),
        discPercent: Number(discPercent.toFixed(2)),
        discAmount: Number(discAmount.toFixed(2)),
        itemTotal: Number(itemTotal.toFixed(2)),
      });
    }

    // Subtotal and Extra charges calculation
    const subtotal = validatedItems.reduce((acc, it) => acc + it.itemTotal, 0);
    const extraBase = Number(extraCharges) || 0;
    const extraGst = extraBase * ((Number(extraGstRate) || 0) / 100);
    const totalExtra = extraBase + extraGst;
    const grandTotal = Math.round(subtotal + totalExtra);

    const returnDate = date ? parseDateAsNoonUtc(date) : new Date();

    // Consolidate inventory decrements by productId (Purchase Return decrements stock)
    const qtyMap = new Map<number, number>();
    for (const item of validatedItems) {
      qtyMap.set(item.productId, (qtyMap.get(item.productId) || 0) + item.qty);
    }

    // Execute atomic transaction: reduce store inventory + create PurchaseReturn & items
    const result = await prisma.$transaction(
      async (tx) => {
        // 1. Reduce inventory in store (decrement stock for returned defected items)
        await Promise.all(
          Array.from(qtyMap.entries()).map(([pId, qty]) =>
            tx.product.update({
              where: { id: pId },
              data: { inventory: { decrement: qty } },
            })
          )
        );

        // 2. Create PurchaseReturn record and child items
        const purchaseReturn = await (tx as any).purchaseReturn.create({
          data: {
            creditNoteNumber,
            originalBillNumber: originalBillNumber?.trim() || null,
            date: returnDate,
            vendorId: Number(vendorId),
            department: Department.GST,
            subtotal,
            extraCharges: extraBase,
            extraGstRate: Number(extraGstRate) || 18,
            totalAmount: grandTotal,
            reason: reason?.trim() || '',
            createdBy: currentUser.id,
            items: {
              create: validatedItems.map((it) => ({
                productId: it.productId,
                quantity: it.qty,
                purchasePrice: it.rate,
                gstRate: it.gstRate,
                discountPercent: it.discPercent,
                discountAmount: it.discAmount,
                rawTotal: it.rawTotal,
                totalAmount: it.itemTotal,
              })),
            },
          },
          include: {
            vendor: true,
            items: {
              include: {
                product: true,
              },
            },
          },
        });

        // 3. Create AuditLog
        await tx.auditLog.create({
          data: {
            userId: currentUser.id,
            action: 'CREATE_PURCHASE_RETURN_SUCCESS',
            meta: {
              purchaseReturnId: purchaseReturn.id,
              creditNoteNumber,
              vendorId: Number(vendorId),
              vendorName: vendor.name,
              totalAmount: grandTotal,
              itemsCount: validatedItems.length,
            },
          },
        });

        return purchaseReturn;
      },
      { timeout: 15000 }
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    console.error('Create purchase return error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to record purchase return' },
      { status: 500 }
    );
  }
}

// DELETE a purchase return (Reverts inventory decrement)
export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json(
        { error: 'Forbidden: Only Admins or Accountants can delete purchase returns' },
        { status: 403 }
      );
    }

    await ensurePurchaseReturnTableExist();

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id || isNaN(Number(id))) {
      return NextResponse.json({ error: 'Valid Purchase Return ID is required' }, { status: 400 });
    }

    const returnId = Number(id);

    const existingReturn = await (prisma as any).purchaseReturn.findUnique({
      where: { id: returnId },
      include: {
        items: true,
        vendor: true,
      },
    });

    if (!existingReturn) {
      return NextResponse.json({ error: 'Purchase return not found' }, { status: 404 });
    }

    await prisma.$transaction(
      async (tx) => {
        // Revert product stock (increment back the returned quantities)
        for (const item of existingReturn.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { inventory: { increment: item.quantity } },
          });
        }

        // Delete the purchase return record (cascades to items)
        await (tx as any).purchaseReturn.delete({
          where: { id: returnId },
        });

        // Audit Log
        await tx.auditLog.create({
          data: {
            userId: currentUser.id,
            action: 'DELETE_PURCHASE_RETURN_SUCCESS',
            meta: {
              purchaseReturnId: returnId,
              creditNoteNumber: existingReturn.creditNoteNumber,
              vendorId: existingReturn.vendorId,
              totalAmount: existingReturn.totalAmount,
            },
          },
        });
      },
      { timeout: 15000 }
    );

    return NextResponse.json({
      success: true,
      message: `Purchase return ${existingReturn.creditNoteNumber} successfully deleted. Inventory has been restored.`,
    });
  } catch (error: any) {
    console.error('Delete purchase return error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete purchase return' },
      { status: 500 }
    );
  }
}
