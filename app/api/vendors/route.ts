import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { Role } from '@prisma/client';
import { isValidGstNumber, isValidIndianPhone } from '@/lib/formatters';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const vendors = await prisma.vendor.findMany({
      orderBy: { name: 'asc' },
    });

    const gstRows = await prisma.$queryRawUnsafe<Array<{ id: number; gstNumber: string | null }>>(
      `SELECT "id", "gst_number" AS "gstNumber" FROM "Vendor"`
    );
    const gstMap = new Map(gstRows.map((r) => [r.id, r.gstNumber]));

    return NextResponse.json(
      vendors.map((v) => ({
        ...v,
        gstNumber: gstMap.get(v.id) ?? null,
      }))
    );
  } catch (error: any) {
    console.error('Fetch vendors error:', error);
    return NextResponse.json({ error: 'Failed to fetch vendors' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only Admin and Accountant can create vendors
    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json({ error: 'Forbidden: Insufficient permissions' }, { status: 403 });
    }

    const { name, mobileNumber, address, gstNumber } = await req.json();

    if (!name || !mobileNumber || !address) {
      return NextResponse.json(
        { error: 'Name, mobile number, and address are required' },
        { status: 400 }
      );
    }

    if (!isValidIndianPhone(String(mobileNumber))) {
      return NextResponse.json(
        { error: 'Invalid mobile number. Please enter a valid 10-digit Indian mobile number starting with 6-9.' },
        { status: 400 }
      );
    }

    if (gstNumber && String(gstNumber).trim() && !isValidGstNumber(String(gstNumber))) {
      return NextResponse.json(
        { error: 'Invalid GST number. Please enter a valid 15-character Indian GSTIN (e.g., 24AGWPD0844K1Z7).' },
        { status: 400 }
      );
    }

    const normalizedGst = gstNumber && String(gstNumber).trim() ? String(gstNumber).trim().toUpperCase() : null;

    const vendor = await prisma.vendor.create({
      data: {
        name,
        mobileNumber,
        address,
      },
    });

    if (normalizedGst !== null) {
      await prisma.$executeRawUnsafe(
        `UPDATE "Vendor" SET "gst_number" = $1 WHERE "id" = $2`,
        normalizedGst,
        vendor.id
      );
    }

    // Create Audit Log
    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'CREATE_VENDOR_SUCCESS',
        meta: { vendorId: vendor.id, name, mobileNumber },
      },
    });

    return NextResponse.json({ ...vendor, gstNumber: normalizedGst }, { status: 201 });
  } catch (error: any) {
    console.error('Create vendor error:', error);
    return NextResponse.json({ error: 'Failed to create vendor' }, { status: 500 });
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

    const { id, name, mobileNumber, address, gstNumber } = await req.json();

    if (!id || !name || !mobileNumber || !address) {
      return NextResponse.json({ error: 'All fields are required' }, { status: 400 });
    }

    if (!isValidIndianPhone(String(mobileNumber))) {
      return NextResponse.json(
        { error: 'Invalid mobile number. Please enter a valid 10-digit Indian mobile number starting with 6-9.' },
        { status: 400 }
      );
    }

    if (gstNumber && String(gstNumber).trim() && !isValidGstNumber(String(gstNumber))) {
      return NextResponse.json(
        { error: 'Invalid GST number. Please enter a valid 15-character Indian GSTIN (e.g., 24AGWPD0844K1Z7).' },
        { status: 400 }
      );
    }

    const normalizedGst = gstNumber && String(gstNumber).trim() ? String(gstNumber).trim().toUpperCase() : null;

    const vendor = await prisma.vendor.update({
      where: { id: Number(id) },
      data: {
        name,
        mobileNumber,
        address,
      },
    });

    await prisma.$executeRawUnsafe(
      `UPDATE "Vendor" SET "gst_number" = $1 WHERE "id" = $2`,
      normalizedGst,
      vendor.id
    );

    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'UPDATE_VENDOR_SUCCESS',
        meta: { vendorId: vendor.id, name },
      },
    });

    return NextResponse.json({ ...vendor, gstNumber: normalizedGst });
  } catch (error: any) {
    console.error('Update vendor error:', error);
    return NextResponse.json({ error: 'Failed to update vendor' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== Role.ADMIN) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Vendor ID is required' }, { status: 400 });
    }

    const vendorId = Number(id);

    // Safeguard: Verify no financial transactions exist for this vendor before deleting
    const [purchaseCount, paymentCount] = await Promise.all([
      prisma.purchase.count({ where: { vendorId } }),
      (prisma as any).vendorPayment?.count ? (prisma as any).vendorPayment.count({ where: { vendorId } }) : 0,
    ]);

    if (purchaseCount > 0 || paymentCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete vendor: Found ${purchaseCount} purchase records and ${paymentCount} payment vouchers linked to this vendor. Deleting this vendor would permanently destroy company procurement history.`,
        },
        { status: 400 }
      );
    }

    await prisma.vendor.delete({
      where: { id: vendorId },
    });

    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'DELETE_VENDOR_SUCCESS',
        meta: { vendorId: Number(id) },
      },
    });

    return NextResponse.json({ message: 'Vendor profile deleted successfully' });
  } catch (error: any) {
    console.error('Delete vendor error:', error);
    return NextResponse.json({ error: 'Failed to delete vendor' }, { status: 500 });
  }
}
