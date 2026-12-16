import { prisma } from '@/lib/prisma';

export async function syncClientPayments(targetClientId?: number) {
  try {
    const clients = targetClientId
      ? [{ id: Number(targetClientId) }]
      : await prisma.client.findMany({ select: { id: true } });

    for (const client of clients) {
      const pendingUpdates: { id: number; receivedAmount: number; isPaid: boolean }[] = [];

      for (const department of ['GST'] as const) {
        // 1. Fetch all sales for this client & department ordered by date ASC, id ASC
        const sales = await prisma.sales.findMany({
          where: {
            clientId: client.id,
            product: {
              productFrom: department,
            },
          },
          include: {
            product: true,
          },
          orderBy: [
            { date: 'asc' },
            { id: 'asc' },
          ],
        });

        if (sales.length === 0) continue;

        // Collect all bill numbers for this client & department sorted by length descending
        const billNumbers = Array.from(new Set(sales.map(s => s.billNumber).filter(Boolean)));
        const sortedBillNumbers = billNumbers.slice().sort((a, b) => b.length - a.length);

        // 2. Fetch all CREDIT ledgers (payments & manual credits) for this client & department
        const creditLedgers = await prisma.ledger.findMany({
          where: {
            clientId: client.id,
            type: 'CREDIT',
            department: department,
          },
          orderBy: [
            { date: 'asc' },
            { id: 'asc' },
          ],
        });

        if (creditLedgers.length === 0 && sales.every(s => s.receivedAmount === 0 && !s.isPaid)) {
          continue;
        }

        // Separate bill-specific credit ledgers vs general credit ledgers
        const billSpecificCredits = new Map<string, number>();
        let totalGeneralCredits = 0;

        for (const ledger of creditLedgers) {
          const summary = ledger.summary || '';
          let matchedBill: string | null = null;

          // Check if this credit ledger specifies a billNumber
          for (const bNum of sortedBillNumbers) {
            if (summary.includes(bNum)) {
              matchedBill = bNum;
              break;
            }
          }

          if (matchedBill) {
            billSpecificCredits.set(
              matchedBill,
              (billSpecificCredits.get(matchedBill) || 0) + (ledger.amount || 0)
            );
          } else {
            totalGeneralCredits += (ledger.amount || 0);
          }
        }

        // 3. Group sales by billNumber so multi-item bills receive payment consistently
        const billMap = new Map<string, typeof sales>();
        for (const sale of sales) {
          const isBulk = sale.billNumber?.startsWith('BULK');
          const key = (!isBulk && sale.billNumber) ? sale.billNumber : `SALE-${sale.id}`;
          if (!billMap.has(key)) {
            billMap.set(key, []);
          }
          billMap.get(key)!.push(sale);
        }

        // Pass 1: Allocate bill-specific credits & collect excess into general credits
        const billAllocations = new Map<string, number>();
        for (const [billNum, billSales] of billMap.entries()) {
          const billTotal = billSales.reduce((sum, s) => sum + (s.amount + s.extraCharges), 0);
          const specificCredit = billSpecificCredits.get(billNum) || 0;

          if (specificCredit >= billTotal && billTotal > 0) {
            billAllocations.set(billNum, billTotal);
            totalGeneralCredits += (specificCredit - billTotal);
          } else {
            billAllocations.set(billNum, specificCredit);
          }
        }

        // Pass 2: Allocate general credits in FIFO order to cover remaining dues
        for (const [billNum, billSales] of billMap.entries()) {
          const billTotal = billSales.reduce((sum, s) => sum + (s.amount + s.extraCharges), 0);
          let allocatedToBill = billAllocations.get(billNum) || 0;

          if (allocatedToBill < billTotal && totalGeneralCredits > 0) {
            const remainingNeeded = billTotal - allocatedToBill;
            if (totalGeneralCredits >= remainingNeeded) {
              allocatedToBill += remainingNeeded;
              totalGeneralCredits -= remainingNeeded;
            } else {
              allocatedToBill += totalGeneralCredits;
              totalGeneralCredits = 0;
            }
          }

          billAllocations.set(billNum, allocatedToBill);

          const billFullyPaid = allocatedToBill >= billTotal && billTotal > 0;

          // Distribute allocatedToBill across items in bill
          let remainingBillAlloc = allocatedToBill;
          for (let i = 0; i < billSales.length; i++) {
            const item = billSales[i];
            const itemTotal = item.amount + item.extraCharges;
            let itemReceived = 0;

            if (billFullyPaid) {
              itemReceived = itemTotal;
            } else if (remainingBillAlloc >= itemTotal) {
              itemReceived = itemTotal;
              remainingBillAlloc -= itemTotal;
            } else if (remainingBillAlloc > 0) {
              itemReceived = remainingBillAlloc;
              remainingBillAlloc = 0;
            } else {
              itemReceived = 0;
            }

            const itemIsPaid = billFullyPaid || (itemReceived >= itemTotal && itemTotal > 0);

            // Collect updates if changed
            if (item.receivedAmount !== itemReceived || item.isPaid !== itemIsPaid) {
              pendingUpdates.push({
                id: item.id,
                receivedAmount: itemReceived,
                isPaid: itemIsPaid,
              });
            }
          }
        }
      }

      // Batch execute all pending updates in a single transaction for maximum performance
      if (pendingUpdates.length > 0) {
        await prisma.$transaction(
          pendingUpdates.map((u) =>
            prisma.sales.update({
              where: { id: u.id },
              data: {
                receivedAmount: u.receivedAmount,
                isPaid: u.isPaid,
              },
            })
          )
        );
      }
    }
  } catch (error) {
    console.error('Error in syncClientPayments:', error);
  }
}
