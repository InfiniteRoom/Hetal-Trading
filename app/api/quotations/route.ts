import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { isValidIndianPhone } from '@/lib/formatters';

export const dynamic = 'force-dynamic';

let isTableInitialized = true;

async function ensureTablesExist() {
  if (isTableInitialized) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "Quotation" (
        "id" SERIAL PRIMARY KEY,
        "quote_number" TEXT UNIQUE NOT NULL,
        "date" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        "customer_name" TEXT NOT NULL,
        "mobile_number" TEXT DEFAULT '',
        "address" TEXT DEFAULT '',
        "department" TEXT DEFAULT 'GST',
        "subtotal" DOUBLE PRECISION DEFAULT 0,
        "total_discount" DOUBLE PRECISION DEFAULT 0,
        "extra_charges" DOUBLE PRECISION DEFAULT 0,
        "grand_total" DOUBLE PRECISION DEFAULT 0,
        "created_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);

    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Quotation" ADD COLUMN IF NOT EXISTS "extra_charges" DOUBLE PRECISION DEFAULT 0;
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "QuotationItem" (
        "id" SERIAL PRIMARY KEY,
        "quotation_id" INTEGER NOT NULL REFERENCES "Quotation"("id") ON DELETE CASCADE,
        "product_name" TEXT NOT NULL,
        "size" TEXT DEFAULT '',
        "quantity" DOUBLE PRECISION DEFAULT 1,
        "unit" TEXT DEFAULT 'mtr',
        "mrp" DOUBLE PRECISION DEFAULT 0,
        "discount" DOUBLE PRECISION DEFAULT 0,
        "image_url" TEXT DEFAULT ''
      );
    `);

    isTableInitialized = true;
  } catch (err) {
    console.warn('Auto-create table note:', err);
  }
}

export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureTablesExist();

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.toLowerCase() || '';

    const db = prisma as any;
    let quotations: any[] = [];

    if (db.quotation) {
      try {
        quotations = await db.quotation.findMany({
          include: { items: true },
          orderBy: { createdAt: 'desc' },
        });
      } catch (err) {
        console.warn('Prisma model query failed, falling back to SQL:', err);
        quotations = [];
      }
    }

    if (quotations.length === 0) {
      try {
        const rows: any[] = await prisma.$queryRawUnsafe(`
          SELECT 
            id, 
            quote_number AS "quoteNumber", 
            date, 
            customer_name AS "customerName", 
            mobile_number AS "mobileNumber", 
            address, 
            department, 
            subtotal, 
            total_discount AS "totalDiscount",
            COALESCE(extra_charges, 0) AS "extraCharges", 
            grand_total AS "grandTotal", 
            created_at AS "createdAt"
          FROM "Quotation"
          ORDER BY created_at DESC
        `);

        if (rows.length > 0) {
          const ids = rows.map((r: any) => Number(r.id)).filter((id: number) => !isNaN(id));
          if (ids.length > 0) {
            const allItems: any[] = await prisma.$queryRawUnsafe(`
              SELECT 
                id, 
                quotation_id AS "quotationId", 
                product_name AS "productName", 
                size, 
                quantity, 
                unit, 
                mrp, 
                discount, 
                image_url AS "imageUrl"
              FROM "QuotationItem"
              WHERE quotation_id IN (${ids.join(',')})
              ORDER BY id ASC
            `);

            const itemsMap = new Map<number, any[]>();
            for (const item of allItems) {
              const qId = Number(item.quotationId);
              if (!itemsMap.has(qId)) itemsMap.set(qId, []);
              itemsMap.get(qId)!.push(item);
            }

            for (const q of rows) {
              q.items = itemsMap.get(Number(q.id)) || [];
            }
          }
        }

        quotations = rows;
      } catch (sqlErr) {
        console.error('SQL query for quotations failed:', sqlErr);
        quotations = [];
      }
    }

    if (search) {
      quotations = quotations.filter((q: any) =>
        (q.customerName || '').toLowerCase().includes(search) ||
        (q.quoteNumber || '').toLowerCase().includes(search) ||
        (q.mobileNumber || '').includes(search)
      );
    }

    return NextResponse.json(quotations);
  } catch (error: any) {
    console.error('Error fetching quotations:', error);
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureTablesExist();

    const body = await req.json();
    const { id, quoteNumber, date, customerName, mobileNumber, address, department, items } = body;
    const extraCharges = Number(body.extraCharges) || 0;

    if (!customerName || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Customer Name and at least one item are required' }, { status: 400 });
    }

    if (mobileNumber && String(mobileNumber).trim() && !isValidIndianPhone(String(mobileNumber))) {
      return NextResponse.json(
        { error: 'Invalid mobile number. Please enter a valid 10-digit Indian mobile number (starting with 6-9).' },
        { status: 400 }
      );
    }

    const dateObj = date ? new Date(date) : new Date();

    // Calculate totals
    let subtotal = 0;
    let totalDiscount = 0;

    const formattedItems = items.map((item: any) => {
      const qty = Number(item.quantity) || 1;
      const mrp = Number(item.mrp) || 0;
      const disc = Number(item.discount) || 0;
      subtotal += qty * mrp;
      totalDiscount += disc;

      return {
        productName: item.productName || 'Custom Product',
        size: item.size || '',
        quantity: qty,
        unit: item.unit || 'mtr',
        mrp,
        discount: disc,
        imageUrl: item.imageUrl || '',
      };
    });

    const grandTotal = Math.max(0, subtotal - totalDiscount + extraCharges);
    const finalQuoteNumber = quoteNumber || `QT-${Date.now().toString().slice(-6)}`;
    const finalDepartment = 'GST';

    const db = prisma as any;
    let resultQuotation: any = null;

    if (db.quotation) {
      try {
        if (id) {
          await db.quotationItem.deleteMany({
            where: { quotationId: Number(id) }
          });
          resultQuotation = await db.quotation.update({
            where: { id: Number(id) },
            data: {
              quoteNumber: finalQuoteNumber,
              date: dateObj,
              customerName,
              mobileNumber: mobileNumber || '',
              address: address || '',
              department: finalDepartment,
              subtotal,
              totalDiscount,
              extraCharges,
              grandTotal,
              items: { create: formattedItems },
            },
            include: { items: true },
          });
        } else {
          resultQuotation = await db.quotation.create({
            data: {
              quoteNumber: finalQuoteNumber,
              date: dateObj,
              customerName,
              mobileNumber: mobileNumber || '',
              address: address || '',
              department: finalDepartment,
              subtotal,
              totalDiscount,
              extraCharges,
              grandTotal,
              items: { create: formattedItems },
            },
            include: { items: true },
          });
        }
      } catch (prismaErr) {
        console.warn('Prisma quotation method failed, using direct SQL fallback:', prismaErr);
        resultQuotation = null;
      }
    }

    if (!resultQuotation) {
      // Direct SQL Fallback
      if (id) {
        await prisma.$executeRawUnsafe(
          `UPDATE "Quotation"
           SET quote_number = $1, date = $2, customer_name = $3, mobile_number = $4, address = $5, department = $6::"Department", subtotal = $7, total_discount = $8, extra_charges = $9, grand_total = $10, updated_at = NOW()
           WHERE id = $11`,
          finalQuoteNumber, dateObj, customerName, mobileNumber || '', address || '', finalDepartment, subtotal, totalDiscount, extraCharges, grandTotal, Number(id)
        );

        await prisma.$executeRawUnsafe(
          `DELETE FROM "QuotationItem" WHERE quotation_id = $1`,
          Number(id)
        );

        const quoteId = Number(id);
        for (const item of formattedItems) {
          await prisma.$executeRawUnsafe(
            `INSERT INTO "QuotationItem" (quotation_id, product_name, size, quantity, unit, mrp, discount, image_url)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            quoteId, item.productName, item.size, item.quantity, item.unit, item.mrp, item.discount, item.imageUrl
          );
        }

        resultQuotation = {
          id: quoteId,
          quoteNumber: finalQuoteNumber,
          date: dateObj,
          customerName,
          mobileNumber: mobileNumber || '',
          address: address || '',
          department: finalDepartment,
          subtotal,
          totalDiscount,
          extraCharges,
          grandTotal,
          items: formattedItems,
        };
      } else {
        const inserted: any[] = await prisma.$queryRawUnsafe(
          `INSERT INTO "Quotation" (quote_number, date, customer_name, mobile_number, address, department, subtotal, total_discount, extra_charges, grand_total, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6::"Department", $7, $8, $9, $10, NOW(), NOW())
           RETURNING id, quote_number AS "quoteNumber", date, customer_name AS "customerName", mobile_number AS "mobileNumber", address, department, subtotal, total_discount AS "totalDiscount", extra_charges AS "extraCharges", grand_total AS "grandTotal", created_at AS "createdAt"`,
          finalQuoteNumber, dateObj, customerName, mobileNumber || '', address || '', finalDepartment, subtotal, totalDiscount, extraCharges, grandTotal
        );

        const quoteId = Number(inserted[0].id);

        for (const item of formattedItems) {
          await prisma.$executeRawUnsafe(
            `INSERT INTO "QuotationItem" (quotation_id, product_name, size, quantity, unit, mrp, discount, image_url)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            quoteId, item.productName, item.size, item.quantity, item.unit, item.mrp, item.discount, item.imageUrl
          );
        }

        resultQuotation = {
          id: quoteId,
          quoteNumber: finalQuoteNumber,
          date: dateObj,
          customerName,
          mobileNumber: mobileNumber || '',
          address: address || '',
          department: finalDepartment,
          subtotal,
          totalDiscount,
          extraCharges,
          grandTotal,
          items: formattedItems,
        };
      }
    }

    return NextResponse.json(resultQuotation);
  } catch (error: any) {
    console.error('Error saving quotation:', error);
    return NextResponse.json({ error: error.message || 'Failed to save quotation' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureTablesExist();

    const { searchParams } = new URL(req.url);
    const idParam = searchParams.get('id');

    if (!idParam) {
      return NextResponse.json({ error: 'Quotation ID required' }, { status: 400 });
    }

    const qId = Number(idParam);
    const db = prisma as any;

    if (db.quotation) {
      try {
        await db.quotation.delete({ where: { id: qId } });
        return NextResponse.json({ success: true, id: qId });
      } catch (prismaErr) {
        console.warn('Prisma delete failed, using SQL:', prismaErr);
      }
    }

    await prisma.$executeRawUnsafe(`DELETE FROM "QuotationItem" WHERE quotation_id = $1`, qId);
    await prisma.$executeRawUnsafe(`DELETE FROM "Quotation" WHERE id = $1`, qId);

    try {
      await prisma.auditLog.create({
        data: {
          userId: currentUser.id,
          action: 'DELETE_QUOTATION_SUCCESS',
          meta: { quotationId: qId },
        },
      });
    } catch (auditErr) {
      console.warn('Quotation delete audit log failed:', auditErr);
    }

    return NextResponse.json({ success: true, id: qId });
  } catch (error: any) {
    console.error('Error deleting quotation:', error);
    return NextResponse.json({ error: error.message || 'Failed to delete quotation' }, { status: 500 });
  }
}
