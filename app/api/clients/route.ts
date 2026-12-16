import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { isValidGstNumber, isValidIndianPhone, isValidIndianPincode, isValidPincodeForState, normalizeIndianState, toTitleCase } from '@/lib/formatters';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const clients = await prisma.client.findMany({
      orderBy: { name: 'asc' },
    });

    return NextResponse.json(clients);
  } catch (error: any) {
    console.error('Fetch clients error:', error);
    return NextResponse.json({ error: 'Failed to fetch clients' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { name, mobileNumber, address, state, pincode, gstNumber, maxDueDays } = await req.json();

    if (!name || !mobileNumber || !address || !state || !pincode) {
      return NextResponse.json(
        { error: 'Name, mobile number, address, state, and pincode are required' },
        { status: 400 }
      );
    }

    if (!isValidIndianPhone(String(mobileNumber))) {
      return NextResponse.json(
        { error: 'Invalid mobile number. Please enter a valid 10-digit Indian mobile number starting with 6-9.' },
        { status: 400 }
      );
    }

    if (!isValidIndianPincode(String(pincode))) {
      return NextResponse.json(
        { error: 'Invalid Indian pincode. Please enter a valid 6-digit pincode (e.g., 380009).' },
        { status: 400 }
      );
    }

    const normalizedState = normalizeIndianState(String(state));
    if (!isValidPincodeForState(String(pincode), normalizedState)) {
      return NextResponse.json(
        { error: `Pincode ${String(pincode).trim()} does not belong to ${normalizedState}. Please enter a valid pincode for the selected state.` },
        { status: 400 }
      );
    }

    if (gstNumber && String(gstNumber).trim() && !isValidGstNumber(String(gstNumber))) {
      return NextResponse.json(
        { error: 'Invalid GST number. Please enter a valid 15-character Indian GSTIN (e.g., 24AGWPD0844K1Z7).' },
        { status: 400 }
      );
    }

    const client = await prisma.client.create({
      data: {
        name: toTitleCase(String(name).trim()),
        mobileNumber: String(mobileNumber).trim(),
        address: toTitleCase(String(address).trim()),
        state: normalizedState,
        pincode: String(pincode).trim(),
        gstNumber: gstNumber && String(gstNumber).trim() ? String(gstNumber).trim().toUpperCase() : null,
        maxDueDays: maxDueDays ? Number(maxDueDays) : 30,
      },
    });

    // Create Audit Log
    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'CREATE_CLIENT_SUCCESS',
        meta: { clientId: client.id, name, mobileNumber },
      },
    });

    return NextResponse.json(client, { status: 201 });
  } catch (error: any) {
    console.error('Create client error:', error);
    return NextResponse.json({ error: 'Failed to create client' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { Role } = require('@prisma/client');
    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { id, name, mobileNumber, address, state, pincode, gstNumber, maxDueDays } = await req.json();

    if (!id || !name || !mobileNumber || !address || !state || !pincode) {
      return NextResponse.json({ error: 'All fields are required' }, { status: 400 });
    }

    if (!isValidIndianPhone(String(mobileNumber))) {
      return NextResponse.json(
        { error: 'Invalid mobile number. Please enter a valid 10-digit Indian mobile number starting with 6-9.' },
        { status: 400 }
      );
    }

    if (!isValidIndianPincode(String(pincode))) {
      return NextResponse.json(
        { error: 'Invalid Indian pincode. Please enter a valid 6-digit pincode (e.g., 380009).' },
        { status: 400 }
      );
    }

    const normalizedState = normalizeIndianState(String(state));
    if (!isValidPincodeForState(String(pincode), normalizedState)) {
      return NextResponse.json(
        { error: `Pincode ${String(pincode).trim()} does not belong to ${normalizedState}. Please enter a valid pincode for the selected state.` },
        { status: 400 }
      );
    }

    if (gstNumber && String(gstNumber).trim() && !isValidGstNumber(String(gstNumber))) {
      return NextResponse.json(
        { error: 'Invalid GST number. Please enter a valid 15-character Indian GSTIN (e.g., 24AGWPD0844K1Z7).' },
        { status: 400 }
      );
    }

    const client = await prisma.client.update({
      where: { id: Number(id) },
      data: {
        name: toTitleCase(String(name).trim()),
        mobileNumber: String(mobileNumber).trim(),
        address: toTitleCase(String(address).trim()),
        state: normalizedState,
        pincode: String(pincode).trim(),
        gstNumber: gstNumber && String(gstNumber).trim() ? String(gstNumber).trim().toUpperCase() : null,
        maxDueDays: Number(maxDueDays),
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'UPDATE_CLIENT_SUCCESS',
        meta: { clientId: client.id, name },
      },
    });

    return NextResponse.json(client);
  } catch (error: any) {
    console.error('Update client error:', error);
    return NextResponse.json({ error: 'Failed to update client' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { Role } = require('@prisma/client');
    if (currentUser.role !== Role.ADMIN) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Client ID is required' }, { status: 400 });
    }

    const clientId = Number(id);

    // Safeguard: Verify no financial transactions exist for this client before deleting
    const [salesCount, ledgerCount] = await Promise.all([
      prisma.sales.count({ where: { clientId } }),
      prisma.ledger.count({ where: { clientId } }),
    ]);

    if (salesCount > 0 || ledgerCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete client: Found ${salesCount} sales records and ${ledgerCount} ledger transactions linked to this client. Deleting this client would permanently destroy company accounting history.`,
        },
        { status: 400 }
      );
    }

    await prisma.client.delete({
      where: { id: clientId },
    });

    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'DELETE_CLIENT_SUCCESS',
        meta: { clientId: Number(id) },
      },
    });

    return NextResponse.json({ message: 'Client profile deleted successfully' });
  } catch (error: any) {
    console.error('Delete client error:', error);
    return NextResponse.json({ error: 'Failed to delete client' }, { status: 500 });
  }
}
