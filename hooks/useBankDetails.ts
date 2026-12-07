import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

export interface BankDepartmentDetails {
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  accountName: string;
  upiId: string;
  qrPath: string;
}

export interface UniversalBankDetails {
  gst: BankDepartmentDetails;
  expense: BankDepartmentDetails;
}

export const DEFAULT_BANK_DETAILS: UniversalBankDetails = {
  gst: {
    bankName: 'IDBI Bank',
    accountNumber: '1089102000000213',
    ifscCode: 'IBKL0001089',
    accountName: 'Hetal Trading Co.',
    upiId: '1000240217000099.9428480067@idbi',
    qrPath: '/HT-QR.png',
  },
  expense: {
    bankName: 'IDBI Bank',
    accountNumber: '1089102000000213',
    ifscCode: 'IBKL0001089',
    accountName: 'Hetal Trading Co.',
    upiId: '1000240217000099.9428480067@idbi',
    qrPath: '/HT-QR.png',
  },
};

export function useBankDetails() {
  const queryClient = useQueryClient();

  const query = useQuery<UniversalBankDetails>({
    queryKey: ['bankDetails'],
    queryFn: async () => {
      const res = await axios.get('/api/settings/bank-details');
      return res.data;
    },
    staleTime: 1000 * 60 * 5, // 5 mins
  });

  const updateMutation = useMutation({
    mutationFn: async (newDetails: UniversalBankDetails) => {
      const res = await axios.put('/api/settings/bank-details', newDetails);
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['bankDetails'], data);
      queryClient.invalidateQueries({ queryKey: ['bankDetails'] });
    },
  });

  return {
    bankDetails: query.data || DEFAULT_BANK_DETAILS,
    isLoading: query.isLoading,
    updateBankDetails: updateMutation.mutateAsync,
    isUpdating: updateMutation.isPending,
  };
}
