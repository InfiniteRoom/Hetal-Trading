'use client';

import React, { useState, useEffect, Suspense, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import DashboardShell from '@/components/DashboardShell';
import InvoiceModal from './components/InvoiceModal';
import LedgerReportModal from './components/LedgerReportModal';
import SalesReturnModal from '@/components/SalesReturnModal';
import { useAppDialog } from '@/components/AppDialogProvider';
import LedgersTab from '@/app/admin/components/LedgersTab';
import { usePathname, useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import { formatCurrency, formatAmount, toTitleCase, sanitizeIndianPincode, isValidIndianPincode } from '@/lib/formatters';
import { exportCustomerDuesToExcel, exportProductsToExcel } from '@/lib/excelExport';
import { getTodayDateString, toYYYYMMDD, formatDate, formatDateShort } from '@/lib/dateUtils';
import {
  FiFileText,
  FiBox,
  FiUsers,
  FiPlus,
  FiEdit,
  FiTrash2,
  FiLoader,
  FiCheckCircle,
  FiTrendingUp,
  FiDollarSign,
  FiRefreshCw,
  FiShoppingBag,
  FiActivity,
  FiDownload,
  FiShare2,
  FiPrinter,
  FiCalendar,
  FiSearch,
  FiAlertCircle,
  FiCheck,
  FiInfo,
  FiX,
  FiUser,
  FiRotateCcw
} from 'react-icons/fi';

interface Product {
  id: number;
  name: string;
  hsnCode: string;
  purchasePrice: number;
  sellingPrice: number;
  gstRate: number;
  unit: string;
  productFrom: 'GST' | 'Expense';
  inventory: number;
}

interface Client {
  id: number;
  name: string;
  mobileNumber: string;
  address: string;
  state: string;
  pincode: string;
  maxDueDays: number;
}

interface BillingItem {
  id: string; // client-side temp UUID/key
  productId: string;
  quantity: number;
  sellingPrice?: number;
  extraCharges: number;
  amount: number; // custom editable sale amount
  discount: number;
  discountPercent?: number;
}

function AccountantDashboard() {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const router = useRouter();
  const { showConfirm, showAlert } = useAppDialog();

  // Tab from URL path (default is 'dashboard')
  const activeTab = useMemo(() => {
    const parts = pathname.split('/').filter(Boolean);
    return (parts[1] as 'dashboard' | 'daily-entry' | 'bills' | 'clients' | 'products' | 'ledgers') || 'dashboard';
  }, [pathname]);
  
  const [billingDept, setBillingDept] = useState<'GST' | 'Expense'>('GST');
  const [selectedDate, setSelectedDate] = useState(() => getTodayDateString());
  
  // Daily Entry & Edit Sale States
  const [isDailyEntryModalOpen, setIsDailyEntryModalOpen] = useState(false);
  const [isEditSaleModalOpen, setIsEditSaleModalOpen] = useState(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [editingBulkBillNumber, setEditingBulkBillNumber] = useState<string | null>(null);
  const [editingBulkSaleId, setEditingBulkSaleId] = useState<number | null>(null);
  const [bulkForm, setBulkForm] = useState({
    clientId: '',
    month: new Date().toISOString().slice(0, 7),
    totalAmount: '',
    receivedAmount: '',
    department: 'GST' as 'GST' | 'Expense',
  });
  const [bulkClientSearch, setBulkClientSearch] = useState('');
  const [isBulkClientDropdownOpen, setIsBulkClientDropdownOpen] = useState(false);
  const [bulkFormError, setBulkFormError] = useState('');
  const [editingSale, setEditingSale] = useState<any | null>(null);
  const [editingBillNumber, setEditingBillNumber] = useState<string | null>(null);
  const [editSaleForm, setEditSaleForm] = useState({
    date: '',
    billNumber: '',
    productId: '',
    clientId: '',
    quantity: 1,
    amount: 0,
    extraCharges: 0,
    isPaid: false,
  });
  const [editSaleError, setEditSaleError] = useState('');
  const [editSaleProductSearch, setEditSaleProductSearch] = useState('');
  const [isEditSaleProductDropdownOpen, setIsEditSaleProductDropdownOpen] = useState(false);
  const [editSaleClientSearch, setEditSaleClientSearch] = useState('');
  const [isEditSaleClientDropdownOpen, setIsEditSaleClientDropdownOpen] = useState(false);
  const [isLedgerReportModalOpen, setIsLedgerReportModalOpen] = useState(false);
  const [billingClientId, setBillingClientId] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [billExtraCharges, setBillExtraCharges] = useState(0);
  const [billExtraGstRate, setBillExtraGstRate] = useState<number>(18);
  const [billingItems, setBillingItems] = useState<BillingItem[]>([
    { id: '1', productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0 }
  ]);
  const [billingError, setBillingError] = useState('');
  const [invoiceSales, setInvoiceSales] = useState<any[] | null>(null);
  
  // Custom Searchable Product dropdown states
  const [activeProductDropdownRowId, setActiveProductDropdownRowId] = useState<string | null>(null);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; width: number; openUp?: boolean; maxHeight?: number; rectTop?: number } | null>(null);
  const [productSearchTerms, setProductSearchTerms] = useState<Record<string, string>>({});

  const calculateDropdownPos = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const modalContainer = el.closest('form') || el.closest('.max-w-7xl') || el.closest('.max-w-6xl') || el.closest('.rounded-2xl') || el.closest('.shadow-2xl');
    const modalRect = modalContainer ? modalContainer.getBoundingClientRect() : null;

    const maxFormBottom = modalRect ? Math.min(window.innerHeight - 8, modalRect.bottom) : window.innerHeight - 8;
    const maxFormTop = modalRect ? Math.max(8, modalRect.top) : 8;

    const availableBelow = maxFormBottom - rect.bottom - 6;
    const availableAbove = rect.top - maxFormTop - 6;

    const openUp = availableBelow < 110 && availableAbove > availableBelow;

    const maxHeight = openUp
      ? Math.max(50, Math.min(160, availableAbove))
      : Math.max(50, Math.min(160, availableBelow));

    return {
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 320),
      openUp,
      maxHeight,
      rectTop: rect.top,
    };
  };

interface GroupedSale {
  billNumber: string;
  originalBillNumber?: string;
  date: string;
  client: any;
  clientId: number;
  items: any[];
  totalQuantity: number;
  totalBaseAmount: number;
  totalRawTotal: number;
  totalDiscount: number;
  totalDiscountedAmount: number;
  totalExtraCharges: number;
  totalPrice: number;
  isPaid: boolean;
  createdAt?: string;
  isReturn?: boolean;
  returnId?: number;
}

  const [billSearchQuery, setBillSearchQuery] = useState('');
  const [billClientFilter, setBillClientFilter] = useState('');
  const [billStatusFilter, setBillStatusFilter] = useState('ALL'); // ALL, PAID, DUE
  const [ledgerDeptTab, setLedgerDeptTab] = useState<'ALL' | 'GST' | 'Expense'>('ALL');
  const [salesSearchQuery, setSalesSearchQuery] = useState('');
  const [salesDeptTab, setSalesDeptTab] = useState<'ALL' | 'GST' | 'Expense'>('ALL');
  const [salesTypeFilter, setSalesTypeFilter] = useState<'ALL' | 'SALES' | 'RETURNS'>('ALL');
  const [isSalesReturnModalOpen, setIsSalesReturnModalOpen] = useState(false);
  const [salesMonthFilter, setSalesMonthFilter] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [selectedClientForBills, setSelectedClientForBills] = useState<Client | null>(null);
  const [checkedInvoices, setCheckedInvoices] = useState<Record<string, boolean>>({});

  // Product Modals
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productForm, setProductForm] = useState<{
    name: string;
    hsnCode: string;
    purchasePrice: number | string;
    sellingPrice: number | string;
    gstRate: number;
    unit: string;
    productFrom: 'GST' | 'Expense';
    inventory: number | string;
  }>({
    name: '',
    hsnCode: '',
    purchasePrice: '',
    sellingPrice: '',
    gstRate: 18,
    unit: 'mtr',
    productFrom: 'GST',
    inventory: ''
  });
  const [productError, setProductError] = useState('');

  // Client Modals
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [clientForm, setClientForm] = useState({
    name: '',
    mobileNumber: '',
    address: '',
    state: '',
    pincode: '',
    maxDueDays: 30
  });
  const [clientError, setClientError] = useState('');

  // Payment recording modal
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    paymentType: 'Cash' as 'Cash' | 'Bank Transfer' | 'UPI',
    department: 'GST' as 'GST' | 'Expense',
    date: getTodayDateString(),
    summary: '',
    targetBillNumber: '',
  });
  const [paymentError, setPaymentError] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState('');

  // Edit Payment Log state
  const [editingPayment, setEditingPayment] = useState<any | null>(null);
  const [editPaymentForm, setEditPaymentForm] = useState({
    id: 0,
    amount: '',
    date: '',
    summary: '',
    department: 'GST' as 'GST' | 'Expense',
  });
  const [isSubmittingEditPayment, setIsSubmittingEditPayment] = useState(false);

  const handleSaveEditPayment = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editPaymentForm.id || !editPaymentForm.amount || Number(editPaymentForm.amount) <= 0) {
      await showAlert({ title: 'Invalid Amount', message: "Please enter a valid positive payment amount.", variant: 'warning' });
      return;
    }
    setIsSubmittingEditPayment(true);
    try {
      await axios.put('/api/ledgers', {
        id: editPaymentForm.id,
        amount: Number(editPaymentForm.amount),
        date: editPaymentForm.date,
        summary: editPaymentForm.summary,
        department: editPaymentForm.department,
      });
      queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['ledgers'] });
      setEditingPayment(null);
    } catch (err: any) {
      console.error("Failed to edit payment log", err);
      await showAlert({ title: 'Update Failed', message: err.response?.data?.error || err.message || "Failed to update payment log.", variant: 'error' });
    } finally {
      setIsSubmittingEditPayment(false);
    }
  };

  const handleDeletePaymentLog = async (item: any) => {
    const confirmed = await showConfirm({
      title: 'Delete Payment Log',
      message: `Are you sure you want to delete payment log #PAY-${item.id} of ₹${item.amount}? All related bill balances will be recalculated automatically.`,
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (!confirmed) {
      return;
    }
    try {
      await axios.delete(`/api/ledgers?id=${item.id}`);
      queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['ledgers'] });
    } catch (err: any) {
      console.error("Failed to delete payment log", err);
      await showAlert({ title: 'Delete Failed', message: err.response?.data?.error || err.message || "Failed to delete payment log.", variant: 'error' });
    }
  };

  // Fetch Products
  const { data: products, isLoading: productsLoading } = useQuery<Product[]>({
    queryKey: ['products'],
    queryFn: async () => {
      const res = await axios.get('/api/products');
      return res.data;
    },
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });

  // Fetch Clients
  const { data: clients, isLoading: clientsLoading } = useQuery<Client[]>({
    queryKey: ['clients'],
    queryFn: async () => {
      const res = await axios.get('/api/clients');
      return res.data;
    },
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });

  // Fetch Sales (Recent History)
  const { data: salesHistory, isLoading: salesLoading } = useQuery<any[]>({
    queryKey: ['sales-history'],
    queryFn: async () => {
      const res = await axios.get('/api/sales');
      return res.data;
    },
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });

  // Fetch client specific ledgers
  const { data: clientLedgers = [], isLoading: ledgersLoading } = useQuery<any[]>({
    queryKey: ['client-ledgers', selectedClientForBills?.id],
    queryFn: async () => {
      if (!selectedClientForBills) return [];
      const res = await axios.get(`/api/ledgers?clientId=${selectedClientForBills.id}`);
      return res.data;
    },
    enabled: !!selectedClientForBills,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });

  // Fetch Sales Returns
  const { data: salesReturnsList = [], isLoading: returnsLoading } = useQuery<any[]>({
    queryKey: ['sales-returns'],
    queryFn: async () => {
      const res = await axios.get('/api/sales/returns');
      return res.data;
    },
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });

  const deleteSalesReturnMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await axios.delete(`/api/sales/returns?id=${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales-returns'] });
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
      queryClient.invalidateQueries({ queryKey: ['ledgers'] });
    },
    onError: (err: any) => {
      void showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Failed to delete sales return', variant: 'error' });
    },
  });

  // Filter products by currently selected department and sort A-Z then hsnCode ascending
  const filteredProducts = useMemo(() => {
    return (products?.filter((p) => p.productFrom === billingDept) || []).sort((a, b) => {
      const nameComp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      if (nameComp !== 0) return nameComp;
      return a.hsnCode.localeCompare(b.hsnCode, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [products, billingDept]);

  // Metrics calculation for cards (Dashboard)
  const dashboardMetrics = useMemo(() => {
    const salesHistoryList = salesHistory || [];
    const totalClients = clients?.length || 0;
    const totalProducts = products?.length || 0;

    const currentMonth = new Date().getMonth();
    const currentYear = new Date().getFullYear();
    const monthlySales = salesHistoryList.filter((s) => {
      const d = new Date(s.date);
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    });

    const totalSaleOfMonth = Math.round(monthlySales.reduce((sum, s) => sum + s.amount + s.extraCharges, 0));
    const totalMonthRevenue = Math.round(monthlySales.reduce((sum, s) => sum + (s.isPaid ? (s.amount + s.extraCharges) : (s.receivedAmount || 0)), 0));
    const totalDuePaymentOfMonth = Math.round(monthlySales.filter((s) => !s.isPaid).reduce((sum, s) => sum + (s.amount + s.extraCharges - (s.receivedAmount || 0)), 0));
    const totalDuePayment = Math.round(salesHistoryList.filter((s) => !s.isPaid).reduce((sum, s) => sum + (s.amount + s.extraCharges - (s.receivedAmount || 0)), 0));

    const monthlyProfit = monthlySales.reduce((sum, s) => {
      const costPrice = s.product ? s.product.purchasePrice : 0;
      return sum + ((s.amount + s.extraCharges) - (s.quantity * costPrice));
    }, 0);

    const totalProfitAllTime = salesHistoryList.reduce((sum, s) => {
      const costPrice = s.product ? s.product.purchasePrice : 0;
      return sum + ((s.amount + s.extraCharges) - (s.quantity * costPrice));
    }, 0);

    return {
      salesHistoryList,
      totalClients,
      totalProducts,
      totalSaleOfMonth,
      totalMonthRevenue,
      totalDuePaymentOfMonth,
      totalDuePayment,
      monthlyProfit,
      totalProfitAllTime,
    };
  }, [salesHistory, clients, products]);

  const {
    salesHistoryList,
    totalClients,
    totalProducts,
    totalSaleOfMonth,
    totalMonthRevenue,
    totalDuePaymentOfMonth,
    totalDuePayment,
    monthlyProfit,
    totalProfitAllTime,
  } = dashboardMetrics;

  // Mutations
  const createProductMutation = useMutation({
    mutationFn: async (data: typeof productForm) => {
      const res = await axios.post('/api/products', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setIsProductModalOpen(false);
      setProductForm({
        name: '',
        hsnCode: '',
        purchasePrice: 0,
        sellingPrice: 0,
        gstRate: 18,
        unit: 'mtr',
        productFrom: 'GST',
        inventory: 0
      });
      setProductError('');
    },
    onError: (err: any) => {
      setProductError(err.response?.data?.error || 'Failed to add product');
    }
  });

  const updateProductMutation = useMutation({
    mutationFn: async (data: Product) => {
      const res = await axios.put('/api/products', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setIsProductModalOpen(false);
      setEditingProduct(null);
      setProductError('');
    },
    onError: (err: any) => {
      setProductError(err.response?.data?.error || 'Failed to update product');
    }
  });

  const createClientMutation = useMutation({
    mutationFn: async (data: typeof clientForm) => {
      const res = await axios.post('/api/clients', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setIsClientModalOpen(false);
      setClientForm({
        name: '',
        mobileNumber: '',
        address: '',
        state: '',
        pincode: '',
        maxDueDays: 30
      });
      setClientError('');
    },
    onError: (err: any) => {
      setClientError(err.response?.data?.error || 'Failed to add customer');
    }
  });

  // Toggle sale isPaid status PUT request
  const togglePaymentMutation = useMutation({
    mutationFn: async ({ saleId, isPaid }: { saleId: number; isPaid: boolean }) => {
      const res = await axios.put('/api/sales', { saleId, isPaid });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
      queryClient.invalidateQueries({ queryKey: ['ledgers'] });
    }
  });

  // Record payment received mutation
  const recordPaymentMutation = useMutation({
    mutationFn: async (data: { clientId: number; amount: number; date: string; summary: string; department: string; targetBillNumber?: string }) => {
      const res = await axios.post('/api/clients/payment', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
      queryClient.invalidateQueries({ queryKey: ['ledgers'] });
      setPaymentSuccess('Payment recorded and allocated successfully!');
      setPaymentForm({
        amount: '',
        paymentType: 'Cash',
        department: ledgerDeptTab !== 'ALL' ? (ledgerDeptTab as 'GST' | 'Expense') : 'GST',
        date: getTodayDateString(),
        summary: '',
        targetBillNumber: '',
      });
      setPaymentError('');
      setTimeout(() => {
        setPaymentSuccess('');
        setIsPaymentModalOpen(false);
      }, 2000);
    },
    onError: (err: any) => {
      setPaymentError(err.response?.data?.error || 'Failed to record payment');
    },
  });

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClientForBills) return;
    const amountVal = Number(paymentForm.amount);
    if (isNaN(amountVal) || amountVal <= 0) {
      setPaymentError('Enter a valid amount greater than ₹0');
      return;
    }
    const finalSummary = paymentForm.summary.trim()
      ? `[${paymentForm.paymentType}] ${paymentForm.summary.trim()}`
      : `[${paymentForm.paymentType}]`;

    recordPaymentMutation.mutate({
      clientId: selectedClientForBills.id,
      amount: Math.round(amountVal),
      date: paymentForm.date,
      department: paymentForm.department,
      summary: finalSummary,
      targetBillNumber: paymentForm.targetBillNumber,
    });
  };

  // Bulk Monthly Entry Mutation
  const bulkEntryMutation = useMutation({
    mutationFn: async (data: typeof bulkForm) => {
      if (editingBulkBillNumber || editingBulkSaleId) {
        const res = await axios.put('/api/sales/bulk', {
          saleId: editingBulkSaleId,
          originalBillNumber: editingBulkBillNumber,
          ...data,
        });
        return res.data;
      } else {
        const res = await axios.post('/api/sales/bulk', data);
        return res.data;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
      queryClient.invalidateQueries({ queryKey: ['ledgers'] });
      setIsBulkModalOpen(false);
      setEditingBulkBillNumber(null);
      setEditingBulkSaleId(null);
      setBulkForm({
        clientId: '',
        month: new Date().toISOString().slice(0, 7),
        totalAmount: '',
        receivedAmount: '',
        department: 'GST',
      });
      setBulkClientSearch('');
      setBulkFormError('');
    },
    onError: (err: any) => {
      setBulkFormError(err.response?.data?.error || (editingBulkBillNumber ? 'Failed to update bulk entry' : 'Failed to record bulk entry'));
    }
  });

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBulkFormError('');
    if (!bulkForm.clientId || !bulkForm.month || !bulkForm.totalAmount || !bulkForm.department) {
      setBulkFormError('Please complete all required fields.');
      return;
    }
    if (Number(bulkForm.totalAmount) <= 0) {
      setBulkFormError('Total monthly amount must be greater than 0.');
      return;
    }
    bulkEntryMutation.mutate(bulkForm);
  };

  // Update Sale Mutation
  const updateSaleMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await axios.put('/api/sales', { ...data, isFullEdit: true });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setIsEditSaleModalOpen(false);
      setEditingSale(null);
      setEditSaleError('');
    },
    onError: (err: any) => {
      setEditSaleError(err.response?.data?.error || 'Failed to update sales record');
    }
  });

  const updateBatchSaleMutation = useMutation({
    mutationFn: async (data: { isBatchEdit: boolean; originalBillNumber: string; billNumber: string; clientId: string; items: any[]; date: string }) => {
      const res = await axios.put('/api/sales', data);
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
      setBillingItems([{ id: '1', productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0 }]);
      setBillingClientId('');
      setBillExtraCharges(0);
      setBillingError('');
      setBillNumber('');
      setEditingBillNumber(null);
      setIsDailyEntryModalOpen(false);
    },
    onError: (err: any) => {
      setBillingError(err.response?.data?.error || 'Failed to update sale entry');
    }
  });

  const deleteSaleMutation = useMutation({
    mutationFn: async (payload: { saleId?: number; billNumber?: string }) => {
      let url = '/api/sales?';
      if (payload.billNumber) {
        url += `billNumber=${encodeURIComponent(payload.billNumber)}`;
      } else if (payload.saleId) {
        url += `saleId=${payload.saleId}`;
      }
      const res = await axios.delete(url);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
      queryClient.invalidateQueries({ queryKey: ['ledgers'] });
    },
    onError: (err: any) => {
      void showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Failed to delete sales record', variant: 'error' });
    }
  });

  const handleDeleteGroupedSale = async (group: any) => {
    const isMulti = group.items.length > 1;
    const msg = isMulti
      ? `Are you sure you want to delete Bill #${group.billNumber} containing ${group.items.length} product items? Product stock will be restored.`
      : `Are you sure you want to delete this sale entry permanently? Stock will be restored.`;

    const confirmed = await showConfirm({
      title: isMulti ? `Delete Bill #${group.billNumber}` : 'Delete Sale Entry',
      message: msg,
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (confirmed) {
      if (group.billNumber && !group.billNumber.startsWith('BULK')) {
        deleteSaleMutation.mutate({ billNumber: group.billNumber });
      } else {
        deleteSaleMutation.mutate({ saleId: group.items[0].id });
      }
    }
  };

  const openEditSale = (saleOrGroup: any) => {
    const isBulk =
      saleOrGroup.billNumber?.startsWith('BULK') ||
      saleOrGroup.items?.some((i: any) => i.billNumber?.startsWith('BULK') || (i.product?.name || '').toLowerCase().includes('bulk')) ||
      (saleOrGroup.product?.name || '').toLowerCase().includes('bulk');

    const targetBillNumber = saleOrGroup.billNumber || saleOrGroup.items?.[0]?.billNumber;

    if (isBulk) {
      const itemsList = saleOrGroup.items && saleOrGroup.items.length > 0 ? saleOrGroup.items : [saleOrGroup];
      const mainSale = itemsList[0] || saleOrGroup;

      const clientId = mainSale.clientId || saleOrGroup.clientId || (saleOrGroup.client ? saleOrGroup.client.id : '');
      const client = (clients || []).find((c: any) => c.id === Number(clientId)) || saleOrGroup.client;

      let monthStr = new Date().toISOString().slice(0, 7);
      if (mainSale.date) {
        monthStr = toYYYYMMDD(mainSale.date).slice(0, 7);
      } else if (targetBillNumber) {
        const match = targetBillNumber.match(/BULK-(\d{4})(\d{2})/);
        if (match) {
          monthStr = `${match[1]}-${match[2]}`;
        }
      }

      let dept: 'GST' | 'Expense' = 'GST';
      if (mainSale.product?.productFrom) {
        dept = mainSale.product.productFrom as 'GST' | 'Expense';
      } else if (targetBillNumber?.includes('Expense')) {
        dept = 'Expense';
      } else if (targetBillNumber?.includes('GST')) {
        dept = 'GST';
      }

      let totAmount = 0;
      if (saleOrGroup.totalPrice !== undefined && saleOrGroup.totalPrice > 0) {
        totAmount = saleOrGroup.totalPrice;
      } else if (saleOrGroup.totalDiscountedAmount !== undefined && saleOrGroup.totalDiscountedAmount > 0) {
        totAmount = saleOrGroup.totalDiscountedAmount;
      } else if (mainSale.amount !== undefined && mainSale.amount > 0) {
        totAmount = mainSale.amount;
      }

      if (!totAmount || totAmount === 0) {
        totAmount = itemsList.reduce((acc: number, item: any) => acc + (item.amount || 0), 0);
      }

      let recAmount = 0;
      if (mainSale.receivedAmount !== undefined) {
        recAmount = mainSale.receivedAmount;
      }

      setEditingBulkBillNumber(targetBillNumber || null);
      setEditingBulkSaleId(mainSale.id || null);
      setBulkForm({
        clientId: clientId ? clientId.toString() : '',
        month: monthStr,
        totalAmount: totAmount ? totAmount.toString() : '',
        receivedAmount: recAmount ? recAmount.toString() : '',
        department: dept,
      });
      setBulkClientSearch(client?.name || '');
      setBulkFormError('');
      setIsBulkModalOpen(true);
      return;
    }

    let itemsList: any[] = [];
    if (saleOrGroup.items && saleOrGroup.items.length > 0) {
      itemsList = saleOrGroup.items;
    } else if (targetBillNumber) {
      itemsList = salesHistoryList.filter((s: any) => s.billNumber === targetBillNumber);
    } else {
      itemsList = [saleOrGroup];
    }

    const mainSale = itemsList[0] || saleOrGroup;
    if (!mainSale) return;

    setEditingBillNumber(targetBillNumber || `SALE-${mainSale.id}`);
    setBillNumber(targetBillNumber || `SALE-${mainSale.id}`);
    setBillingClientId(mainSale.clientId.toString());
    if (mainSale.date) {
      setSelectedDate(toYYYYMMDD(mainSale.date));
    }
    if (mainSale.product?.productFrom) {
      setBillingDept(mainSale.product.productFrom as 'GST' | 'Expense');
    }

    const formattedItems = itemsList.map((s: any, idx: number) => {
      const prod = s.product || products?.find((p) => p.id === s.productId);
      const isBulkProd = s.billNumber?.startsWith('BULK') || (prod?.name || '').toLowerCase().includes('bulk');
      const gstRate = prod?.productFrom === 'Expense' ? 0 : (prod ? (prod.gstRate ?? 18) : 18);
      let sellingPrice = prod ? (prod.sellingPrice || prod.purchasePrice || 0) : 0;

      if ((isBulkProd || sellingPrice === 0) && s.amount > 0) {
        sellingPrice = (s.amount / (1 + gstRate / 100)) / (s.quantity || 1);
      }

      const baseAmount = sellingPrice * s.quantity;
      const rawTotal = baseAmount + baseAmount * (gstRate / 100);
      const discAmount = Math.max(0, rawTotal - s.amount);
      const discPercent = rawTotal > 0 ? (discAmount / rawTotal) * 100 : 0;

      return {
        id: (idx + 1).toString(),
        productId: s.productId.toString(),
        quantity: s.quantity,
        sellingPrice,
        extraCharges: s.extraCharges || 0,
        amount: s.amount,
        discount: discAmount,
        discountPercent: discPercent,
      };
    });

    setBillingItems(formattedItems.length > 0 ? formattedItems : [{ id: '1', productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0 }]);
    setBillExtraCharges(mainSale.extraCharges || 0);
    setBillingError('');
    setIsDailyEntryModalOpen(true);
  };

  const handleEditSaleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setEditSaleError('');
    if (!editSaleForm.productId || !editSaleForm.clientId || !editSaleForm.billNumber || !editSaleForm.date) {
      setEditSaleError('Please verify all fields are completed.');
      return;
    }
    if (editSaleForm.quantity <= 0) {
      setEditSaleError('Quantity must be greater than 0.');
      return;
    }
    updateSaleMutation.mutate({
      saleId: editingSale.id,
      ...editSaleForm
    });
  };

  const generateBillMutation = useMutation({
    mutationFn: async (data: { billNumber: string; clientId: string; items: any[]; date: string }) => {
      const res = await axios.post('/api/sales', data);
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setInvoiceSales(data); // Open invoice modal
      setBillingItems([{ id: '1', productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0 }]);
      setBillingClientId('');
      setBillExtraCharges(0);
      setBillingError('');
      setBillNumber(''); // Reset to empty
      setIsDailyEntryModalOpen(false); // Close the popup modal
    },
    onError: (err: any) => {
      setBillingError(err.response?.data?.error || 'Failed to process transaction');
    }
  });

  // Daily entry row manipulators
  const handleAddRow = () => {
    const newId = (billingItems.length + 1).toString();
    setBillingItems([
      ...billingItems,
      { id: newId, productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0, discountPercent: 0 }
    ]);
  };

  const handleRemoveRow = (rowId: string) => {
    if (billingItems.length === 1) return;
    setBillingItems(billingItems.filter((item) => item.id !== rowId));
  };

  const handleRowChange = (rowId: string, field: keyof BillingItem, value: any) => {
    setBillingItems(
      billingItems.map((item) => {
        if (item.id === rowId) {
          const updatedItem = { ...item, [field]: value };
          
          if (field === 'productId') {
            const prod = products?.find((p) => p.id === Number(value));
            if (prod) {
              const price = prod.sellingPrice || prod.purchasePrice || 0;
              updatedItem.sellingPrice = price;
              updatedItem.amount = item.quantity * price;
            }
          }
          if (field === 'sellingPrice') {
            const price = Number(value);
            updatedItem.sellingPrice = price;
            updatedItem.amount = item.quantity * price;
          }
          if (field === 'quantity') {
            const qty = Number(value);
            const prod = products?.find((p) => p.id === Number(item.productId));
            const price = item.sellingPrice !== undefined ? Number(item.sellingPrice) : (prod ? (prod.sellingPrice || prod.purchasePrice || 0) : 0);
            updatedItem.amount = qty * price;
          }
          return updatedItem;
        }
        return item;
      })
    );
  };

  const handleBillingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBillingError('');

    if (!billingClientId) {
      setBillingError('Please select a client for billing.');
      return;
    }
    if (!billNumber) {
      setBillingError('Bill number is required.');
      return;
    }
    if (!selectedDate) {
      setBillingError('Date is required.');
      return;
    }

    // Validate entries
    for (const item of billingItems) {
      if (!item.productId) {
        setBillingError('Please select a product for all rows.');
        return;
      }
      if (item.quantity <= 0) {
        setBillingError('Quantity must be greater than 0.');
        return;
      }
      const product = products?.find((p) => p.id === Number(item.productId));
      if (product && product.inventory < item.quantity) {
        setBillingError(`Insufficient inventory for ${product.name}. Available: ${product.inventory}`);
        return;
      }
    }

    const extraBase = Number(billExtraCharges) || 0;
    const extraGstRate = billingDept === 'Expense' ? 0 : (Number(billExtraGstRate) || 0);
    const extraGstAmount = extraBase * (extraGstRate / 100);
    const totalExtraWithGst = extraBase + extraGstAmount;

    const payload = {
      billNumber,
      clientId: billingClientId,
      date: selectedDate,
      items: billingItems.map((item, idx) => {
        const prod = products?.find((p) => p.id === Number(item.productId));
        const price = item.sellingPrice !== undefined ? Number(item.sellingPrice) : (prod ? (prod.sellingPrice || prod.purchasePrice || 0) : 0);
        const baseAmount = price * item.quantity;
        const gstRate = (billingDept === 'Expense' || prod?.productFrom === 'Expense') ? 0 : (prod ? (prod.gstRate ?? 18) : 18);
        const raw = baseAmount + baseAmount * (gstRate / 100);
        const discPercent = item.discountPercent !== undefined ? Number(item.discountPercent) : (item.discount ? (raw > 0 ? (item.discount / raw) * 100 : 0) : 0);
        const discAmount = raw * (discPercent / 100);
        const discounted = Math.max(0, raw - discAmount);
        return {
          id: item.id,
          productId: item.productId,
          quantity: item.quantity,
          amount: discounted,
          extraCharges: idx === 0 ? totalExtraWithGst : 0,
          discount: discAmount
        };
      })
    };

    if (editingBillNumber) {
      updateBatchSaleMutation.mutate({
        isBatchEdit: true,
        originalBillNumber: editingBillNumber,
        ...payload,
      });
    } else {
      generateBillMutation.mutate(payload);
    }
  };

  const getBillingTotals = () => {
    const sub = billingItems.reduce((acc, curr) => {
      const prod = products?.find((p) => p.id === Number(curr.productId));
      const price = curr.sellingPrice !== undefined ? Number(curr.sellingPrice) : (prod ? (prod.sellingPrice || prod.purchasePrice || 0) : 0);
      const baseAmount = price * curr.quantity;
      const gstRate = (billingDept === 'Expense' || prod?.productFrom === 'Expense') ? 0 : (prod ? (prod.gstRate ?? 18) : 18);
      const raw = baseAmount + baseAmount * (gstRate / 100);
      const discPercent = curr.discountPercent !== undefined ? Number(curr.discountPercent) : (curr.discount ? (raw > 0 ? (curr.discount / raw) * 100 : 0) : 0);
      const discAmount = raw * (discPercent / 100);
      return acc + Math.max(0, raw - discAmount);
    }, 0);
    const extraBase = Number(billExtraCharges) || 0;
    const extraGstRate = billingDept === 'Expense' ? 0 : (Number(billExtraGstRate) || 0);
    const extraGstAmount = extraBase * (extraGstRate / 100);
    const extraTotal = extraBase + extraGstAmount;
    return {
      sub,
      extraBase,
      extraGstRate,
      extraGstAmount,
      extra: extraTotal,
      grand: Math.round(sub + extraTotal)
    };
  };

  const totals = getBillingTotals();

  // Excel Exporter
  const exportToExcel = () => {
    const exportData = filteredSales.map((s) => {
      const days = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
      return {
        'Bill Number': s.billNumber,
        'Date': formatDate(s.date),
        'Customer Name': s.client.name,
        'Mobile Number': s.client.mobileNumber,
        'Product': s.product.name,
        'HSN Code': s.product.hsn_code || '',
        'Company': s.product.productFrom,
        'Quantity': s.quantity,
        'Unit': s.product.unit,
        'Amount (₹)': s.amount,
        'Extra Charges (₹)': s.extraCharges,
        'Total Invoice (₹)': s.amount + s.extraCharges,
        'Days Outstanding': days,
        'Allowed Term (Days)': s.client.maxDueDays,
        'Payment Status': s.isPaid ? 'PAID' : 'DUE'
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Bills ledger');
    XLSX.writeFile(workbook, `Hetal_Trading_Co_Invoices_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // WhatsApp Share formatter
  const shareWhatsApp = (sale: any) => {
    const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(sale.date).getTime()) / (1000 * 60 * 60 * 24)));
    const limitDays = sale.client?.maxDueDays || selectedClientForBills?.maxDueDays || 30;
    const days = sale.isPaid ? 0 : Math.max(0, totalDays - limitDays);
    const statusText = sale.isPaid ? '✅ PAID' : `❌ OUTSTANDING DUE (${days} days overdue)`;
    const isExpense = sale.product?.productFrom === 'Expense';
    const text = 
      (isExpense ? `*Expense Bill*\n` : `*Hetal Trading Co. Invoice*\n`) +
      `--------------------------------\n` +
      `*Bill Number:* ${sale.billNumber}\n` +
      `*Date:* ${formatDate(sale.date)}\n` +
      `*Customer:* ${sale.client.name}\n` +
      `*Mobile:* ${sale.client.mobileNumber}\n` +
      `*Product:* ${sale.product.name} (${sale.product.productFrom})\n` +
      `*Quantity:* ${sale.quantity} ${sale.product.unit}(s)\n` +
      `*Subtotal:* ₹${sale.amount.toFixed(2)}\n` +
      `*Extra Charges:* ₹${sale.extraCharges.toFixed(2)}\n` +
      `*Grand Total:* ₹${(sale.amount + sale.extraCharges).toFixed(2)}\n` +
      `*Payment Status:* ${statusText}\n` +
      `--------------------------------\n` +
      `Thank you for doing business with us!`;
    window.open(`https://api.whatsapp.com/send?phone=91${sale.client.mobileNumber}&text=${encodeURIComponent(text)}`, '_blank');
  };

  // WhatsApp Share formatter
  const shareWhatsAppLedger = () => {
    if (!selectedClientForBills) return;

    const clientSales = clientInvoices;
    const creditLedgersFiltered = clientLedgers.filter(
      (l: any) => l.type === 'CREDIT' && (ledgerDeptTab === 'ALL' || l.department === ledgerDeptTab)
    );
    const totalInvoiced = clientSales.reduce((sum: number, s: any) => sum + (s.amount + s.extraCharges), 0);
    const totalReceivedFromLedgers = creditLedgersFiltered.reduce((sum: number, l: any) => sum + (l.amount || 0), 0);
    const totalReceivedFromSales = clientSales.reduce((sum: number, s: any) => sum + (s.isPaid ? (s.amount + s.extraCharges) : (s.receivedAmount || 0)), 0);
    const totalReceived = Math.max(totalReceivedFromLedgers, totalReceivedFromSales);
    const accountSummaryDue = Math.max(0, totalInvoiced - totalReceived);

    // Get up to 5 most recent unpaid bills for the summary
    const recentUnpaid = clientSales
      .filter(s => !s.isPaid)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5);

    let statementText = '';
    if (recentUnpaid.length > 0) {
      statementText = `*Recent Outstanding Bills:*\n`;
      recentUnpaid.forEach((s) => {
        const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
        const limitDays = selectedClientForBills?.maxDueDays || s.client?.maxDueDays || 30;
        const days = Math.max(0, totalDays - limitDays);
        const effectiveReceived = s.receivedAmount || 0;
        const totalDebit = s.amount + s.extraCharges;
        const outstanding = Math.max(0, totalDebit - effectiveReceived);
        statementText += 
          `• *Bill #${s.billNumber}* (${formatDate(s.date)}): ₹${outstanding.toFixed(2)} DUE (${days} days)\n`;
      });
      if (clientSales.filter(s => !s.isPaid).length > 5) {
        statementText += `• ...and ${clientSales.filter(s => !s.isPaid).length - 5} more.\n`;
      }
      statementText += `\n`;
    }

    const deptPrefix = ledgerDeptTab !== 'ALL' ? `${ledgerDeptTab} ` : '';
    const text = 
      (ledgerDeptTab === 'Expense' ? `*Expense Account Statement*\n` : `*Hetal Trading Co. ${deptPrefix}Account Statement*\n`) +
      `-------------------------------------------\n` +
      `*Customer:* ${selectedClientForBills.name}\n` +
      `*Total Invoiced:* ₹${totalInvoiced.toFixed(2)}\n` +
      `*Total Received:* ₹${totalReceived.toFixed(2)}\n` +
      `*Net Outstanding Due:* ₹${accountSummaryDue.toFixed(2)}\n` +
      `-------------------------------------------\n\n` +
      statementText +
      `Please clear any outstanding payments. Thank you for doing business with us!`;

    window.open(`https://wa.me/91${selectedClientForBills.mobileNumber}?text=${encodeURIComponent(text)}`, '_blank');
  };

  // Excel Exporter for selected client invoices
  const exportLedgerReportToExcel = () => {
    if (!selectedClientForBills) return;

    // Data preparation
    const clientSales = clientInvoices;
    const creditLedgersFiltered = clientLedgers.filter(
      (l: any) => l.type === 'CREDIT' && (ledgerDeptTab === 'ALL' || l.department === ledgerDeptTab)
    );
    const totalInvoiced = clientSales.reduce((sum: number, s: any) => sum + (s.amount + s.extraCharges), 0);
    const totalReceivedFromLedgers = creditLedgersFiltered.reduce((sum: number, l: any) => sum + (l.amount || 0), 0);
    const totalReceivedFromSales = clientSales.reduce((sum: number, s: any) => sum + (s.isPaid ? (s.amount + s.extraCharges) : (s.receivedAmount || 0)), 0);
    const totalReceived = Math.max(totalReceivedFromLedgers, totalReceivedFromSales);
    const accountSummaryDue = Math.max(0, totalInvoiced - totalReceived);

    const aoa: any[][] = [];

    // --- ACCOUNT SUMMARY SECTION ---
    const deptPrefix = ledgerDeptTab !== 'ALL' ? `${ledgerDeptTab} ` : '';
    aoa.push([`${deptPrefix}ACCOUNT SUMMARY`]);
    aoa.push(['Customer Name', selectedClientForBills.name]);
    aoa.push(['Mobile', selectedClientForBills.mobileNumber]);
    aoa.push(['Total Invoiced (Debits)', `₹${totalInvoiced.toFixed(2)}`]);
    aoa.push(['Total Received (Credits)', `₹${totalReceived.toFixed(2)}`]);
    aoa.push(['Total Due Payment', accountSummaryDue]);
    aoa.push(['Report Generated On', new Date().toLocaleString()]);
    aoa.push([]);
    aoa.push([]);

    // --- DEBITS SECTION ---
    aoa.push(['DEBITS (INVOICES)']);
    aoa.push(['Date', 'Bill Number', 'Product', 'Quantity (meter)', 'Base Amount (₹)', 'Extra Charges (₹)', 'Total Debit (₹)', 'Received (₹)', 'Outstanding (₹)', 'Days Elapsed', 'Status']);
    
    if (clientSales.length > 0) {
      clientSales.forEach((s: any) => {
        const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
        const limitDays = selectedClientForBills?.maxDueDays || s.client?.maxDueDays || 30;
        const days = s.isPaid ? 0 : Math.max(0, totalDays - limitDays);
        const effectiveReceived = s.isPaid ? (s.amount + s.extraCharges) : (s.receivedAmount || 0);
        aoa.push([
          formatDate(s.date),
          s.billNumber,
          s.product?.name || '',
          s.quantity,
          s.amount,
          s.extraCharges,
          s.amount + s.extraCharges,
          effectiveReceived,
          Math.max(0, (s.amount + s.extraCharges) - effectiveReceived),
          days,
          s.isPaid ? 'PAID' : 'DUE'
        ]);
      });
    } else {
      aoa.push(['No Debits Found']);
    }
    
    aoa.push([]);
    aoa.push([]);

    // --- CREDITS SECTION ---
    aoa.push(['CREDITS (PAYMENTS RECEIVED)']);
    aoa.push(['Date', 'Time', 'Amount (₹)', 'Summary', 'Recorded By']);
    
    const filteredClientLedgers = clientLedgers.filter((l: any) => 
      ledgerDeptTab === 'ALL' || l.department === ledgerDeptTab
    );
    if (filteredClientLedgers.length > 0) {
      filteredClientLedgers.forEach((l: any) => {
        aoa.push([
          formatDate(l.date),
          new Date(l.date).toLocaleTimeString(),
          l.amount,
          l.summary || '',
          l.user?.name || l.operator?.name || 'Unknown'
        ]);
      });
    } else {
      aoa.push(['No Credits Found']);
    }

    // Build workbook
    const ws = XLSX.utils.aoa_to_sheet(aoa);

    // Apply column widths
    ws['!cols'] = [
      { wch: 26 }, // A: Metric / Date
      { wch: 20 }, // B: Value / Bill Number / Time
      { wch: 20 }, // C: Product / Amount
      { wch: 40 }, // D: Quantity / Summary
      { wch: 20 }, // E: Base Amount / Recorded By
      { wch: 16 }, // F: Extra Charges
      { wch: 15 }, // G: Total Debit
      { wch: 15 }, // H: Received
      { wch: 15 }, // I: Outstanding
      { wch: 15 }, // J: Days Elapsed
      { wch: 12 }  // K: Status
    ];

    // Format 'Total Due Payment' cell as Red Text Currency
    if (ws['B6']) {
      ws['B6'].z = '[Red]"₹"#,##0.00';
    }

    // Format 'Days Elapsed' cells as Red Text Number
    // The Debits section headers are at row index 10. Data starts at row index 11.
    // 'Days Elapsed' is at column index 9 (J).
    if (clientSales.length > 0) {
      for (let i = 0; i < clientSales.length; i++) {
        const cellRef = XLSX.utils.encode_cell({ r: 11 + i, c: 9 });
        if (ws[cellRef]) {
          ws[cellRef].z = '[Red]0';
        }
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Ledger Report');
    XLSX.writeFile(wb, `LedgerReport_${selectedClientForBills.name.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // Bulk Payment status toggler
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const handleBulkTogglePayment = async (isPaid: boolean) => {
    if (!selectedClientForBills) return;
    const selectedIds = Object.keys(checkedInvoices).filter((id) => checkedInvoices[id]).map(Number);
    if (selectedIds.length === 0) return;

    setIsBulkProcessing(true);
    try {
      await axios.put('/api/sales', { saleIds: selectedIds, isPaid });
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
      queryClient.invalidateQueries({ queryKey: ['ledgers'] });
      setCheckedInvoices({});
    } catch (err: any) {
      console.error("Bulk payment toggle failed", err);
      await showAlert({ title: 'Update Failed', message: err.response?.data?.error || err.message || "Failed to update payment status for some items.", variant: 'error' });
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const availableSalesMonths = useMemo(() => {
    const monthsMap = new Map<string, string>();
    const now = new Date();
    const currKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const currLabel = now.toLocaleString('default', { month: 'long', year: 'numeric' });
    monthsMap.set(currKey, currLabel);

    salesHistoryList.forEach((s) => {
      if (s.date) {
        const d = new Date(s.date);
        if (!isNaN(d.getTime())) {
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          const label = d.toLocaleString('default', { month: 'long', year: 'numeric' });
          monthsMap.set(key, label);
        }
      }
    });

    return Array.from(monthsMap.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [salesHistoryList]);

  const filteredSalesTable = useMemo<GroupedSale[]>(() => {
    const map = new Map<string, GroupedSale>();

    // 1. Process regular sales (if not filtered to RETURNS only)
    if (salesTypeFilter !== 'RETURNS') {
      let list = salesHistoryList;

      if (salesMonthFilter && salesMonthFilter !== 'ALL') {
        list = list.filter((s) => {
          if (!s.date) return false;
          const d = new Date(s.date);
          if (isNaN(d.getTime())) return false;
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          return key === salesMonthFilter;
        });
      }

      if (salesDeptTab !== 'ALL') {
        list = list.filter((s) => s.product?.productFrom === salesDeptTab);
      }
      if (salesSearchQuery.trim()) {
        const q = salesSearchQuery.toLowerCase().trim();
        list = list.filter((s) => {
          const matchBill = s.billNumber?.toLowerCase().includes(q);
          const matchClient = s.client?.name?.toLowerCase().includes(q) || s.client?.mobileNumber?.includes(q);
          const matchProduct = s.product?.name?.toLowerCase().includes(q) || s.product?.hsnCode?.toLowerCase().includes(q);
          const matchDate = new Date(s.date).toLocaleDateString().toLowerCase().includes(q);
          const matchStatus = (s.isPaid ? 'paid' : 'due pending unpaid').includes(q);
          const matchAmount = (s.amount + (s.extraCharges || 0)).toString().includes(q);
          return matchBill || matchClient || matchProduct || matchDate || matchStatus || matchAmount;
        });
      }

      list.forEach((s) => {
        const isBulk = s.billNumber?.startsWith('BULK') || (s.product?.name || '').toLowerCase().includes('bulk');
        let key = s.billNumber;
        if (!key || key.trim() === '' || isBulk) {
          key = `single_${s.id}`;
        }

        const sellingPrice = s.product?.sellingPrice || s.product?.purchasePrice || 0;
        const gstRate = s.product?.gstRate || 18;
        const baseAmount = sellingPrice * s.quantity;
        const rawTotal = baseAmount + baseAmount * (gstRate / 100);
        const discount = Math.max(0, rawTotal - s.amount);
        const totalPrice = s.amount + (s.extraCharges || 0);

        if (!map.has(key)) {
          map.set(key, {
            billNumber: s.billNumber,
            date: s.date,
            client: s.client,
            clientId: s.clientId,
            items: [s],
            totalQuantity: s.quantity,
            totalBaseAmount: baseAmount,
            totalRawTotal: rawTotal,
            totalDiscount: discount,
            totalDiscountedAmount: s.amount,
            totalExtraCharges: s.extraCharges || 0,
            totalPrice: totalPrice,
            isPaid: s.isPaid,
            createdAt: s.createdAt,
            isReturn: false,
          });
        } else {
          const existing = map.get(key)!;
          existing.items.push(s);
          existing.totalQuantity += s.quantity;
          existing.totalBaseAmount += baseAmount;
          existing.totalRawTotal += rawTotal;
          existing.totalDiscount += discount;
          existing.totalDiscountedAmount += s.amount;
          existing.totalExtraCharges += (s.extraCharges || 0);
          existing.totalPrice += totalPrice;
          if (!s.isPaid) existing.isPaid = false;
        }
      });
    }

    // 2. Process Sales Returns (if not filtered to SALES only)
    if (salesTypeFilter !== 'SALES') {
      let retList = salesReturnsList;

      if (salesMonthFilter && salesMonthFilter !== 'ALL') {
        retList = retList.filter((r: any) => {
          if (!r.date) return false;
          const d = new Date(r.date);
          if (isNaN(d.getTime())) return false;
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          return key === salesMonthFilter;
        });
      }

      if (salesDeptTab !== 'ALL') {
        retList = retList.filter((r: any) => r.department === salesDeptTab);
      }

      if (salesSearchQuery.trim()) {
        const q = salesSearchQuery.toLowerCase().trim();
        retList = retList.filter((r: any) => {
          const matchBill =
            r.returnBillNumber?.toLowerCase().includes(q) ||
            r.originalBillNumber?.toLowerCase().includes(q);
          const matchClient =
            r.client?.name?.toLowerCase().includes(q) || r.client?.mobileNumber?.includes(q);
          const matchProduct = r.items?.some(
            (it: any) =>
              it.product?.name?.toLowerCase().includes(q) ||
              it.product?.hsnCode?.toLowerCase().includes(q)
          );
          const matchDate = new Date(r.date).toLocaleDateString().toLowerCase().includes(q);
          const matchAmount = r.totalAmount?.toString().includes(q);
          return matchBill || matchClient || matchProduct || matchDate || matchAmount || 'return'.includes(q);
        });
      }

      retList.forEach((ret: any) => {
        const key = `return_${ret.id}`;
        const items = (ret.items || []).map((it: any) => ({
          ...it,
          product: it.product,
          isReturn: true,
        }));
        const totalQty = items.reduce((sum: number, it: any) => sum + (it.quantity || 0), 0);
        const totalBase = items.reduce(
          (sum: number, it: any) => sum + ((it.sellingPrice || 0) * (it.quantity || 0)),
          0
        );
        const totalRaw = items.reduce((sum: number, it: any) => sum + (it.rawTotal || 0), 0);
        const totalDisc = items.reduce((sum: number, it: any) => sum + (it.discountAmount || 0), 0);

        map.set(key, {
          billNumber: ret.returnBillNumber,
          originalBillNumber: ret.originalBillNumber,
          date: ret.date,
          client: ret.client,
          clientId: ret.clientId,
          items,
          totalQuantity: totalQty,
          totalBaseAmount: totalBase,
          totalRawTotal: totalRaw,
          totalDiscount: totalDisc,
          totalDiscountedAmount: ret.subtotal || 0,
          totalExtraCharges: ret.extraCharges || 0,
          totalPrice: ret.totalAmount || 0,
          isPaid: true,
          createdAt: ret.createdAt,
          isReturn: true,
          returnId: ret.id,
        });
      });
    }

    const allGroups = Array.from(map.values());
    allGroups.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return allGroups;
  }, [salesHistoryList, salesReturnsList, salesDeptTab, salesTypeFilter, salesSearchQuery, salesMonthFilter]);

  // Filter Sales list (for Bills ledger view)
  const filteredSales = salesHistoryList.filter((s) => {
    // Search bill number or product name
    const matchesSearch = 
      s.billNumber.toLowerCase().includes(billSearchQuery.toLowerCase()) ||
      s.product.name.toLowerCase().includes(billSearchQuery.toLowerCase());
    
    // Filter client
    const matchesClient = billClientFilter === '' || s.clientId === Number(billClientFilter);
    
    // Filter payment status
    const matchesStatus = 
      billStatusFilter === 'ALL' ||
      (billStatusFilter === 'PAID' && s.isPaid) ||
      (billStatusFilter === 'DUE' && !s.isPaid);

    return matchesSearch && matchesClient && matchesStatus;
  });

  const clientInvoices = useMemo(() => {
    if (!selectedClientForBills) return [];
    const q = billSearchQuery.toLowerCase().trim();
    return salesHistoryList.filter((s) => {
      if (s.clientId !== selectedClientForBills.id) return false;

      const matchesSearch = !q ||
        s.billNumber.toLowerCase().includes(q) ||
        (s.product?.name || '').toLowerCase().includes(q);

      const matchesStatus = 
        billStatusFilter === 'ALL' ||
        (billStatusFilter === 'PAID' && s.isPaid) ||
        (billStatusFilter === 'DUE' && !s.isPaid);

      const matchesDept = 
        ledgerDeptTab === 'ALL' || 
        s.product?.productFrom === ledgerDeptTab;

      return matchesSearch && matchesStatus && matchesDept;
    });
  }, [salesHistoryList, selectedClientForBills, billSearchQuery, billStatusFilter, ledgerDeptTab]);

  // Group client invoices bill-wise
  const groupedClientInvoices = useMemo(() => {
    const map = new Map<string, {
      billNumber: string;
      date: Date | string;
      client: any;
      clientId: number;
      items: any[];
      totalQuantity: number;
      totalBaseAmount: number;
      totalRawTotal: number;
      totalDiscount: number;
      totalDiscountedAmount: number;
      totalExtraCharges: number;
      totalPrice: number;
      receivedAmount: number;
      dueAmount: number;
      isPaid: boolean;
    }>();

    clientInvoices.forEach((s) => {
      const isBulk = s.billNumber?.startsWith('BULK') || (s.product?.name || '').toLowerCase().includes('bulk');
      let key = s.billNumber;
      if (!key || key.trim() === '' || isBulk) {
        key = `single_${s.id}`;
      }

      const sellingPrice = s.product?.sellingPrice || s.product?.purchasePrice || 0;
      const gstRate = s.product?.gstRate || 18;
      const baseAmount = sellingPrice * s.quantity;
      const rawTotal = baseAmount + baseAmount * (gstRate / 100);
      const discount = Math.max(0, rawTotal - s.amount);
      const totalPrice = s.amount + (s.extraCharges || 0);
      const received = s.receivedAmount || 0;

      if (!map.has(key)) {
        map.set(key, {
          billNumber: s.billNumber,
          date: s.date,
          client: s.client,
          clientId: s.clientId,
          items: [s],
          totalQuantity: s.quantity,
          totalBaseAmount: baseAmount,
          totalRawTotal: rawTotal,
          totalDiscount: discount,
          totalDiscountedAmount: s.amount,
          totalExtraCharges: s.extraCharges || 0,
          totalPrice: totalPrice,
          receivedAmount: received,
          dueAmount: Math.max(0, totalPrice - received),
          isPaid: s.isPaid,
        });
      } else {
        const existing = map.get(key)!;
        existing.items.push(s);
        existing.totalQuantity += s.quantity;
        existing.totalBaseAmount += baseAmount;
        existing.totalRawTotal += rawTotal;
        existing.totalDiscount += discount;
        existing.totalDiscountedAmount += s.amount;
        existing.totalExtraCharges += (s.extraCharges || 0);
        existing.totalPrice += totalPrice;
        existing.receivedAmount += received;
        existing.dueAmount = Math.max(0, existing.totalPrice - existing.receivedAmount);
        if (!s.isPaid) existing.isPaid = false;
      }
    });

    return Array.from(map.values());
  }, [clientInvoices]);

  // Account Summary calculations
  const { clientSalesHistory, creditLedgersFiltered, totalInvoiced, totalReceivedFromLedgers, totalReceivedFromSales, totalReceived, accountSummaryDue } = useMemo(() => {
    if (!selectedClientForBills) {
      return {
        clientSalesHistory: [],
        creditLedgersFiltered: [],
        totalInvoiced: 0,
        totalReceivedFromLedgers: 0,
        totalReceivedFromSales: 0,
        totalReceived: 0,
        accountSummaryDue: 0,
      };
    }
    const salesHist = salesHistoryList.filter((s: any) => 
      (Number(s.clientId) === Number(selectedClientForBills.id) || Number(s.client?.id) === Number(selectedClientForBills.id)) &&
      (ledgerDeptTab === 'ALL' || s.product?.productFrom === ledgerDeptTab)
    );
    const creditLedgers = clientLedgers.filter(
      (l: any) => l.type === 'CREDIT' && (ledgerDeptTab === 'ALL' || l.department === ledgerDeptTab)
    );
    const invoiced = salesHist.reduce((sum: number, s: any) => sum + (s.amount + s.extraCharges), 0);
    const recLedgers = creditLedgers.reduce((sum: number, l: any) => sum + (l.amount || 0), 0);
    const recSales = salesHist.reduce((sum: number, s: any) => sum + (s.isPaid ? (s.amount + s.extraCharges) : (s.receivedAmount || 0)), 0);
    const recTotal = Math.max(recLedgers, recSales);
    const due = Math.max(0, invoiced - recTotal);

    return {
      clientSalesHistory: salesHist,
      creditLedgersFiltered: creditLedgers,
      totalInvoiced: invoiced,
      totalReceivedFromLedgers: recLedgers,
      totalReceivedFromSales: recSales,
      totalReceived: recTotal,
      accountSummaryDue: due,
    };
  }, [salesHistoryList, clientLedgers, selectedClientForBills, ledgerDeptTab]);

  const getTabTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return 'Dashboard';
      case 'daily-entry':
        return 'Sales desk';
      case 'bills':
        return 'Ledgers';
      case 'clients':
        return 'Customer Directory';
      case 'products':
        return 'Product Catalog';
      default:
        return 'Accountant Portal';
    }
  };

  // Product edit setup
  const openEditProduct = (prod: Product) => {
    setEditingProduct(prod);
    setProductForm({
      name: prod.name,
      hsnCode: prod.hsnCode,
      purchasePrice: prod.purchasePrice === 0 ? '' : prod.purchasePrice.toString(),
      sellingPrice: prod.sellingPrice === 0 ? '' : prod.sellingPrice.toString(),
      gstRate: prod.gstRate || 18,
      unit: prod.unit || 'mtr',
      productFrom: prod.productFrom || 'GST',
      inventory: prod.inventory === 0 ? '' : prod.inventory.toString(),
    });
    setProductError('');
    setIsProductModalOpen(true);
  };

  return (
    <DashboardShell title={getTabTitle()}>
      
      {/* 1. Dashboard Tab */}
      {activeTab === 'dashboard' && (
        <div className="space-y-8 animate-in fade-in duration-300">
          {/* Dashboard Summary KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
            {/* 1. Total Products */}
            <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between">
              <div className="flex justify-between items-center">
                <span className="text-2xs font-bold uppercase tracking-wider text-zinc-500">Total Products</span>
                <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
                  <FiBox className="h-4.5 w-4.5" />
                </div>
              </div>
              <div className="mt-4">
                <span className="text-2xl font-black text-zinc-900 leading-none">{totalProducts}</span>
                <p className="text-[10px] text-zinc-400 mt-1 font-semibold">Specifications Catalog</p>
              </div>
            </div>

            {/* 2. Total Customers */}
            <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between">
              <div className="flex justify-between items-center">
                <span className="text-2xs font-bold uppercase tracking-wider text-zinc-500">Total Customers</span>
                <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <FiUsers className="h-4.5 w-4.5" />
                </div>
              </div>
              <div className="mt-4">
                <span className="text-2xl font-black text-zinc-900 leading-none">{totalClients}</span>
                <p className="text-[10px] text-zinc-400 mt-1 font-semibold">Active Profiles</p>
              </div>
            </div>

            {/* 3. Total Sale of Month */}
            <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between">
              <div className="flex justify-between items-center">
                <span className="text-2xs font-bold uppercase tracking-wider text-zinc-600">Total Sale of Month</span>
                <div className="p-2 rounded-xl bg-indigo-50 text-[#1BA8E6]">
                  <FiShoppingBag className="h-4.5 w-4.5" />
                </div>
              </div>
              <div className="mt-4">
                <span className="text-2xl font-black text-[#1BA8E6] font-mono leading-none">
                  {formatCurrency(totalSaleOfMonth)}
                </span>
                <p className="text-[10px] text-indigo-500 font-bold mt-1 uppercase tracking-wider">Current Month Sales</p>
              </div>
            </div>

            {/* 4. Total Month Revenue */}
            <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between">
              <div className="flex justify-between items-center">
                <span className="text-2xs font-bold uppercase tracking-wider text-zinc-600">Total Month Revenue</span>
                <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                  <FiDollarSign className="h-4.5 w-4.5" />
                </div>
              </div>
              <div className="mt-4">
                <span className="text-2xl font-black text-emerald-600 font-mono leading-none">
                  {formatCurrency(totalMonthRevenue)}
                </span>
                <p className="text-[10px] text-zinc-400 mt-1 font-semibold font-bold text-emerald-500 uppercase tracking-wider">Payments Received</p>
              </div>
            </div>

            {/* 5. Total Due Payment of Month */}
            <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between">
              <div className="flex justify-between items-center">
                <span className="text-2xs font-bold uppercase tracking-wider text-zinc-600">Total Due Payment of Month</span>
                <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
                  <FiAlertCircle className="h-4.5 w-4.5" />
                </div>
              </div>
              <div className="mt-4">
                <span className="text-2xl font-black text-rose-600 font-mono leading-none">
                  {formatCurrency(totalDuePaymentOfMonth)}
                </span>
                <p className="text-[10px] text-rose-500 font-bold mt-1 uppercase tracking-wider">Month Dues Balance</p>
              </div>
            </div>
          </div>

          {/* Additional analytical layout components */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm space-y-6">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">General Ledger overview</h3>
                <p className="text-xs text-zinc-400 mt-1">Brief status summary of all accounts transacted.</p>
              </div>

              <div className="space-y-4">
                <div className="flex justify-between items-center border-b border-zinc-100 pb-3">
                  <div className="flex items-center space-x-2">
                    <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
                    <span className="text-xs font-semibold text-zinc-700">Total Profit (All-Time)</span>
                  </div>
                  <span className="text-sm font-bold text-zinc-900 font-mono">{formatCurrency(totalProfitAllTime)}</span>
                </div>
                <div className="flex justify-between items-center border-b border-zinc-100 pb-3">
                  <div className="flex items-center space-x-2">
                    <span className="h-2 w-2 rounded-full bg-blue-500"></span>
                    <span className="text-xs font-semibold text-zinc-700">GST Sales logged</span>
                  </div>
                  <span className="text-sm font-bold text-zinc-900 font-mono">
                    {formatCurrency(salesHistoryList.filter(s => s.product?.productFrom === 'GST').reduce((sum, s) => sum + s.amount + s.extraCharges, 0))}
                  </span>
                </div>
                <div className="flex justify-between items-center pb-1">
                  <div className="flex items-center space-x-2">
                    <span className="h-2 w-2 rounded-full bg-violet-500"></span>
                    <span className="text-xs font-semibold text-zinc-700">Expense Sales logged</span>
                  </div>
                  <span className="text-sm font-bold text-zinc-900 font-mono">
                    ₹{salesHistoryList.filter(s => s.product?.productFrom === 'Expense').reduce((sum, s) => sum + s.amount + s.extraCharges, 0).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm space-y-4 flex flex-col justify-between">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Quick Shortcuts</h3>
                <p className="text-xs text-zinc-400 mt-1">Direct tabs routing access.</p>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <button
                  onClick={() => router.push('/accountant/daily-entry')}
                  className="flex flex-col items-center justify-center p-4 border border-zinc-200 hover:border-[#1BA8E6] hover:bg-indigo-50/10 rounded-2xl transition-all space-y-2 group cursor-pointer"
                >
                  <FiFileText className="h-5 w-5 text-zinc-400 group-hover:text-[#1BA8E6] transition-colors" />
                  <span className="text-2xs font-bold text-zinc-700">Sells Entry</span>
                </button>
                <button
                  onClick={() => router.push('/accountant/bills')}
                  className="flex flex-col items-center justify-center p-4 border border-zinc-200 hover:border-[#1BA8E6] hover:bg-indigo-50/10 rounded-2xl transition-all space-y-2 group cursor-pointer"
                >
                  <FiShoppingBag className="h-5 w-5 text-zinc-400 group-hover:text-[#1BA8E6] transition-colors" />
                  <span className="text-2xs font-bold text-zinc-700">Manage Bills</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Daily Entry Tab (Updated to show log table and popup modal) */}
      {activeTab === 'daily-entry' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Daily Sells Toolbar */}
          <div className="bg-white px-4 py-3 sm:px-5 sm:py-3 rounded-xl border border-zinc-200/80 shadow-xs flex flex-col xl:flex-row justify-between items-start xl:items-center gap-2.5">
            <div className="shrink-0">
              <h3 className="text-xs sm:text-sm font-bold text-zinc-900 uppercase tracking-wider">Daily Sales Log</h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">Detailed history logs of sells entry records for this period.</p>
            </div>
            
            <div className="flex items-center gap-1.5 w-full xl:w-auto overflow-x-auto py-0.5 flex-nowrap">
              {/* Search Bar */}
              <div className="relative shrink-0">
                <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-zinc-400">
                  <FiSearch className="h-3.5 w-3.5" />
                </span>
                <input
                  type="text"
                  placeholder="Search bill #, customer, product..."
                  value={salesSearchQuery}
                  onChange={(e) => setSalesSearchQuery(e.target.value)}
                  className="pl-8 pr-2.5 py-1 border border-zinc-200 rounded-lg text-xs h-8 w-40 sm:w-44 lg:w-48 focus:outline-none focus:ring-1 focus:ring-[#1BA8E6]/20 focus:border-[#1BA8E6] transition-colors text-zinc-800 bg-white placeholder-zinc-400 font-medium"
                />
              </div>

              {/* Department Tab Switcher */}
              <div className="flex bg-zinc-100 p-0.5 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setSalesDeptTab('ALL')}
                  className={`px-2 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                    salesDeptTab === 'ALL'
                      ? 'bg-[#0B2747] text-white shadow-xs'
                      : 'text-zinc-600 hover:bg-zinc-200 hover:text-zinc-950'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setSalesDeptTab('GST')}
                  className={`px-2 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                    salesDeptTab === 'GST'
                      ? 'bg-[#0B2747] text-white shadow-xs'
                      : 'text-zinc-600 hover:bg-zinc-200 hover:text-zinc-950'
                  }`}
                >
                  GST
                </button>
                <button
                  type="button"
                  onClick={() => setSalesDeptTab('Expense')}
                  className={`px-2 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                    salesDeptTab === 'Expense'
                      ? 'bg-[#0B2747] text-white shadow-xs'
                      : 'text-zinc-600 hover:bg-zinc-200 hover:text-zinc-950'
                  }`}
                >
                  Expense
                </button>
              </div>

              {/* Type Filter Selector (All / Sales / Returns) */}
              <div className="flex border border-zinc-200/80 rounded-lg p-0.5 bg-zinc-100 items-center shrink-0">
                <button
                  type="button"
                  onClick={() => setSalesTypeFilter('ALL')}
                  className={`px-2 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                    salesTypeFilter === 'ALL'
                      ? 'bg-[#0B2747] text-white shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setSalesTypeFilter('SALES')}
                  className={`px-2 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                    salesTypeFilter === 'SALES'
                      ? 'bg-[#0B2747] text-white shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  Sales
                </button>
                <button
                  type="button"
                  onClick={() => setSalesTypeFilter('RETURNS')}
                  className={`px-2 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                    salesTypeFilter === 'RETURNS'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-zinc-600 hover:text-amber-800'
                  }`}
                >
                  Returns
                </button>
              </div>

              {/* Month Filter Selector */}
              <div className="flex items-center gap-1 bg-zinc-100 px-2 py-0.5 rounded-lg shrink-0 h-8">
                <FiCalendar className="h-3 w-3 text-zinc-500 shrink-0" />
                <select
                  value={salesMonthFilter}
                  onChange={(e) => setSalesMonthFilter(e.target.value)}
                  className="bg-transparent text-[11px] font-bold text-zinc-800 focus:outline-none cursor-pointer pr-1 py-1"
                >
                  {availableSalesMonths.map((m) => {
                    const now = new Date();
                    const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                    return (
                      <option key={m.key} value={m.key}>
                        {m.label} {m.key === currentKey ? '(Current)' : ''}
                      </option>
                    );
                  })}
                  <option value="ALL">All Months</option>
                </select>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => {
                    setBulkFormError('');
                    setIsBulkModalOpen(true);
                  }}
                  className="flex items-center px-2.5 py-1.5 h-8 text-[11px] font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 border border-zinc-200/80 rounded-lg shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                >
                  <FiPlus className="mr-1 h-3.5 w-3.5 text-[#1BA8E6] shrink-0" /> Bulk Entry
                </button>
                <button
                  onClick={() => {
                    setBillingItems([{ id: '1', productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0 }]);
                    setBillingClientId('');
                    setBillExtraCharges(0);
                    setBillNumber('');
                    setBillingError('');
                    setIsDailyEntryModalOpen(true);
                  }}
                  className="flex items-center px-2.5 py-1.5 h-8 text-[11px] font-semibold text-white bg-zinc-950 hover:bg-zinc-800 rounded-lg shadow-xs hover:shadow transition-all cursor-pointer whitespace-nowrap"
                >
                  <FiPlus className="mr-1 h-3.5 w-3.5 shrink-0" /> New Sales
                </button>
                <button
                  onClick={() => setIsSalesReturnModalOpen(true)}
                  className="flex items-center px-2.5 py-1.5 h-8 text-[11px] font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-xs cursor-pointer transition-all whitespace-nowrap"
                >
                  <FiRotateCcw className="mr-1 h-3.5 w-3.5 shrink-0" /> Sales Return
                </button>
              </div>
            </div>
          </div>

          {/* Daily Logs Table */}
          <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
            {salesLoading ? (
              <div className="p-12 text-center text-zinc-400">
                <FiLoader className="animate-spin h-6 w-6 mx-auto mb-2 text-indigo-500" />
                <span className="text-xs font-semibold text-zinc-500">Loading daily sales log...</span>
              </div>
            ) : filteredSalesTable.length === 0 ? (
              <div className="p-12 text-center text-zinc-500 text-sm font-semibold">
                {salesSearchQuery ? `No sales records found matching "${salesSearchQuery}"` : 'No daily sales logged yet for this period.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                  <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                    <tr>
                      <th className="px-3 py-2">Bill No</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Customer</th>
                      <th className="px-3 py-2">Product Name</th>
                      <th className="px-3 py-2 text-center">GST %</th>
                      <th className="px-3 py-2 text-right">Quantity (mtr)</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2 text-right">Raw Total</th>
                      <th className="px-3 py-2 text-right">Discount</th>
                      <th className="px-3 py-2 text-right">Discounted Total</th>
                      <th className="px-3 py-2 text-right">Extra Charges</th>
                      <th className="px-3 py-2 text-right">Total Price</th>
                      <th className="px-3 py-2 text-center">Status</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                    {filteredSalesTable.map((group) => {
                      const isBulk = group.billNumber?.startsWith('BULK') || group.items.some((i: any) => (i.product?.name || '').toLowerCase().includes('bulk'));
                      return (
                        <tr key={group.isReturn ? `return_group_${group.returnId}` : (group.items[0]?.id ? `sale_group_${group.items[0].id}` : (group.billNumber || 'sale_group'))} className={`transition-colors ${group.isReturn ? 'bg-amber-50/25 hover:bg-amber-50/50' : 'hover:bg-zinc-50/10'}`}>
                          <td className="px-3 py-2 font-mono font-bold text-xs align-top">
                            {group.isReturn ? (
                              <div>
                                <span className="text-amber-800 font-bold">{group.billNumber}</span>
                                {group.originalBillNumber && (
                                  <div className="text-[10px] text-zinc-400 font-normal">Ref: {group.originalBillNumber}</div>
                                )}
                              </div>
                            ) : isBulk ? (
                              <span className="text-zinc-400 font-normal">-</span>
                            ) : (
                              <span className="text-zinc-900">{group.billNumber}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-zinc-450 text-xs align-top whitespace-nowrap">
                            {formatDate(group.date)}
                          </td>
                          <td className="px-3 py-2 font-bold text-zinc-900 align-top">{group.client?.name || 'N/A'}</td>
                          <td className="px-3 py-2 font-medium text-zinc-700 align-top">
                            {isBulk ? (
                              'Bulk Monthly Sale'
                            ) : group.items.length === 1 ? (
                              <div>
                                <div className="font-bold text-zinc-900">{group.items[0].product?.name || 'Product'}</div>
                                <div className="text-[10px] text-zinc-400 font-mono">({group.items[0].product?.productFrom})</div>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <div className="flex items-center space-x-1.5">
                                  <span className={`text-[11px] font-extrabold px-2 py-0.5 rounded-md border ${
                                    group.isReturn
                                      ? 'text-amber-800 bg-amber-100 border-amber-200'
                                      : 'text-indigo-700 bg-indigo-50 border-indigo-100'
                                  }`}>
                                    {group.items.length} Products {group.isReturn ? 'Returned' : 'Combined'}
                                  </span>
                                </div>
                                <div className={`space-y-0.5 pl-1 border-l-2 ${group.isReturn ? 'border-amber-300' : 'border-indigo-200'}`}>
                                  {group.items.map((item: any) => (
                                    <div key={item.id} className="text-xs">
                                      <span className="font-bold text-zinc-800">{item.product?.name || 'Product'}</span>
                                      <span className="text-[10px] font-mono text-zinc-400 ml-1">({item.product?.productFrom})</span>
                                      <span className="text-[11px] font-semibold text-zinc-500 ml-1.5">({item.quantity} {item.product?.unit || 'mtr'}s)</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-center font-mono text-xs align-top">
                            {isBulk ? (
                              <span className="text-zinc-400 font-normal">-</span>
                            ) : group.items.length === 1 ? (
                              `${group.items[0].product?.gstRate || 18}%`
                            ) : (
                              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                group.isReturn ? 'text-amber-700 bg-amber-100' : 'text-[#1BA8E6] bg-indigo-50'
                              }`}>Mixed</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-xs align-top">
                            {isBulk ? <span className="text-zinc-400 font-normal">-</span> : group.totalQuantity}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-xs align-top">
                            {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${Math.round(group.totalBaseAmount)}`}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-xs align-top">
                            {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${Math.round(group.totalRawTotal)}`}
                          </td>
                          <td className="px-3 py-2 text-right text-zinc-900 font-mono text-xs align-top">
                            {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${Math.round(group.totalDiscount)}`}
                          </td>
                          <td className={`px-3 py-2 text-right font-bold font-mono text-xs align-top ${
                            group.isReturn ? 'text-amber-700' : 'text-emerald-600'
                          }`}>
                            {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${Math.round(group.totalDiscountedAmount)}`}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-xs align-top">
                            {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${Math.round(group.totalExtraCharges)}`}
                          </td>
                          <td className={`px-3 py-2 text-right font-black font-mono text-xs align-top whitespace-nowrap ${
                            group.isReturn ? 'text-amber-700' : 'text-zinc-900'
                          }`}>
                            ₹{Math.round(group.totalPrice)}
                          </td>
                          <td className="px-3 py-2 text-center align-top">
                            {group.isReturn ? (
                              <span className="px-2 py-0.5 text-[9px] font-black rounded-full border bg-amber-100 text-amber-800 border-amber-300">
                                RETURN
                              </span>
                            ) : (
                              <span className={`px-2 py-0.5 text-[9px] font-bold rounded-full border ${
                                group.isPaid
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                  : 'bg-rose-100 text-rose-800 border-rose-200'
                              }`}>
                                {group.isPaid ? 'PAID' : 'DUE'}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right align-top">
                            {group.isReturn ? (
                              <div className="flex justify-end space-x-1.5">
                                <button
                                  onClick={async () => {
                                    if (group.returnId) {
                                      const confirmed = await showConfirm({
                                        title: 'Void Sales Return',
                                        message: `Are you sure you want to delete / void Sales Return #${group.billNumber}? Product inventory will be reversed and the ledger credit removed.`,
                                        confirmText: 'Delete',
                                        variant: 'danger',
                                      });
                                      if (confirmed) {
                                        deleteSalesReturnMutation.mutate(group.returnId);
                                      }
                                    }
                                  }}
                                  className="p-1.5 text-rose-650 hover:bg-rose-50 hover:text-rose-800 rounded-xl transition-all cursor-pointer"
                                  title="Delete / Void Sales Return"
                                >
                                  <FiTrash2 className="h-4 w-4" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex justify-end space-x-1.5">
                                <button
                                  onClick={() => setInvoiceSales(group.items)}
                                  className="p-1.5 text-indigo-650 hover:bg-indigo-50 hover:text-indigo-800 rounded-xl transition-all cursor-pointer"
                                  title="Print / View Invoice"
                                >
                                  <FiFileText className="h-4 w-4" />
                                </button>
                                <button
                                  onClick={() => openEditSale(group)}
                                  className="p-1.5 text-blue-650 hover:bg-blue-50 hover:text-blue-800 rounded-xl transition-all cursor-pointer"
                                  title="Edit sale details"
                                >
                                  <FiEdit className="h-4 w-4" />
                                </button>
                                <button
                                  onClick={() => handleDeleteGroupedSale(group)}
                                  className="p-1.5 text-rose-650 hover:bg-rose-50 hover:text-rose-800 rounded-xl transition-all cursor-pointer"
                                  title="Delete sale entry"
                                >
                                  <FiTrash2 className="h-4 w-4" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* New Sales POPUP Modal */}
          {isDailyEntryModalOpen && (
            <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
              <div className="bg-white rounded-2xl border border-zinc-100 shadow-2xl w-full max-w-7xl overflow-hidden animate-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col">
                {/* Modal Header */}
                <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/50">
                  <div>
                    <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">
                      {editingBillNumber ? 'Modify Sale Entry' : 'New Sales'}
                    </h4>
                    {editingBillNumber && (
                      <p className="text-[10px] text-zinc-500 font-semibold mt-0.5">
                        Update details and product items for Bill #{editingBillNumber}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      setIsDailyEntryModalOpen(false);
                      setEditingBillNumber(null);
                    }}
                    className="text-zinc-400 hover:text-zinc-800 text-xl font-bold transition-colors cursor-pointer"
                  >
                    &times;
                  </button>
                </div>

                {/* Modal Form Scroll Area */}
                <form onSubmit={handleBillingSubmit} className="flex-1 flex flex-col overflow-hidden">
                  <div className="p-6 space-y-6 overflow-y-auto flex-1 pb-6" onScroll={() => setActiveProductDropdownRowId(null)}>
                    {billingError && (
                      <div className="bg-rose-50 text-rose-800 p-3.5 rounded-xl text-xs font-semibold border border-rose-100">
                        {billingError}
                      </div>
                    )}

                    {/* Section 1: Transaction Params */}
                    <div className="bg-zinc-50/30 p-5 rounded-2xl border border-zinc-200/50 space-y-5">
                      {/* <div className="flex items-center space-x-2 pb-2 border-b border-zinc-100">
                        <span className="flex items-center justify-center h-5 w-5 rounded-full bg-indigo-50 text-[#1BA8E6] font-bold text-[10px]">1</span>
                        <h5 className="text-xs font-bold text-zinc-800 uppercase tracking-wider">Transaction parameters</h5>
                      </div> */}

                      <div className="grid grid-cols-1 md:grid-cols-4 gap-5">

                        {/* Dept Toggle */}
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                            Select Company
                          </label>
                          <div className="flex border border-zinc-200 rounded-xl p-1 bg-white h-10 items-center">
                            <button
                              type="button"
                              onClick={() => {
                                setBillingDept('GST');
                                setBillingItems([{ id: '1', productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0 }]);
                              }}
                              className={`flex-1 text-center py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                                billingDept === 'GST'
                                  ? 'bg-[#0B2747] text-white shadow-sm'
                                  : 'text-zinc-700 hover:text-zinc-900'
                              }`}
                            >
                              GST
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setBillingDept('Expense');
                                setBillingItems([{ id: '1', productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0 }]);
                              }}
                              className={`flex-1 text-center py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                                billingDept === 'Expense'
                                  ? 'bg-[#0B2747] text-white shadow-sm'
                                  : 'text-zinc-700 hover:text-zinc-900'
                              }`}
                            >
                              Expense
                            </button>
                          </div>
                        </div>

                        {/* Date */}
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                            Entry Date
                          </label>
                          <input
                            type="date"
                            value={selectedDate}
                            onChange={(e) => setSelectedDate(e.target.value)}
                            className="w-full h-10 px-3 py-2 border border-zinc-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800"
                            required
                          />
                        </div>

                        {/* Client */}
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                            Select Customer
                          </label>
                          <select
                            value={billingClientId}
                            onChange={(e) => setBillingClientId(e.target.value)}
                            className="w-full h-10 px-3 py-2 border border-zinc-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800"
                            required
                          >
                            <option value="">-- Select Customer --</option>
                            {clients?.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} ({c.mobileNumber})
                              </option>
                            ))}
                          </select>
                        </div>

                        

                        {/* Bill Number */}
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                            Manual Bill Number
                          </label>
                          <input
                            type="text"
                            value={billNumber}
                            onChange={(e) => setBillNumber(e.target.value)}
                            placeholder="Enter Bill Number manually..."
                            className="w-full h-10 px-3 py-2 border border-zinc-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-mono font-bold text-zinc-800"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    {/* Section 2: Items Table */}
                    <div className="border border-zinc-200 rounded-2xl overflow-visible">
                      <div className="p-4 border-b border-zinc-150 flex justify-between items-center bg-zinc-50/30">
                        <div className="flex items-center space-x-2">
                          {/* <span className="flex items-center justify-center h-5 w-5 rounded-full bg-indigo-50 text-[#1BA8E6] font-bold text-[10px]">2</span> */}
                          <span className="text-xs font-bold text-zinc-800 uppercase tracking-wider">Sells entry grid table</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddRow}
                          className="flex items-center px-3 py-1.5 text-2xs font-bold text-[#1BA8E6] border border-indigo-100 hover:bg-indigo-50/50 rounded-lg transition-all bg-white shadow-2xs cursor-pointer"
                        >
                          <FiPlus className="mr-1 h-3 w-3" /> Add Product
                        </button>
                      </div>

                      <div className="overflow-visible">
                        <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                          <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                            <tr>
                              <th className="px-4 py-3 w-[16%]">Product Specifications</th>
                              <th className="px-4 py-3 w-[8%]">HSN Code</th>
                              {/* <th className="px-5 py-3 w-[8%] text-right font-semibold">Purchase Price</th> */}
                              {billingDept !== 'Expense' && (
                                <th className="px-4 py-3 w-[6%] text-center font-semibold">GST %</th>
                              )}
                              <th className="px-4 py-3 w-[9%] text-center font-semibold">Qty</th>
                              <th className="px-4 py-3 w-[11%] text-center font-semibold">Selling Price (₹)</th>
                              <th className="px-4 py-3 w-[10%] text-right font-semibold">Amount (₹)</th>
                              <th className="px-4 py-3 w-[9%] text-center font-semibold">Discount (%)</th>
                              <th className="px-4 py-3 w-[10%] text-right font-semibold">Discount (₹)</th>
                              <th className="px-4 py-3 w-[10%] text-right font-semibold">Raw Total</th>
                              <th className="px-4 py-3 w-[11%] text-right font-semibold">Discounted Total</th>
                              <th className="px-4 py-3 text-center w-[6%]">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-100 bg-white text-zinc-800">
                            {billingItems.map((item) => {
                              const selectedProduct = products?.find((p) => p.id === Number(item.productId));
                              const serial = selectedProduct?.hsnCode || '-';
                              const unit = selectedProduct?.unit || 'mtr';
                              const purchasePrice = selectedProduct?.purchasePrice || 0;
                              const gstRate = (billingDept === 'Expense' || selectedProduct?.productFrom === 'Expense') ? 0 : (selectedProduct?.gstRate ?? 18);
                              const defaultPrice = selectedProduct ? (selectedProduct.sellingPrice || selectedProduct.purchasePrice || 0) : 0;
                              const sellingPrice = item.sellingPrice !== undefined ? item.sellingPrice : defaultPrice;
                              const baseAmount = sellingPrice * item.quantity;
                              const rawTotal = baseAmount + baseAmount * (gstRate / 100);
                              const discPercent = item.discountPercent !== undefined ? Number(item.discountPercent) : (item.discount ? (rawTotal > 0 ? (item.discount / rawTotal) * 100 : 0) : 0);
                              const discountAmount = rawTotal * (discPercent / 100);
                              const discountedTotal = Math.max(0, rawTotal - discountAmount);

                              return (
                                <tr key={item.id} className="hover:bg-zinc-50/10 transition-all duration-150" style={{ position: 'relative', zIndex: activeProductDropdownRowId === item.id ? 9999 : 1 }}>
                                  <td className="px-4 py-3 relative overflow-visible">
                                    <div className="relative">
                                      <input
                                        type="text"
                                        placeholder="Search & choose product..."
                                        value={
                                          activeProductDropdownRowId === item.id
                                            ? (productSearchTerms[item.id] ?? '')
                                            : (selectedProduct ? `${selectedProduct.name} (${selectedProduct.productFrom})` : '')
                                        }
                                        onFocus={(e) => {
                                           setDropdownPos(calculateDropdownPos(e.currentTarget));
                                          setActiveProductDropdownRowId(item.id);
                                          setProductSearchTerms((prev) => ({
                                            ...prev,
                                            [item.id]: selectedProduct ? selectedProduct.name : ''
                                          }));
                                        }}
                                        onChange={(e) => {
                                           const val = e.target.value;
                                           setDropdownPos(calculateDropdownPos(e.currentTarget));
                                           setProductSearchTerms((prev) => ({ ...prev, [item.id]: val }));
                                         }}
                                        onBlur={() => {
                                          setTimeout(() => {
                                            setActiveProductDropdownRowId(null);
                                          }, 250);
                                        }}
                                        className="w-full px-3.5 py-2 border border-zinc-250 rounded-xl text-xs font-semibold text-zinc-950 bg-white placeholder-zinc-450 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/20 focus:border-[#1BA8E6] transition-all shadow-2xs"
                                        required={!item.productId}
                                      />
                                      {activeProductDropdownRowId === item.id && dropdownPos && (
                                        <div
                                           style={{
                                             position: 'fixed',
                                             top: dropdownPos.openUp ? 'auto' : `${dropdownPos.top}px`,
                                             bottom: dropdownPos.openUp ? `${window.innerHeight - (dropdownPos.rectTop ?? dropdownPos.top) + 4}px` : 'auto',
                                             left: `${dropdownPos.left}px`,
                                             width: `${dropdownPos.width}px`,
                                             maxHeight: `${dropdownPos.maxHeight || 160}px`,
                                             zIndex: 9999,
                                           }}
                                           className="bg-white border border-zinc-200 rounded-xl shadow-2xl overflow-y-auto divide-y divide-zinc-100 py-1 animate-in fade-in slide-in-from-top-1 duration-150">
                                          {filteredProducts
                                            .filter((p) => {
                                              const query = (productSearchTerms[item.id] || '').toLowerCase();
                                              return !query || p.name.toLowerCase().includes(query) || p.hsnCode.toLowerCase().includes(query);
                                            })
                                            .map((p) => (
                                              <button
                                                key={p.id}
                                                type="button"
                                                onMouseDown={() => {
                                                  handleRowChange(item.id, 'productId', p.id.toString());
                                                  setActiveProductDropdownRowId(null);
                                                }}
                                                className="w-full px-4 py-2.5 text-left text-xs font-semibold hover:bg-indigo-50/70 text-zinc-850 hover:text-indigo-900 transition-colors flex flex-col space-y-0.5 cursor-pointer"
                                              >
                                                <div className="flex justify-between items-center">
                                                  <span className="font-bold text-zinc-900">{p.name}</span>
                                                  <span className="font-mono text-[10px] text-zinc-400 font-bold uppercase">{p.hsnCode}</span>
                                                </div>
                                                <div className="flex justify-between items-center text-[10px] text-zinc-500">
                                                  <span>₹{p.purchasePrice.toFixed(2)} / {p.unit}</span>
                                                  <span className={p.inventory > 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                                                    Stock: {p.inventory}
                                                  </span>
                                                </div>
                                              </button>
                                            ))}
                                          {filteredProducts.filter((p) => {
                                            const query = (productSearchTerms[item.id] || '').toLowerCase();
                                            return !query || p.name.toLowerCase().includes(query) || p.hsnCode.toLowerCase().includes(query);
                                          }).length === 0 && (
                                            <div className="px-4 py-3 text-xs text-zinc-400 italic text-center font-medium">
                                              No matching products
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-zinc-500 font-mono font-medium text-xs">
                                    {serial}
                                  </td>
                                  {/* <td className="px-5 py-3 text-right font-semibold text-zinc-500 font-mono text-xs">
                                    ₹{purchasePrice.toFixed(2)}
                                  </td> */}
                                  {billingDept !== 'Expense' && (
                                    <td className="px-4 py-3 text-center font-semibold text-zinc-500 font-mono text-xs">
                                      {gstRate}%
                                    </td>
                                  )}
                                  <td className="px-4 py-3">
                                    <div className="flex items-center justify-center space-x-1.5">
                                      <input
                                        type="number"
                                        step="any"
                                        min={0.001}
                                        value={item.quantity}
                                        onChange={(e) => handleRowChange(item.id, 'quantity', Number(e.target.value))}
                                        className="w-16 px-2.5 py-1.5 border border-zinc-250 rounded-xl text-right text-xs font-bold text-zinc-950 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/20 focus:border-[#1BA8E6] transition-colors shadow-2xs font-mono"
                                        required
                                      />
                                      <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">{unit}</span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex items-center justify-center space-x-1">
                                      <span className="text-xs font-bold text-zinc-400">₹</span>
                                      <input
                                        type="number"
                                        step="any"
                                        min={0}
                                        value={item.sellingPrice !== undefined ? (item.sellingPrice === 0 ? '' : item.sellingPrice) : (selectedProduct ? (defaultPrice === 0 ? '' : defaultPrice) : '')}
                                        onChange={(e) => {
                                          const val = e.target.value === '' ? 0 : Number(e.target.value);
                                          handleRowChange(item.id, 'sellingPrice', val);
                                        }}
                                        placeholder={defaultPrice ? defaultPrice.toString() : "0.00"}
                                        className="w-20 px-2.5 py-1.5 border border-zinc-250 rounded-xl text-right text-xs font-bold text-zinc-950 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/20 focus:border-[#1BA8E6] transition-colors shadow-2xs font-mono"
                                      />
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-right font-semibold text-zinc-700 font-mono text-xs">
                                    ₹{baseAmount.toFixed(2)}
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex items-center justify-center space-x-1">
                                      <input
                                        type="number"
                                        step="any"
                                        min={0}
                                        max={100}
                                        value={item.discountPercent === undefined ? (item.discount ? Number(((item.discount / (rawTotal || 1)) * 100).toFixed(2)) : '') : (item.discountPercent === 0 ? '' : item.discountPercent)}
                                        onChange={(e) => {
                                          const val = e.target.value === '' ? 0 : Number(e.target.value);
                                          handleRowChange(item.id, 'discountPercent', val);
                                        }}
                                        placeholder="0"
                                        className="w-16 px-2 py-1.5 border border-zinc-250 rounded-xl text-center text-xs font-extrabold text-zinc-950 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/20 focus:border-[#1BA8E6] transition-colors shadow-2xs font-mono"
                                      />
                                      <span className="text-xs font-bold text-zinc-500">%</span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-right font-semibold text-amber-600 font-mono text-xs">
                                    ₹{discountAmount.toFixed(2)}
                                  </td>
                                  <td className="px-4 py-3 text-right font-semibold text-zinc-700 font-mono text-xs">
                                    ₹{rawTotal.toFixed(2)}
                                  </td>
                                  <td className="px-4 py-3 text-right font-black text-emerald-600 font-mono text-xs">
                                    ₹{discountedTotal.toFixed(2)}
                                  </td>
                                  <td className="px-5 py-3 text-center">
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveRow(item.id)}
                                      disabled={billingItems.length === 1}
                                      className="text-red-500 hover:text-red-700 hover:bg-rose-50 disabled:bg-transparent disabled:text-zinc-350 p-1.5 rounded-xl transition-all cursor-pointer"
                                    >
                                      <FiTrash2 className="h-4.5 w-4.5 text-red-650" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr>
                              <td colSpan={billingDept === 'Expense' ? 9 : 10} className="px-5 py-3">
                                <div className="flex flex-wrap justify-between items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={handleAddRow}
                                    className="flex items-center px-3 py-1.5 text-2xs font-bold text-[#1BA8E6] border border-indigo-100 hover:bg-indigo-50/50 rounded-lg transition-all bg-white shadow-2xs cursor-pointer"
                                  >
                                    <FiPlus className="mr-1 h-3 w-3" /> Add Product
                                  </button>
                                  
                                  <div className="flex flex-wrap items-center gap-4">
                                    <div className="flex items-center space-x-2">
                                      <span className="text-zinc-500 font-bold uppercase tracking-wider text-[10px]">Extra Charges (₹):</span>
                                      <input
                                        type="number"
                                        step="any"
                                        min={0}
                                        value={billExtraCharges === 0 ? '' : billExtraCharges}
                                        onChange={(e) => setBillExtraCharges(Number(e.target.value))}
                                        placeholder="0"
                                        className="w-28 px-3 py-1.5 border border-zinc-200 rounded-xl text-right text-xs font-extrabold text-zinc-950 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/15 focus:border-[#1BA8E6] transition-colors shadow-2xs font-mono"
                                      />
                                    </div>

                                    {billingDept !== 'Expense' && (
                                      <div className="flex items-center space-x-2">
                                        <span className="text-zinc-500 font-bold uppercase tracking-wider text-[10px]">Extra GST:</span>
                                        <select
                                          value={billExtraGstRate}
                                          onChange={(e) => setBillExtraGstRate(Number(e.target.value))}
                                          className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-extrabold text-zinc-950 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/15 focus:border-[#1BA8E6] transition-colors shadow-2xs cursor-pointer font-mono"
                                        >
                                          <option value={18}>18% GST</option>
                                          <option value={5}>5% GST</option>
                                          <option value={0}>0% GST</option>
                                        </select>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* Modal Footer */}
                  <div className="p-5 border-t border-zinc-150 bg-zinc-50/30 flex flex-col sm:flex-row justify-between items-center gap-4">
                    <div className="flex flex-wrap items-center gap-5 text-xs text-zinc-500 font-medium">
                      <div>
                        <span>Subtotal: </span>
                        <span className="font-bold text-zinc-800 font-mono">₹{totals.sub.toFixed(2)}</span>
                      </div>
                      <div>
                        <span>Extra: </span>
                        <span className="font-bold text-zinc-800 font-mono">₹{totals.extra.toFixed(2)}</span>
                      </div>
                    </div>

                    <div className="flex items-center space-x-4">
                      <div className="text-right">
                        <span className="text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Grand Total</span>
                        <span className="text-xl font-black text-emerald-600 font-mono">₹{totals.grand.toFixed(2)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIsDailyEntryModalOpen(false);
                          setEditingBillNumber(null);
                        }}
                        className="px-4 py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-500 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={generateBillMutation.isPending || updateBatchSaleMutation.isPending}
                        className="flex items-center px-6 py-2.5 bg-gradient-to-r from-[#0B2747] to-[#133B6B] hover:from-indigo-600 hover:to-indigo-700 disabled:from-zinc-400 disabled:to-zinc-400 text-white font-bold text-sm rounded-xl shadow-md transition-all cursor-pointer"
                      >
                        {(generateBillMutation.isPending || updateBatchSaleMutation.isPending) && (
                          <FiLoader className="mr-2 animate-spin" />
                        )}
                        {editingBillNumber ? 'Save Changes' : 'Save'}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Bills List Tab */}
      {activeTab === 'bills' && (
        <div className="space-y-6 animate-in fade-in duration-300 no-print">
          {selectedClientForBills === null ? (
            // ==========================================
            // MASTER SCREEN: CLIENT DUES SUMMARY LIST
            // ==========================================
            <>
            
              {/* Toolbar & Search */}
              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm flex flex-col sm:flex-row gap-4 items-center justify-between">
                <div className="relative w-full sm:w-80">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-500">
                    <FiSearch className="h-4 w-4" />
                  </span>
                  <input
                    type="text"
                    placeholder="Search customer name..."
                    value={billSearchQuery}
                    onChange={(e) => setBillSearchQuery(e.target.value)}
                    className="pl-9 pr-4 py-2 border border-zinc-200 rounded-xl text-xs w-full focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors text-zinc-800 placeholder-zinc-500 font-medium bg-white"
                  />
                </div>
                
                {/* Stats summary badges */}
                <div className="flex space-x-6 text-xs text-zinc-500 font-medium">
                  <div>
                    <span>Total Outstanding Dues: </span>
                    <span className="font-bold text-rose-600 font-mono">
                      ₹{Math.round(
                        salesHistoryList
                          .filter((s) => !s.isPaid && (ledgerDeptTab === 'ALL' || s.product?.productFrom === ledgerDeptTab))
                          .reduce((sum, s) => sum + (s.amount + s.extraCharges - (s.receivedAmount || 0)), 0)
                      )}
                    </span>
                  </div>
                  <div>
                    <span>Pending Bills: </span>
                    <span className="font-bold text-zinc-800 font-mono">
                      {salesHistoryList.filter((s) => !s.isPaid && (ledgerDeptTab === 'ALL' || s.product?.productFrom === ledgerDeptTab)).length}
                    </span>
                  </div>
                </div>
              </div>

              {/* Client Summary Table */}
              <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
                <div className="p-6 border-b border-zinc-150 flex flex-wrap justify-between items-center bg-zinc-50/20 gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Customer Accounts Dues</h3>
                    <p className="text-xs text-zinc-500 mt-1">Outstanding balances, invoice count, and credit terms status per customer.</p>
                  </div>
                  <button
                    onClick={() => {
                      const summaryData = (clients || []).map((client) => {
                        const clientSales = salesHistoryList.filter(
                          (s) =>
                            (Number(s.clientId) === Number(client.id) || Number(s.client?.id) === Number(client.id)) &&
                            (ledgerDeptTab === 'ALL' || s.product?.productFrom === ledgerDeptTab)
                        );
                        const dueSales = clientSales.filter(
                          (s) => !s.isPaid && Math.round((s.amount + s.extraCharges) - (s.receivedAmount || 0)) > 0
                        );
                        const gstDue = dueSales.filter((s) => s.product?.productFrom === 'GST').reduce(
                          (acc, curr) => acc + Math.max(0, (curr.amount + curr.extraCharges) - (curr.receivedAmount || 0)),
                          0
                        );
                        const expenseDue = dueSales.filter((s) => s.product?.productFrom === 'Expense').reduce(
                          (acc, curr) => acc + Math.max(0, (curr.amount + curr.extraCharges) - (curr.receivedAmount || 0)),
                          0
                        );
                        const totalDue = dueSales.reduce(
                          (acc, curr) => acc + Math.max(0, (curr.amount + curr.extraCharges) - (curr.receivedAmount || 0)),
                          0
                        );
                        const pendingCount = dueSales.length;
                        const hasOverdue = dueSales.some((s) => {
                          const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
                          const limitDays = s.client?.maxDueDays || client.maxDueDays || 30;
                          return totalDays > limitDays;
                        });
                        return { client, pendingCount, gstDue, expenseDue, totalDue, hasOverdue };
                      }).filter((cs) => cs.client.name.toLowerCase().includes(billSearchQuery.toLowerCase()))
                        .sort((a, b) => b.totalDue - a.totalDue);

                      exportCustomerDuesToExcel(summaryData, ledgerDeptTab);
                    }}
                    className="flex items-center px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold rounded-xl transition-all shadow-md cursor-pointer border border-transparent"
                  >
                    <FiDownload className="mr-1.5 h-3.5 w-3.5" /> Export All Customer Due Payment Data
                  </button>
                </div>

                {clientsLoading || salesLoading ? (
                  <div className="p-12 text-center text-zinc-400">
                    <FiLoader className="animate-spin h-6 w-6 mx-auto mb-2 text-indigo-500" />
                    <span className="text-xs font-semibold text-zinc-500">Loading accounts summary...</span>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                      <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                        <tr>
                          <th className="px-3 py-2 text-left">Customer Name</th>
                          <th className="px-3 py-2 text-center">Outstanding Bills</th>
                          <th className="px-3 py-2 text-right">GST Due</th>
                          <th className="px-3 py-2 text-right">Expense Due</th>
                          <th className="px-3 py-2 text-right">Total Due Payment</th>
                          <th className="px-3 py-2 text-center">Allowed Terms Limit</th>
                          <th className="px-3 py-2 text-center">Credit Status</th>
                          <th className="px-3 py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                        {(() => {
                          const clientBillsSummary = (clients || []).map((client) => {
                            const clientSales = salesHistoryList.filter(
                              (s) =>
                                (Number(s.clientId) === Number(client.id) || Number(s.client?.id) === Number(client.id)) &&
                                (ledgerDeptTab === 'ALL' || s.product?.productFrom === ledgerDeptTab)
                            );
                            const dueSales = clientSales.filter(
                              (s) => !s.isPaid && Math.round((s.amount + s.extraCharges) - (s.receivedAmount || 0)) > 0
                            );
                            const gstDue = dueSales.filter((s) => s.product?.productFrom === 'GST').reduce(
                              (acc, curr) => acc + Math.max(0, (curr.amount + curr.extraCharges) - (curr.receivedAmount || 0)),
                              0
                            );
                            const expenseDue = dueSales.filter((s) => s.product?.productFrom === 'Expense').reduce(
                              (acc, curr) => acc + Math.max(0, (curr.amount + curr.extraCharges) - (curr.receivedAmount || 0)),
                              0
                            );
                            const totalDue = dueSales.reduce(
                              (acc, curr) => acc + Math.max(0, (curr.amount + curr.extraCharges) - (curr.receivedAmount || 0)),
                              0
                            );
                            const pendingCount = dueSales.length;

                            // Check if overdue
                            const hasOverdue = dueSales.some((s) => {
                              const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
                              const limitDays = s.client?.maxDueDays || client.maxDueDays || 30;
                              return totalDays > limitDays;
                            });

                            return { client, pendingCount, gstDue, expenseDue, totalDue, hasOverdue };
                          });

                          const filteredSummary = clientBillsSummary.filter((cs) =>
                            cs.client.name.toLowerCase().includes(billSearchQuery.toLowerCase())
                          );

                          const sortedSummary = [...filteredSummary].sort((a, b) => b.totalDue - a.totalDue);

                          if (sortedSummary.length === 0) {
                            return (
                              <tr>
                                <td colSpan={8} className="px-6 py-12 text-center text-zinc-500 font-semibold">
                                  No client records match the search lookup.
                                </td>
                              </tr>
                            );
                          }

                          return sortedSummary.map(({ client, pendingCount, gstDue, expenseDue, totalDue, hasOverdue }) => (
                            <tr key={client.id} className="hover:bg-zinc-50/10 transition-colors">
                              <td className="px-3 py-2 text-left">
                                <button
                                  onClick={() => {
                                    setSelectedClientForBills(client);
                                    setCheckedInvoices({});
                                    setBillSearchQuery('');
                                    setBillStatusFilter('ALL');
                                  }}
                                  className="text-sm font-bold text-zinc-900 hover:text-[#1BA8E6] transition-colors cursor-pointer text-left focus:outline-none"
                                >
                                  {client.name}
                                </button>
                                <div className="text-[10px] text-zinc-400 font-mono mt-0.5">{client.mobileNumber}</div>
                              </td>
                              <td className="px-3 py-2 text-center font-mono text-xs">
                                <span className={`font-semibold ${pendingCount > 0 ? 'text-zinc-900 font-bold' : 'text-zinc-400'}`}>
                                  {pendingCount}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-xs text-indigo-700 font-bold">
                                {formatCurrency(gstDue)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-xs text-teal-700 font-bold">
                                {formatCurrency(expenseDue)}
                              </td>
                              <td className="px-3 py-2 text-right font-bold font-mono text-xs text-zinc-900">
                                {formatCurrency(totalDue)}
                              </td>
                              <td className="px-3 py-2 text-center text-zinc-600 font-mono text-xs">
                                {client.maxDueDays}
                              </td>
                              <td className="px-3 py-2 text-center">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border ${
                                    pendingCount === 0
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                      : hasOverdue
                                      ? 'bg-rose-100 text-rose-800 border-rose-200'
                                      : 'bg-amber-100 text-amber-800 border-amber-200'
                                  }`}
                                >
                                  {pendingCount === 0 ? 'Clear' : hasOverdue ? 'Overdue' : 'Due'}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right">
                                <button
                                  onClick={() => {
                                    setSelectedClientForBills(client);
                                    setCheckedInvoices({});
                                    setBillSearchQuery('');
                                    setBillStatusFilter('ALL');
                                  }}
                                  className="text-xs font-bold text-[#1BA8E6] hover:text-indigo-800 hover:underline transition-all cursor-pointer"
                                >
                                  View &rarr;
                                </button>
                              </td>
                            </tr>
                          ));
                        })()}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            // ==========================================
            // DETAIL SCREEN: CLIENT BILLS DETAILED LEDGER
            // ==========================================
            <>
              {/* Back Button Toolbar & Client Header card */}
              <div className="flex flex-col gap-4">
                {/* Account Summary Section */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 mt-6">
                <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-4">Account Summary Statement</h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Total Invoiced */}
                  <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-2xs">
                    <span className="text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Total Invoiced (Debits)</span>
                    <span className="text-xl font-extrabold text-zinc-800 font-mono">
                      {formatCurrency(totalInvoiced)}
                    </span>
                  </div>
                  
                  {/* Total Received */}
                  <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-2xs">
                    <span className="text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Total Received (Credits)</span>
                    <span className="text-xl font-extrabold text-emerald-600 font-mono">
                      {formatCurrency(totalReceived)}
                    </span>
                  </div>
                  
                  {/* Net Outstanding */}
                  <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-2xs">
                    <span className="text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Total Due Payment</span>
                    <span className="text-xl font-extrabold text-rose-600 font-mono">
                      {formatCurrency(accountSummaryDue)}
                    </span>
                  </div>
                </div>
              </div>
              
                <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-zinc-200 pb-4 gap-3">
                  <div className="flex items-center space-x-3">
                    <button
                      onClick={() => {
                        setSelectedClientForBills(null);
                        setCheckedInvoices({});
                        setBillSearchQuery('');
                        setBillStatusFilter('ALL');
                        setLedgerDeptTab('ALL');
                      }}
                      className="px-3 py-1.5 border border-zinc-200 hover:bg-zinc-50 text-zinc-700 text-xs font-bold rounded-xl transition-colors cursor-pointer bg-white"
                    >
                      &larr; Back to Summary
                    </button>
                    <div>
                      <h2 className="text-base font-black text-zinc-900 uppercase tracking-wide">
                        {selectedClientForBills.name} Invoices
                      </h2>
                      <p className="text-[10px] text-zinc-500 mt-0.5">
                        Allowed term: {selectedClientForBills.maxDueDays} Days &bull; {selectedClientForBills.address}
                      </p>
                    </div>
                  </div>
                  
                  {/* Quick stats & Record Payment button */}
                  <div className="flex items-center space-x-3">
                    <button
                      onClick={() => {
                        if (selectedClientForBills) {
                          setBulkForm({
                            clientId: selectedClientForBills.id.toString(),
                            month: new Date().toISOString().slice(0, 7),
                            totalAmount: '',
                            receivedAmount: '',
                            department: ledgerDeptTab !== 'ALL' ? (ledgerDeptTab as 'GST' | 'Expense') : 'GST',
                          });
                          setBulkClientSearch(selectedClientForBills.name);
                        }
                        setBulkFormError('');
                        setIsBulkModalOpen(true);
                      }}
                      className="flex items-center px-4 py-2 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 border border-zinc-200/80 rounded-xl shadow-2xs transition-all cursor-pointer"
                    >
                      <FiPlus className="mr-1.5 h-4 w-4 text-[#1BA8E6]" /> Bulk Monthly Entry
                    </button>

                    <button
                      onClick={() => {
                        setPaymentForm({ amount: '', paymentType: 'Cash', department: ledgerDeptTab !== 'ALL' ? (ledgerDeptTab as 'GST' | 'Expense') : 'GST', date: getTodayDateString(), summary: '', targetBillNumber: '' });
                        setPaymentError('');
                        setPaymentSuccess('');
                        setIsPaymentModalOpen(true);
                      }}
                      className="flex items-center px-4 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl shadow hover:shadow transition-all cursor-pointer"
                    >
                      <FiPlus className="mr-1 h-3.5 w-3.5" /> Record Payment Received
                    </button>

                    <div className="text-right">
                      <span className="text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Customer Outstanding</span>
                      <span className="text-lg font-black text-rose-600 font-mono">
                        {formatCurrency(salesHistoryList
                          .filter((s) => (Number(s.clientId) === Number(selectedClientForBills.id) || Number(s.client?.id) === Number(selectedClientForBills.id)) && !s.isPaid && (ledgerDeptTab === 'ALL' || s.product?.productFrom === ledgerDeptTab))
                          .reduce((sum, s) => sum + (s.amount + s.extraCharges - (s.receivedAmount || 0)), 0))}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Filter and Checkbox Bulk Toolbar */}
                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm flex flex-col lg:flex-row gap-4 items-center justify-between">
                  {/* Left: filters */}
                  <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
                    
                    {/* Department Tabs */}
                    <div className="flex bg-zinc-100 p-1 rounded-xl items-center border border-zinc-200 shadow-inner">
                      {['ALL', 'GST', 'Expense'].map((tab) => (
                        <button
                          key={tab}
                          onClick={() => setLedgerDeptTab(tab as any)}
                          className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                            ledgerDeptTab === tab
                              ? 'bg-white text-zinc-900 shadow-sm border-b border-zinc-200'
                              : 'text-zinc-500 hover:text-zinc-700 hover:bg-zinc-200/50'
                          }`}
                        >
                          {tab === 'ALL' ? 'All Bills' : tab}
                        </button>
                      ))}
                    </div>

                    <div className="relative flex-1 md:flex-initial">
                      <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
                        <FiSearch className="h-4 w-4" />
                      </span>
                      <input
                        type="text"
                        placeholder="Search Bill No or Product..."
                        value={billSearchQuery}
                        onChange={(e) => setBillSearchQuery(e.target.value)}
                        className="pl-9 pr-4 py-2 border border-zinc-200 rounded-xl text-xs w-full md:w-56 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors text-zinc-800 placeholder-zinc-500 font-medium bg-white"
                      />
                    </div>

                    <select
                      value={billStatusFilter}
                      onChange={(e) => setBillStatusFilter(e.target.value)}
                      className="px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white text-zinc-800 font-semibold focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-all cursor-pointer"
                    >
                      <option value="ALL">All Payments</option>
                      <option value="PAID">PAID only</option>
                      <option value="DUE">DUE only</option>
                    </select>
                  </div>

                  {/* Right: Checked Bulk action buttons */}
                  {(() => {
                    const checkedList = clientInvoices.filter((s) => checkedInvoices[s.id]);
                    const checkedCount = checkedList.length;

                    return (
                      <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-end">
                        {checkedCount > 0 && (
                          <span className="text-2xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-1 rounded-lg">
                            {checkedCount} Selected
                          </span>
                        )}
                        
                        <button
                          onClick={shareWhatsAppLedger}
                          className="flex items-center px-3 py-1.5 border border-zinc-200 hover:border-emerald-250 hover:bg-emerald-50/20 text-emerald-700 bg-white text-2xs font-bold rounded-xl transition-all shadow-2xs cursor-pointer"
                        >
                          <FiShare2 className="mr-1 h-3 w-3" /> WhatsApp Statement
                        </button>

                        <button
                          onClick={exportLedgerReportToExcel}
                          className="flex items-center px-3 py-1.5 border border-zinc-200 hover:border-emerald-250 hover:bg-emerald-50/20 text-emerald-700 bg-white text-2xs font-bold rounded-xl transition-all shadow-2xs cursor-pointer"
                        >
                          <FiDownload className="mr-1 h-3 w-3" /> Export Excel
                        </button>

                        <button
                          onClick={() => setIsLedgerReportModalOpen(true)}
                          className="flex items-center px-3 py-1.5 border border-zinc-200 hover:border-indigo-200 hover:bg-indigo-50/20 text-indigo-700 bg-white text-2xs font-bold rounded-xl transition-all shadow-2xs cursor-pointer"
                        >
                          <FiPrinter className="mr-1 h-3 w-3" /> Print Ledger / PDF
                        </button>

                        <button
                          onClick={() => handleBulkTogglePayment(true)}
                          disabled={checkedCount === 0 || isBulkProcessing}
                          className="px-3 py-1.5 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 disabled:opacity-40 disabled:hover:bg-emerald-50 bg-white text-2xs font-bold rounded-xl transition-all shadow-2xs cursor-pointer"
                        >
                          Mark PAID
                        </button>

                        <button
                          onClick={() => handleBulkTogglePayment(false)}
                          disabled={checkedCount === 0 || isBulkProcessing}
                          className="px-3 py-1.5 border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 disabled:opacity-40 disabled:hover:bg-rose-50 bg-white text-2xs font-bold rounded-xl transition-all shadow-2xs cursor-pointer"
                        >
                          Mark DUE
                        </button>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Invoices List Table */}
              <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
                <div className="p-5 border-b border-zinc-150 flex justify-between items-center bg-zinc-50/20">
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Invoices &amp; Debit Register</h3>
                    <p className="text-xs text-zinc-500 mt-1">Detailed list of customer invoices and debits added from the daily entry.</p>
                  </div>
                </div>
                {groupedClientInvoices.length === 0 ? (
                  <div className="p-12 text-center text-zinc-550 text-sm font-semibold">
                    No client invoices match the filters.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                      <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                        <tr>
                          <th className="px-5 py-4 w-12 text-center">
                            <input
                              type="checkbox"
                              checked={clientInvoices.length > 0 && clientInvoices.every((s) => checkedInvoices[s.id])}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                const updated = { ...checkedInvoices };
                                clientInvoices.forEach((s) => {
                                  updated[s.id] = checked;
                                });
                                setCheckedInvoices(updated);
                              }}
                              className="rounded border-zinc-300 text-[#1BA8E6] focus:ring-[#1BA8E6] cursor-pointer h-3.5 w-3.5"
                            />
                          </th>
                          <th className="px-3 py-2">Bill No</th>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Product Specs</th>
                          <th className="px-3 py-2 text-right font-semibold">Quantity (mtr)</th>
                          <th className="px-3 py-2 text-right font-semibold">Raw Total</th>
                          <th className="px-3 py-2 text-right font-semibold">Discount</th>
                          <th className="px-3 py-2 text-right font-semibold">Discounted Total</th>
                          <th className="px-3 py-2 text-right font-semibold">Extra Charges</th>
                          <th className="px-3 py-2 text-right font-semibold">Total Price</th>
                          <th className="px-3 py-2 text-right font-semibold">Received</th>
                          <th className="px-3 py-2 text-right font-semibold">Due</th>
                          <th className="px-3 py-2 text-center font-semibold">Days Elapsed</th>
                          <th className="px-3 py-2 text-center font-semibold">Credit Limit</th>
                          <th className="px-3 py-2 text-center font-semibold">Payment Status</th>
                          <th className="px-3 py-2 text-right font-semibold">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                        {groupedClientInvoices.map((group) => {
                          const isBulk = group.billNumber?.startsWith('BULK') || group.items.some((i: any) => (i.product?.name || '').toLowerCase().includes('bulk'));
                          const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(group.date).getTime()) / (1000 * 60 * 60 * 24)));
                          const limitDays = selectedClientForBills?.maxDueDays || group.items[0]?.client?.maxDueDays || 30;
                          const daysElapsed = group.isPaid ? 0 : Math.max(0, totalDays - limitDays);
                          const isOverdue = !group.isPaid && daysElapsed > 0;
                          const isGroupChecked = group.items.length > 0 && group.items.every((s) => checkedInvoices[s.id]);

                          return (
                            <tr key={group.items[0]?.id ? `client_bill_${group.items[0].id}` : (group.billNumber || 'bill_group')} className="hover:bg-zinc-50/10 transition-colors">
                              <td className="px-5 py-4 text-center align-top">
                                <input
                                  type="checkbox"
                                  checked={isGroupChecked}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    const updated = { ...checkedInvoices };
                                    group.items.forEach((s) => {
                                      updated[s.id] = checked;
                                    });
                                    setCheckedInvoices(updated);
                                  }}
                                  className="rounded border-zinc-300 text-[#1BA8E6] focus:ring-[#1BA8E6] cursor-pointer h-3.5 w-3.5"
                                />
                              </td>
                              <td className="px-3 py-2 font-mono font-bold text-zinc-900 text-xs align-top">
                                {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `#${group.billNumber}`}
                              </td>
                              <td className="px-3 py-2 text-zinc-500 font-mono text-xs align-top whitespace-nowrap">
                                {formatDate(group.date)}
                              </td>
                              <td className="px-3 py-2 font-medium text-zinc-700 align-top">
                                {isBulk ? (
                                  'Bulk Monthly Sale'
                                ) : group.items.length === 1 ? (
                                  <div>
                                    <div className="font-bold text-zinc-900">{group.items[0].product?.name || 'Product'}</div>
                                    <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-zinc-100 text-zinc-500 mt-0.5 border border-zinc-200/50">
                                      {group.items[0].product?.productFrom}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="space-y-1">
                                    <div className="flex items-center space-x-1.5">
                                      <span className="text-[11px] font-extrabold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                                        {group.items.length} Products Combined
                                      </span>
                                    </div>
                                    <div className="space-y-0.5 pl-1 border-l-2 border-indigo-200 max-h-40 overflow-y-auto">
                                      {group.items.map((item: any) => (
                                        <div key={item.id} className="text-xs">
                                          <span className="font-bold text-zinc-800">{item.product?.name || 'Product'}</span>
                                          <span className="text-[10px] font-mono text-zinc-400 ml-1">({item.product?.productFrom})</span>
                                          <span className="text-[11px] font-semibold text-zinc-500 ml-1.5">({item.quantity} {item.product?.unit || 'mtr'}s)</span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-xs align-top">
                                {isBulk ? (
                                  <span className="text-zinc-400 font-normal">-</span>
                                ) : group.items.length === 1 ? (
                                  group.items[0].quantity
                                ) : (
                                  <div>
                                    <div>{group.totalQuantity} total</div>
                                    <div className="text-[10px] font-normal text-zinc-400 font-sans">({group.items.length} items)</div>
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-xs align-top">
                                {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${Math.round(group.totalRawTotal)}`}
                              </td>
                              <td className="px-3 py-2 text-right text-zinc-900 font-mono text-xs align-top">
                                {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${Math.round(group.totalDiscount)}`}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-zinc-900 font-mono text-xs align-top">
                                {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${Math.round(group.totalDiscountedAmount)}`}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-xs align-top">
                                {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${Math.round(group.totalExtraCharges)}`}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-zinc-900 font-mono text-xs align-top">
                                ₹{Math.round(group.totalPrice)}
                              </td>
                              <td className="px-3 py-2 text-right font-bold font-mono text-xs text-emerald-600 align-top">
                                ₹{Math.round(group.receivedAmount)}
                              </td>
                              <td className="px-3 py-2 text-right font-bold font-mono text-xs text-rose-600 align-top">
                                ₹{Math.round(group.dueAmount)}
                              </td>
                              <td className={`px-3 py-2 text-center font-mono font-bold text-xs align-top ${isOverdue ? 'text-rose-600' : 'text-zinc-500'}`}>
                                {daysElapsed} day(s)
                              </td>
                              <td className="px-3 py-2 text-center font-mono font-medium text-xs text-zinc-500 align-top">
                                {selectedClientForBills?.maxDueDays || 30} Days
                              </td>
                              <td className="px-3 py-2 text-center align-top">
                                <button
                                  onClick={async () => {
                                    const saleIds = group.items.map((i: any) => i.id);
                                    await axios.put('/api/sales', { saleIds, isPaid: !group.isPaid });
                                    queryClient.invalidateQueries({ queryKey: ['sales-history'] });
                                    queryClient.invalidateQueries({ queryKey: ['clients'] });
                                    queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
                                    queryClient.invalidateQueries({ queryKey: ['ledgers'] });
                                  }}
                                  className={`px-3 py-1 text-[10px] font-bold rounded-full border transition-all cursor-pointer inline-flex items-center space-x-1 ${
                                    group.isPaid
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                      : 'bg-rose-100 text-rose-800 border-rose-200'
                                  }`}
                                  title="Click to toggle payment status for this bill"
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${group.isPaid ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                                  <span>{group.isPaid ? 'PAID' : 'DUE'}</span>
                                </button>
                              </td>
                              <td className="px-3 py-2 text-right no-print align-top">
                                <div className="flex items-center justify-end space-x-1.5">
                                  <button
                                    onClick={() => openEditSale(group)}
                                    className="p-1.5 border border-zinc-200 hover:border-blue-300 hover:bg-blue-50/20 text-blue-600 rounded-xl transition-all bg-white shadow-2xs cursor-pointer"
                                    title="Edit Sale Entry Details"
                                  >
                                    <FiEdit className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => shareWhatsApp(group.items[0])}
                                    className="p-1.5 border border-zinc-200 hover:border-emerald-300 hover:bg-emerald-50/20 text-emerald-600 rounded-xl transition-all bg-white shadow-2xs cursor-pointer"
                                    title="Share Invoice on WhatsApp"
                                  >
                                    <FiShare2 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => setInvoiceSales(group.items)}
                                    className="p-1.5 border border-zinc-200 hover:border-indigo-300 hover:bg-indigo-50/20 text-[#1BA8E6] rounded-xl transition-all bg-white shadow-2xs cursor-pointer"
                                    title="View / Print Invoice"
                                  >
                                    <FiFileText className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteGroupedSale(group)}
                                    className="p-1.5 border border-zinc-200 hover:border-rose-300 hover:bg-rose-50/20 text-rose-600 rounded-xl transition-all bg-white shadow-2xs cursor-pointer"
                                    title="Delete Sale Entry"
                                  >
                                    <FiTrash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Payments Received List Table */}
              <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden mt-6">
                <div className="p-5 border-b border-zinc-150 flex justify-between items-center bg-zinc-50/20">
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Payments Received &amp; Credit Register</h3>
                    <p className="text-xs text-zinc-500 mt-1">Detailed list of recorded payments and manual credits for this customer.</p>
                  </div>
                </div>

                {ledgersLoading ? (
                  <div className="p-12 text-center text-zinc-400">
                    <FiLoader className="animate-spin h-6 w-6 mx-auto mb-2 text-indigo-500" />
                    <span className="text-xs font-semibold text-zinc-500">Loading payment logs...</span>
                  </div>
                ) : (() => {
                  const creditLedgers = clientLedgers.filter((l: any) => l.type === 'CREDIT');
                  if (creditLedgers.length === 0) {
                    return (
                      <div className="p-12 text-center text-zinc-550 text-sm font-semibold">
                        No received payments recorded for this client.
                      </div>
                    );
                  }

                  return (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                        <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                          <tr>
                            <th className="px-3 py-2">Date</th>
                            <th className="px-3 py-2">Payment ID</th>
                            <th className="px-3 py-2 text-right font-semibold">Amount Received</th>
                            <th className="px-3 py-2">Summary / Details</th>
                            <th className="px-3 py-2">Recorded By</th>
                            <th className="px-3 py-2 text-right font-semibold">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                          {creditLedgers.map((item: any) => (
                            <tr key={item.id} className="hover:bg-zinc-50/10 transition-colors">
                              <td className="px-3 py-2 text-zinc-500 font-mono text-xs">
                                {formatDateShort(item.date)}
                              </td>
                              <td className="px-3 py-2 font-mono font-bold text-zinc-900 text-xs">
                                #PAY-{item.id}
                              </td>
                              <td className="px-3 py-2 text-right font-bold font-mono text-xs text-emerald-700">
                                ₹{Math.round(item.amount)}
                              </td>
                              <td className="px-3 py-2 text-zinc-600 max-w-xs truncate" title={item.summary}>
                                {item.summary || <span className="text-zinc-400 italic text-2xs">No notes provided</span>}
                              </td>
                              <td className="px-3 py-2 text-zinc-500 text-xs">
                                <span className="flex items-center space-x-1">
                                  <FiUser className="h-3 w-3 text-zinc-400" />
                                  <span>{item.user?.name || 'Operator'}</span>
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right text-xs">
                                <div className="flex items-center justify-end space-x-1">
                                  <button
                                    onClick={() => {
                                      setEditingPayment(item);
                                      setEditPaymentForm({
                                        id: item.id,
                                        amount: String(item.amount),
                                        date: item.date ? toYYYYMMDD(item.date) : '',
                                        summary: item.summary || '',
                                        department: item.department || 'GST',
                                      });
                                    }}
                                    className="p-1 text-zinc-500 hover:text-[#1BA8E6] hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                                    title="Edit Payment Log"
                                  >
                                    <FiEdit className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
              </div>

              
            </>
          )}
        </div>
      )}

      {/* 4. Clients Directory Tab */}
      {activeTab === 'clients' && (
        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden animate-in fade-in duration-300">
          <div className="p-6 border-b border-zinc-100 flex flex-wrap justify-between items-center gap-4 bg-zinc-50/20">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Client Directory</h3>
              <p className="text-xs text-zinc-400 mt-1">Directory of system accounts and active billing terms.</p>
            </div>
            <button
              onClick={() => setIsClientModalOpen(true)}
              className="flex items-center px-4 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 rounded-xl shadow-sm hover:shadow transition-all cursor-pointer"
            >
              <FiPlus className="mr-1.5 h-4 w-4" /> Add Customer
            </button>
          </div>

          {clientsLoading ? (
            <div className="p-12 text-center text-zinc-400">
              <FiLoader className="animate-spin h-6 w-6 mx-auto mb-2 text-indigo-500" />
              <span className="text-xs font-semibold text-zinc-500">Loading directory...</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                  <tr>
                    <th className="px-3 py-2">Customer Name</th>
                    <th className="px-3 py-2">Mobile Number</th>
                    <th className="px-3 py-2">Billing Address</th>
                    <th className="px-3 py-2">State</th>
                    <th className="px-3 py-2">Pincode</th>
                    <th className="px-3 py-2 text-right font-semibold">Max Due Days</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                  {clients?.map((c) => (
                    <tr key={c.id} className="hover:bg-zinc-50/10 transition-colors">
                      <td className="px-3 py-2 font-bold text-zinc-900">{c.name}</td>
                      <td className="px-3 py-2 text-zinc-500 font-medium text-xs">{c.mobileNumber}</td>
                      <td className="px-3 py-2 text-zinc-500 text-xs">{c.address}</td>
                      <td className="px-3 py-2 text-zinc-700 text-xs font-semibold">{c.state}</td>
                      <td className="px-3 py-2 text-zinc-700 font-mono text-xs">{c.pincode}</td>
                      <td className="px-3 py-2 text-right font-bold text-zinc-800 font-mono text-xs">
                        {c.maxDueDays} Days
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 5. Products Catalog Tab */}
      {activeTab === 'products' && (
        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden animate-in fade-in duration-300">
          <div className="p-6 border-b border-zinc-100 flex flex-wrap justify-between items-center gap-4 bg-zinc-50/20">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Product Catalog</h3>
              <p className="text-xs text-zinc-400 mt-1">Manage specifications, pricing levels, and stock balances.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const sortedProducts = [...(products || [])].sort((a, b) => {
                    const nameComp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
                    if (nameComp !== 0) return nameComp;
                    return a.hsnCode.localeCompare(b.hsnCode, undefined, { numeric: true, sensitivity: 'base' });
                  });
                  exportProductsToExcel(
                    sortedProducts,
                    'ALL',
                    `Products_Catalog_${new Date().toISOString().slice(0, 10)}.xlsx`
                  );
                }}
                className="flex items-center px-3.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 rounded-xl shadow-2xs transition-all cursor-pointer whitespace-nowrap"
              >
                <FiDownload className="mr-1.5 h-4 w-4 text-emerald-600" /> Export Excel
              </button>
              <button
              onClick={() => {
                setEditingProduct(null);
                setProductForm({
                  name: '',
                  hsnCode: '',
                  purchasePrice: '',
                  sellingPrice: '',
                  gstRate: 18,
                  unit: 'mtr',
                  productFrom: 'GST',
                  inventory: ''
                });
                setIsProductModalOpen(true);
              }}
              className="flex items-center px-4 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 rounded-xl shadow-sm hover:shadow transition-all cursor-pointer"
            >
              <FiPlus className="mr-1.5 h-4 w-4" /> Add Product
            </button>
            </div>
          </div>

          {productsLoading ? (
            <div className="p-12 text-center text-zinc-400">
              <FiLoader className="animate-spin h-6 w-6 mx-auto mb-2 text-indigo-500" />
              <span className="text-xs font-semibold text-zinc-500">Loading catalog...</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                  <tr>
                    <th className="px-3 py-2">HSN Code</th>
                    <th className="px-3 py-2">Product Name</th>
                    <th className="px-3 py-2 text-right font-semibold">Purchase Price</th>
                    <th className="px-3 py-2 text-right font-semibold">Selling Price</th>
                    <th className="px-3 py-2 text-center font-semibold">GST</th>
                    <th className="px-3 py-2">Company</th>
                    <th className="px-3 py-2 text-right font-semibold">Inventory Level</th>
                    <th className="px-3 py-2 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                  {products?.map((prod) => (
                    <tr key={prod.id} className="hover:bg-zinc-50/10 transition-colors">
                      <td className="px-3 py-2 font-mono font-bold text-zinc-500 text-xs">{prod.hsnCode}</td>
                      <td className="px-3 py-2 font-bold text-zinc-900">{prod.name}</td>
                      <td className="px-3 py-2 text-right font-semibold text-zinc-800 font-mono">
                        ₹{prod.purchasePrice.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-zinc-800 font-mono">
                        ₹{(prod.sellingPrice || 0).toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-zinc-850 text-xs">
                        {prod.productFrom === 'Expense' ? '-' : `${prod.gstRate ?? 18}%`}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                            prod.productFrom === 'GST'
                              ? 'bg-blue-100 text-blue-800 border-blue-200'
                              : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          }`}
                        >
                          {prod.productFrom}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <span
                          className={`font-semibold text-xs ${
                            prod.inventory < 10 ? 'text-rose-600 font-bold bg-rose-50 border border-rose-100 px-1.5 py-0.5 rounded-md' : 'text-zinc-700'
                          }`}
                        >
                          {prod.inventory} {prod.unit}s
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          onClick={() => openEditProduct(prod)}
                          className="text-xs font-semibold text-zinc-400 hover:text-[#1BA8E6] underline hover:no-underline transition-colors cursor-pointer"
                        >
                          Update
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'ledgers' && (
        <LedgersTab clients={clients || []} />
      )}

      {/* Printable Invoice Overlay Modal */}
      {invoiceSales && (
        <InvoiceModal sales={invoiceSales} onClose={() => setInvoiceSales(null)} />
      )}

      {isLedgerReportModalOpen && selectedClientForBills && (
        <LedgerReportModal
          client={selectedClientForBills}
          sales={clientInvoices}
          ledgers={clientLedgers}
          totalInvoiced={totalInvoiced}
          totalReceived={totalReceived}
          totalDuePayment={accountSummaryDue}
          department={ledgerDeptTab !== 'ALL' ? ledgerDeptTab : undefined}
          onClose={() => setIsLedgerReportModalOpen(false)}
        />
      )}

      {/* Product Creation/Edition Modal */}
      {isProductModalOpen && (
        <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl border border-zinc-100 shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/50">
              <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">
                {editingProduct ? 'Update Product' : 'Add New Product'}
              </h4>
              <button
                onClick={() => setIsProductModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-800 text-xl font-bold transition-colors cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setProductError('');
                const pPrice = Number(productForm.purchasePrice) || 0;
                const sPrice = Number(productForm.sellingPrice) || 0;
                const inv = Number(productForm.inventory) || 0;

                if (!productForm.name || !productForm.hsnCode) {
                  setProductError('Product name and HSN code are required');
                  return;
                }

                if (editingProduct) {
                  updateProductMutation.mutate({
                    id: editingProduct.id,
                    name: productForm.name,
                    hsnCode: productForm.hsnCode,
                    purchasePrice: pPrice,
                    sellingPrice: sPrice,
                    gstRate: productForm.productFrom === 'Expense' ? 0 : (Number(productForm.gstRate) || 18),
                    unit: productForm.unit || 'mtr',
                    productFrom: productForm.productFrom,
                    inventory: inv,
                  });
                } else {
                  createProductMutation.mutate({
                    name: productForm.name,
                    hsnCode: productForm.hsnCode,
                    purchasePrice: pPrice,
                    sellingPrice: sPrice,
                    gstRate: productForm.productFrom === 'Expense' ? 0 : (Number(productForm.gstRate) || 18),
                    unit: productForm.unit || 'mtr',
                    productFrom: productForm.productFrom,
                    inventory: inv,
                  });
                }
              }}
              className="p-6 space-y-4"
            >
              {productError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {productError}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Product Name
                </label>
                <input
                  type="text"
                  value={productForm.name}
                  onChange={(e) => setProductForm({ ...productForm, name: toTitleCase(e.target.value) })}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  HSN Code
                </label>
                <input
                  type="text"
                  value={productForm.hsnCode}
                  onChange={(e) => setProductForm({ ...productForm, hsnCode: e.target.value })}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-mono font-bold text-zinc-800"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Purchase Price (₹)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="0"
                    value={productForm.purchasePrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== '' && Number(val) < 0) return;
                      setProductForm({ ...productForm, purchasePrice: val });
                    }}
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Measuring Unit
                  </label>
                  <input
                    type="text"
                    value={productForm.unit}
                    onChange={(e) => setProductForm({ ...productForm, unit: toTitleCase(e.target.value) })}
                    placeholder="e.g. mtr"
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Company
                  </label>
                  <select
                    value={productForm.productFrom}
                    onChange={(e) => {
                      const dept = e.target.value as 'GST' | 'Expense';
                      setProductForm({
                        ...productForm,
                        productFrom: dept,
                        gstRate: dept === 'Expense' ? 0 : (productForm.gstRate || 18),
                      });
                    }}
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800"
                    required
                  >
                    <option value="GST">GST</option>
                    <option value="Expense">Expense</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Inventory Stock
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="0"
                    value={productForm.inventory}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== '' && Number(val) < 0) return;
                      setProductForm({ ...productForm, inventory: val });
                    }}
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono"
                    required
                  />
                </div>
              </div>

              <div className={productForm.productFrom === 'Expense' ? 'grid grid-cols-1 gap-4' : 'grid grid-cols-2 gap-4'}>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Selling Price (₹)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="0"
                    value={productForm.sellingPrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== '' && Number(val) < 0) return;
                      setProductForm({ ...productForm, sellingPrice: val });
                    }}
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono"
                    required
                  />
                </div>
                {productForm.productFrom !== 'Expense' && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                      GST Percentage
                    </label>
                    <select
                      value={productForm.gstRate}
                      onChange={(e) => setProductForm({ ...productForm, gstRate: Number(e.target.value) })}
                      className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-semibold text-zinc-700 bg-white"
                      required
                    >
                      <option value={5}>5%</option>
                      <option value={18}>18%</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="pt-4 flex space-x-3 justify-end">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-4 py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-500 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createProductMutation.isPending || updateProductMutation.isPending}
                  className="flex items-center px-4 py-2 bg-[#0B2747] hover:bg-[#133863] disabled:bg-zinc-300 text-white text-xs font-bold rounded-xl shadow transition-colors cursor-pointer"
                >
                  {(createProductMutation.isPending || updateProductMutation.isPending) && (
                    <FiLoader className="mr-2 animate-spin" />
                  )}
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Client Creation Modal */}
      {isClientModalOpen && (
        <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl border border-zinc-100 shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/50">
              <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Add New Client</h4>
              <button
                onClick={() => setIsClientModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-800 text-xl font-bold transition-colors cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!isValidIndianPincode(clientForm.pincode)) {
                  setClientError('Please enter a valid 6-digit Indian pincode (e.g. 380009)');
                  return;
                }
                setClientError('');
                createClientMutation.mutate(clientForm);
              }}
              className="p-6 space-y-4"
            >
              {clientError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {clientError}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
                  Customer Name
                </label>
                <input
                  type="text"
                  value={clientForm.name}
                  onChange={(e) => setClientForm({ ...clientForm, name: toTitleCase(e.target.value) })}
                  placeholder="e.g. Ramesh Patel"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 placeholder-zinc-400"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
                    Mobile Number
                  </label>
                  <input
                    type="text"
                    value={clientForm.mobileNumber}
                    onChange={(e) => setClientForm({ ...clientForm, mobileNumber: e.target.value })}
                    placeholder="9876543210"
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono placeholder-zinc-400"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
                    Max Due Cycle (Days)
                  </label>
                  <input
                    type="number"
                    value={clientForm.maxDueDays}
                    onChange={(e) => setClientForm({ ...clientForm, maxDueDays: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
                  Billing Address
                </label>
                <input
                  type="text"
                  value={clientForm.address}
                  onChange={(e) => setClientForm({ ...clientForm, address: toTitleCase(e.target.value) })}
                  placeholder="100 Main St"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 placeholder-zinc-400"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
                    State
                  </label>
                  <input
                    type="text"
                    value={clientForm.state}
                    onChange={(e) => setClientForm({ ...clientForm, state: toTitleCase(e.target.value) })}
                    placeholder="Gujarat"
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 placeholder-zinc-400"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-600 mb-1.5">
                    Pincode
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    pattern="[1-9][0-9]{5}"
                    title="Enter a valid 6-digit Indian pincode"
                    value={clientForm.pincode}
                    onChange={(e) => setClientForm({ ...clientForm, pincode: sanitizeIndianPincode(e.target.value) })}
                    placeholder="380009"
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono placeholder-zinc-400"
                    required
                  />
                  {clientForm.pincode && !isValidIndianPincode(clientForm.pincode) && (
                    <p className="text-[10px] text-rose-600 font-semibold mt-1">
                      Must be a valid 6-digit Indian pincode (cannot start with 0).
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-4 flex space-x-3 justify-end">
                <button
                  type="button"
                  onClick={() => setIsClientModalOpen(false)}
                  className="px-4 py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-500 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createClientMutation.isPending}
                  className="flex items-center px-4 py-2 bg-[#0B2747] hover:bg-[#133863] disabled:bg-zinc-300 text-white text-xs font-bold rounded-xl shadow transition-colors cursor-pointer"
                >
                  {createClientMutation.isPending && (
                    <FiLoader className="mr-2 animate-spin" />
                  )}
                  Save Client
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modify Sale Entry Modal */}
      {isEditSaleModalOpen && editingSale && (
        <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-zinc-150 shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-6 border-b border-zinc-150 flex justify-between items-center bg-zinc-50/50">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Modify Sale Entry</h3>
                <p className="text-2xs text-zinc-400 mt-1">Update details for Bill #{editingSale.billNumber}</p>
              </div>
              <button
                onClick={() => {
                  setIsEditSaleModalOpen(false);
                  setEditingSale(null);
                }}
                className="text-zinc-400 hover:text-zinc-800 text-xl font-bold transition-colors cursor-pointer focus:outline-none"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleEditSaleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              {editSaleError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl font-semibold border border-rose-100">
                  {editSaleError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Bill Number
                  </label>
                  <input
                    type="text"
                    value={editSaleForm.billNumber}
                    onChange={(e) => setEditSaleForm({ ...editSaleForm, billNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-bold text-zinc-800 bg-white"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Date
                  </label>
                  <input
                    type="date"
                    value={editSaleForm.date}
                    onChange={(e) => setEditSaleForm({ ...editSaleForm, date: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-semibold text-zinc-800 bg-white"
                    required
                  />
                </div>
              </div>

              {/* Client Selection (Searchable Dropdown) */}
              <div className="relative">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Customer
                </label>
                <input
                  type="text"
                  placeholder="Search customer by name..."
                  value={
                    isEditSaleClientDropdownOpen
                      ? editSaleClientSearch
                      : ((clients || []).find((c) => c.id === Number(editSaleForm.clientId))?.name || '')
                  }
                  onFocus={() => {
                    setIsEditSaleClientDropdownOpen(true);
                    setEditSaleClientSearch('');
                  }}
                  onChange={(e) => setEditSaleClientSearch(e.target.value)}
                  onBlur={() => setTimeout(() => setIsEditSaleClientDropdownOpen(false), 200)}
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm font-medium text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors placeholder-zinc-400"
                  required
                />
                {isEditSaleClientDropdownOpen && (
                  <div className="absolute left-0 mt-1.5 w-full bg-white border border-zinc-200 rounded-xl shadow-2xl z-[200] max-h-40 overflow-y-auto divide-y divide-zinc-100 py-1">
                    {(clients || [])
                      .filter((c) => c.name.toLowerCase().includes(editSaleClientSearch.toLowerCase()) || c.mobileNumber.includes(editSaleClientSearch))
                      .map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={() => {
                            setEditSaleForm({ ...editSaleForm, clientId: c.id.toString() });
                            setEditSaleClientSearch(c.name);
                            setIsEditSaleClientDropdownOpen(false);
                          }}
                          className="w-full px-4 py-2 text-left text-xs font-semibold hover:bg-indigo-50/70 text-zinc-800 hover:text-indigo-900 flex flex-col cursor-pointer"
                        >
                          <span className="font-bold text-zinc-900">{c.name}</span>
                          <span className="text-[10px] text-zinc-400 font-mono">{c.mobileNumber}</span>
                        </button>
                      ))}
                    {(clients || []).filter((c) => c.name.toLowerCase().includes(editSaleClientSearch.toLowerCase()) || c.mobileNumber.includes(editSaleClientSearch)).length === 0 && (
                      <div className="px-4 py-3 text-xs text-zinc-400 italic text-center">No matching clients</div>
                    )}
                  </div>
                )}
              </div>

              {/* Product Selection (Searchable Dropdown) */}
              <div className="relative">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Product Spec / Company
                </label>
                <input
                  type="text"
                  placeholder="Search product..."
                  value={
                    isEditSaleProductDropdownOpen
                      ? editSaleProductSearch
                      : ((products || []).find((p) => p.id === Number(editSaleForm.productId))?.name || '')
                  }
                  onFocus={() => {
                    setIsEditSaleProductDropdownOpen(true);
                    setEditSaleProductSearch('');
                  }}
                  onChange={(e) => setEditSaleProductSearch(e.target.value)}
                  onBlur={() => setTimeout(() => setIsEditSaleProductDropdownOpen(false), 200)}
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm font-medium text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors placeholder-zinc-400"
                  required
                />
                {isEditSaleProductDropdownOpen && (
                  <div className="absolute left-0 mt-1.5 w-full bg-white border border-zinc-200 rounded-xl shadow-2xl z-[200] max-h-40 overflow-y-auto divide-y divide-zinc-100 py-1">
                    {(products || [])
                      .filter((p) => p.name.toLowerCase().includes(editSaleProductSearch.toLowerCase()) || p.hsnCode.toLowerCase().includes(editSaleProductSearch.toLowerCase()))
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={() => {
                            setEditSaleForm({ 
                              ...editSaleForm, 
                              productId: p.id.toString(),
                              amount: editSaleForm.quantity * p.purchasePrice 
                            });
                            setEditSaleProductSearch(p.name);
                            setIsEditSaleProductDropdownOpen(false);
                          }}
                          className="w-full px-4 py-2.5 text-left text-xs font-semibold hover:bg-indigo-50/70 text-zinc-850 hover:text-indigo-900 flex flex-col cursor-pointer"
                        >
                          <div className="flex justify-between items-center">
                            <span className="font-bold text-zinc-900">{p.name}</span>
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-150 text-zinc-650 font-bold uppercase">{p.productFrom}</span>
                          </div>
                          <div className="flex justify-between items-center text-[10px] text-zinc-500 mt-0.5">
                            <span>₹{p.purchasePrice.toFixed(2)} / {p.unit}</span>
                            <span>Stock: {p.inventory}</span>
                          </div>
                        </button>
                      ))}
                    {(products || []).filter((p) => p.name.toLowerCase().includes(editSaleProductSearch.toLowerCase()) || p.hsnCode.toLowerCase().includes(editSaleProductSearch.toLowerCase())).length === 0 && (
                      <div className="px-4 py-3 text-xs text-zinc-400 italic text-center">No matching products</div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Quantity
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0.001}
                    value={editSaleForm.quantity}
                    onChange={(e) => {
                      const qty = Number(e.target.value);
                      const p = (products || []).find((prod) => prod.id === Number(editSaleForm.productId));
                      const rate = p ? p.purchasePrice : 0;
                      setEditSaleForm({ 
                        ...editSaleForm, 
                        quantity: qty,
                        amount: Math.round(qty * rate)
                      });
                    }}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-extrabold text-zinc-800 bg-white text-right"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={editSaleForm.amount}
                    onChange={(e) => setEditSaleForm({ ...editSaleForm, amount: Math.round(Number(e.target.value)) })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-extrabold text-zinc-855 bg-white text-right"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Extra Charges (₹)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={editSaleForm.extraCharges}
                    onChange={(e) => setEditSaleForm({ ...editSaleForm, extraCharges: Math.round(Number(e.target.value)) })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-extrabold text-zinc-800 bg-white text-right"
                    required
                  />
                </div>
              </div>

              {/* Status Paid vs Due toggle */}
              <div className="flex items-center space-x-2.5 pt-2">
                <input
                  type="checkbox"
                  id="editSaleIsPaid"
                  checked={editSaleForm.isPaid}
                  onChange={(e) => setEditSaleForm({ ...editSaleForm, isPaid: e.target.checked })}
                  className="h-4.5 w-4.5 rounded border-zinc-300 text-[#1BA8E6] focus:ring-[#1BA8E6]/25 transition-all cursor-pointer"
                />
                <label htmlFor="editSaleIsPaid" className="text-xs font-bold text-zinc-700 cursor-pointer select-none">
                  Mark this transaction as Fully Paid (PAID)
                </label>
              </div>

              <div className="pt-4 border-t border-zinc-150 flex space-x-3 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditSaleModalOpen(false);
                    setEditingSale(null);
                  }}
                  className="px-4 py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-500 font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateSaleMutation.isPending}
                  className="flex items-center px-5 py-2 bg-[#0B2747] hover:bg-[#1BA8E6] disabled:bg-indigo-300 text-white font-bold rounded-xl shadow transition-colors cursor-pointer"
                >
                  {updateSaleMutation.isPending && (
                    <FiLoader className="mr-1.5 animate-spin h-3.5 w-3.5" />
                  )}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Bulk Monthly Entry Modal */}
      {isBulkModalOpen && (
        <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-zinc-150 shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-6 border-b border-zinc-150 flex justify-between items-center bg-zinc-50/50">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">
                  {editingBulkBillNumber ? 'Edit Bulk Monthly Sales Entry' : 'Bulk Monthly Sales & Payment Entry'}
                </h3>
                <p className="text-2xs text-zinc-400 mt-1">
                  {editingBulkBillNumber ? `Update details for Bill #${editingBulkBillNumber}` : 'Record consolidated monthly totals for previous months'}
                </p>
              </div>
              <button
                onClick={() => {
                  setIsBulkModalOpen(false);
                  setEditingBulkBillNumber(null);
                  setEditingBulkSaleId(null);
                  setBulkForm({
                    clientId: '',
                    month: new Date().toISOString().slice(0, 7),
                    totalAmount: '',
                    receivedAmount: '',
                    department: 'GST',
                  });
                  setBulkClientSearch('');
                  setBulkFormError('');
                }}
                className="text-zinc-400 hover:text-zinc-800 text-xl font-bold transition-colors cursor-pointer focus:outline-none"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleBulkSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              {bulkFormError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl font-semibold border border-rose-100">
                  {bulkFormError}
                </div>
              )}

              {/* Client Name (Searchable Dropdown) */}
              <div className="relative">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Client Name
                </label>
                <input
                  type="text"
                  placeholder="Search client by name or mobile..."
                  value={
                    isBulkClientDropdownOpen
                      ? bulkClientSearch
                      : ((clients || []).find((c) => c.id === Number(bulkForm.clientId))?.name || '')
                  }
                  onFocus={() => {
                    setIsBulkClientDropdownOpen(true);
                    setBulkClientSearch('');
                  }}
                  onChange={(e) => setBulkClientSearch(e.target.value)}
                  onBlur={() => setTimeout(() => setIsBulkClientDropdownOpen(false), 200)}
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm font-medium text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors placeholder-zinc-400"
                  required
                />
                {isBulkClientDropdownOpen && (
                  <div className="absolute left-0 mt-1.5 w-full bg-white border border-zinc-200 rounded-xl shadow-2xl z-[200] max-h-40 overflow-y-auto divide-y divide-zinc-100 py-1">
                    {(clients || [])
                      .filter((c) => c.name.toLowerCase().includes(bulkClientSearch.toLowerCase()) || c.mobileNumber.includes(bulkClientSearch))
                      .map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={() => {
                            setBulkForm({ ...bulkForm, clientId: c.id.toString() });
                            setBulkClientSearch(c.name);
                            setIsBulkClientDropdownOpen(false);
                          }}
                          className="w-full px-4 py-2 text-left text-xs font-semibold hover:bg-indigo-50/70 text-zinc-800 hover:text-indigo-900 flex flex-col cursor-pointer"
                        >
                          <span className="font-bold text-zinc-900">{c.name}</span>
                          <span className="text-[10px] text-zinc-400 font-mono">{c.mobileNumber}</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>

              {/* Month of Sale & GST/Expense */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Month of Sale
                  </label>
                  <input
                    type="month"
                    value={bulkForm.month}
                    onChange={(e) => setBulkForm({ ...bulkForm, month: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm font-semibold text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Company (GST / Expense)
                  </label>
                  <select
                    value={bulkForm.department}
                    onChange={(e) => setBulkForm({ ...bulkForm, department: e.target.value as 'GST' | 'Expense' })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm font-semibold text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors cursor-pointer"
                    required
                  >
                    <option value="GST">GST</option>
                    <option value="Expense">Expense</option>
                  </select>
                </div>
              </div>

              {/* Total Amount of Month Sale & Total Received Amount */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Total Amount of Month Sale (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={bulkForm.totalAmount}
                    onChange={(e) => setBulkForm({ ...bulkForm, totalAmount: e.target.value })}
                    placeholder="e.g. 50000"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm font-extrabold text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors text-right"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Total Received Amount (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bulkForm.receivedAmount}
                    onChange={(e) => setBulkForm({ ...bulkForm, receivedAmount: e.target.value })}
                    placeholder="e.g. 30000"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm font-extrabold text-emerald-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors text-right"
                    required
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-zinc-150 flex space-x-3 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setIsBulkModalOpen(false);
                    setEditingBulkBillNumber(null);
                    setEditingBulkSaleId(null);
                    setBulkForm({
                      clientId: '',
                      month: new Date().toISOString().slice(0, 7),
                      totalAmount: '',
                      receivedAmount: '',
                      department: 'GST',
                    });
                    setBulkClientSearch('');
                    setBulkFormError('');
                  }}
                  className="px-4 py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-500 font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bulkEntryMutation.isPending}
                  className="flex items-center px-5 py-2 bg-[#0B2747] hover:bg-[#1BA8E6] disabled:bg-indigo-300 text-white font-bold rounded-xl shadow transition-colors cursor-pointer"
                >
                  {bulkEntryMutation.isPending && (
                    <FiLoader className="mr-1.5 animate-spin h-3.5 w-3.5" />
                  )}
                  {editingBulkBillNumber ? 'Save Changes' : 'Save Bulk Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Received Modal */}
      {isPaymentModalOpen && selectedClientForBills && (
        <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-zinc-100 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/50">
              <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Record Payment Received</h4>
              <button
                onClick={() => setIsPaymentModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-600 text-xl font-bold transition-colors cursor-pointer focus:outline-none"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handlePaymentSubmit} className="p-6 space-y-4">
              {paymentError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {paymentError}
                </div>
              )}

              {paymentSuccess && (
                <div className="bg-emerald-50 text-emerald-800 p-3 rounded-xl text-xs font-semibold border border-emerald-100">
                  {paymentSuccess}
                </div>
              )}

              <div className="flex items-center space-x-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 w-1/4">
                  Department
                </label>
                <div className="flex bg-zinc-100 p-1 rounded-xl flex-1">
                  <button
                    type="button"
                    onClick={() => setPaymentForm({ ...paymentForm, department: 'GST' })}
                    className={`flex-1 text-center py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      paymentForm.department === 'GST'
                        ? 'bg-[#0B2747] text-white shadow-sm'
                        : 'text-zinc-700 hover:text-zinc-900'
                    }`}
                  >
                    GST
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentForm({ ...paymentForm, department: 'Expense' })}
                    className={`flex-1 text-center py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      paymentForm.department === 'Expense'
                        ? 'bg-[#0B2747] text-white shadow-sm'
                        : 'text-zinc-700 hover:text-zinc-900'
                    }`}
                  >
                    Expense
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Customer
                </label>
                <div className="text-sm font-black text-zinc-900 bg-zinc-50 px-3.5 py-2 border border-zinc-200 rounded-xl">
                  {selectedClientForBills.name}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Payment Type / Mode
                </label>
                <select
                  value={paymentForm.paymentType}
                  onChange={(e) => setPaymentForm({ ...paymentForm, paymentType: e.target.value as 'Cash' | 'Bank Transfer' | 'UPI' })}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-semibold text-zinc-800 bg-white cursor-pointer"
                >
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="UPI">UPI</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Reduce Amount From Bill (Optional)
                </label>
                <select
                  value={paymentForm.targetBillNumber || ''}
                  onChange={(e) => setPaymentForm({ ...paymentForm, targetBillNumber: e.target.value })}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-semibold text-zinc-800 bg-white cursor-pointer"
                >
                  <option value="">Oldest Unpaid Bills First (Default FIFO)</option>
                  {(() => {
                    const unpaidBills = salesHistoryList.filter(
                      (s) =>
                        (Number(s.clientId) === Number(selectedClientForBills.id) || Number(s.client?.id) === Number(selectedClientForBills.id)) &&
                        !s.isPaid
                    );
                    const map = new Map<string, { due: number; dept: string }>();
                    unpaidBills.forEach((s) => {
                      const bNum = s.billNumber || `SALE-${s.id}`;
                      const due = Math.max(0, (s.amount + s.extraCharges) - (s.receivedAmount || 0));
                      const dept = s.product?.productFrom || '';
                      if (!map.has(bNum)) {
                        map.set(bNum, { due: 0, dept });
                      }
                      const existing = map.get(bNum)!;
                      existing.due += due;
                    });
                    return Array.from(map.entries()).map(([bNum, info]) => (
                      <option key={bNum} value={bNum}>
                        Bill #{bNum} — Due ₹{Math.round(info.due)}{info.dept ? ` (${info.dept})` : ''}
                      </option>
                    ));
                  })()}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Amount Received (₹)
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-zinc-500 font-bold text-sm">
                    ₹
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={paymentForm.amount}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== '' && Number(val) < 0) return;
                      setPaymentForm({ ...paymentForm, amount: val });
                    }}
                    placeholder="0.00"
                    className="w-full pl-8 pr-4 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-bold text-zinc-800 font-mono bg-white"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Payment Date
                </label>
                <input
                  type="date"
                  value={paymentForm.date}
                  onChange={(e) => setPaymentForm({ ...paymentForm, date: e.target.value })}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Summary / Payment Details
                </label>
                <textarea
                  value={paymentForm.summary}
                  onChange={(e) => setPaymentForm({ ...paymentForm, summary: e.target.value })}
                  placeholder="e.g. Check #1234 or Bank Transfer reference info..."
                  rows={3}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                />
              </div>

              <div className="pt-4 flex space-x-3 justify-end">
                <button
                  type="button"
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="px-4 py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-500 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recordPaymentMutation.isPending}
                  className="flex items-center px-5 py-2 bg-[#0B2747] hover:bg-[#1BA8E6] disabled:bg-indigo-300 text-white text-xs font-bold rounded-xl shadow transition-colors cursor-pointer"
                >
                  {recordPaymentMutation.isPending && (
                    <FiLoader className="mr-1.5 animate-spin h-3.5 w-3.5" />
                  )}
                  Save &amp; Allocate Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Payment Log Modal */}
      {editingPayment && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-zinc-100 animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center pb-4 border-b border-zinc-100">
              <div>
                <h3 className="text-base font-bold text-zinc-900 flex items-center gap-2">
                  <FiEdit className="text-[#1BA8E6] h-4 w-4" /> Edit Payment Log (#PAY-{editingPayment.id})
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">Changing the amount will automatically recalculate all client bill due balances.</p>
              </div>
              <button
                onClick={() => setEditingPayment(null)}
                className="text-zinc-400 hover:text-zinc-600 p-1.5 rounded-lg hover:bg-zinc-100 transition-colors"
              >
                <FiX className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditPayment} className="space-y-4 pt-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1">
                  Amount Received (₹)
                </label>
                <input
                  type="number"
                  step="any"
                  value={editPaymentForm.amount}
                  onChange={(e) => setEditPaymentForm({ ...editPaymentForm, amount: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-zinc-300 rounded-xl text-sm font-semibold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/20 focus:border-indigo-600"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={editPaymentForm.date}
                  onChange={(e) => setEditPaymentForm({ ...editPaymentForm, date: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-zinc-300 rounded-xl text-sm font-semibold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/20 focus:border-indigo-600"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1">
                  Department
                </label>
                <div className="flex bg-zinc-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setEditPaymentForm({ ...editPaymentForm, department: 'GST' })}
                    className={`flex-1 text-center py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      editPaymentForm.department === 'GST'
                        ? 'bg-[#0B2747] text-white shadow-sm'
                        : 'text-zinc-700 hover:text-zinc-900'
                    }`}
                  >
                    GST
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditPaymentForm({ ...editPaymentForm, department: 'Expense' })}
                    className={`flex-1 text-center py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      editPaymentForm.department === 'Expense'
                        ? 'bg-[#0B2747] text-white shadow-sm'
                        : 'text-zinc-700 hover:text-zinc-900'
                    }`}
                  >
                    Expense
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-600 mb-1">
                  Summary / Details
                </label>
                <textarea
                  rows={3}
                  value={editPaymentForm.summary}
                  onChange={(e) => setEditPaymentForm({ ...editPaymentForm, summary: e.target.value })}
                  className="w-full px-3.5 py-2 border border-zinc-300 rounded-xl text-sm font-medium text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/20 focus:border-indigo-600 resize-none"
                  placeholder="Payment notes or reference"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setEditingPayment(null)}
                  className="px-4 py-2 text-xs font-bold text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 rounded-xl transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEditPayment}
                  className="px-5 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] disabled:opacity-50 rounded-xl transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  {isSubmittingEditPayment ? <FiLoader className="animate-spin h-3.5 w-3.5" /> : null}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sales Return Modal */}
      <SalesReturnModal
        isOpen={isSalesReturnModalOpen}
        onClose={() => setIsSalesReturnModalOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['sales-returns'] });
          queryClient.invalidateQueries({ queryKey: ['sales-history'] });
          queryClient.invalidateQueries({ queryKey: ['products'] });
          queryClient.invalidateQueries({ queryKey: ['clients'] });
          queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
          queryClient.invalidateQueries({ queryKey: ['ledgers'] });
        }}
        clients={clients || []}
        products={products || []}
        defaultDept={salesDeptTab !== 'ALL' ? salesDeptTab : 'GST'}
      />
    </DashboardShell>
  );
}

export default function AccountantPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center">
        <div className="flex flex-col items-center">
          <FiLoader className="h-8 w-8 text-[#1BA8E6] animate-spin mb-2" />
          <span className="text-zinc-500 text-xs font-semibold uppercase tracking-wider">Loading Accountant Portal...</span>
        </div>
      </div>
    }>
      <AccountantDashboard />
    </Suspense>
  );
}
