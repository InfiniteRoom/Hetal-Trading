'use client';

import React, { useState, Suspense, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import DashboardShell from '@/components/DashboardShell';
import InvoiceModal from '@/app/accountant/components/InvoiceModal';
import LedgerReportModal from '@/app/accountant/components/LedgerReportModal';
import SalesReturnModal from '@/components/SalesReturnModal';
import PurchaseReturnModal from '@/components/PurchaseReturnModal';
import { useAppDialog } from '@/components/AppDialogProvider';
import LedgersTab from './components/LedgersTab';
import QuotationTab from './components/QuotationTab';
import ProductCategoriesTab from './components/ProductCategoriesTab';
import UnitsTab from './components/UnitsTab';
import ExpensesTab from './components/ExpensesTab';
import UnitSelectDropdown from '@/components/UnitSelectDropdown';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import { formatCurrency, formatAmount, toTitleCase, sanitizeIndianPincode, isValidIndianPincode, sanitizeIndianPhone, isValidIndianPhone, INDIAN_STATES, normalizeIndianState, isValidPincodeForState, sanitizeGstNumber, isValidGstNumber } from '@/lib/formatters';
import { exportCustomerDuesToExcel, exportProductsToExcel } from '@/lib/excelExport';
import { getTodayDateString, toYYYYMMDD, formatDate, formatDateShort } from '@/lib/dateUtils';
import { 
  FiPlus, 
  FiLoader, 
  FiSend, 
  FiCheckCircle, 
  FiUsers, 
  FiMapPin, 
  FiPhone,
  FiSearch,
  FiDollarSign,
  FiCalendar,
  FiActivity,
  FiClock,
  FiFileText,
  FiDownload,
  FiPrinter,
  FiShare2,
  FiX,
  FiTrash2,
  FiEdit,
  FiBox,
  FiUserPlus,
  FiXCircle,
  FiLayers,
  FiUser,
  FiArrowLeft,
  FiTruck,
  FiCreditCard,
  FiEye,
  FiRotateCcw
} from 'react-icons/fi';

// Interfaces
interface UserData {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'ACCOUNTANT';
  isActive: boolean;
  createdAt: string;
}

interface ClientData {
  id: number;
  name: string;
  mobileNumber: string;
  address: string;
  state: string;
  pincode: string;
  gstNumber?: string | null;
  maxDueDays: number;
}

interface Product {
  id: number;
  serialNumber?: string | null;
  hsnCode: string;
  name: string;
  purchasePrice: number;
  sellingPrice: number;
  gstRate: number;
  unit: string;
  productFrom: 'GST' | 'Expense';
  inventory: number;
}

interface BillingItem {
  id: string;
  productId: string;
  quantity: number;
  sellingPrice?: number;
  extraCharges: number;
  amount: number;
  discount: number;
  discountPercent?: number;
}

interface VendorData {
  id: number;
  name: string;
  mobileNumber: string;
  address: string;
  gstNumber?: string | null;
  createdAt?: string;
}

interface PurchaseData {
  id: number;
  date: string;
  productId: number;
  product: Product;
  vendorId: number;
  vendor: VendorData;
  quantity: number;
  unitPrice?: number | null;
  discountPercent?: number;
  extraCharges?: number;
  totalAmount: number;
  purchaseGroup?: string;
  createdAt?: string;
}

interface GroupedPurchase {
  purchaseGroup: string;
  date: string;
  vendorId: number;
  vendor: VendorData;
  items: PurchaseData[];
  totalAmount: number;
  totalQuantity: number;
  createdAt?: string;
}

interface VendorPaymentData {
  id: number;
  vendorId: number;
  vendor?: VendorData;
  amount: number;
  paymentType: string;
  date: string;
  summary: string;
  createdAt?: string;
}

interface GroupedSale {
  billNumber: string;
  originalBillNumber?: string;
  date: string;
  client: ClientData;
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

function AdminDashboard() {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const { showConfirm, showAlert } = useAppDialog();
  const activeTab = useMemo(() => {
    const parts = pathname.split('/').filter(Boolean);
    return parts[1] || 'dashboard';
  }, [pathname]);

  // ----------------------------------------------------
  // STATE DEFINITIONS
  // ----------------------------------------------------

  // Search & Filter States
  const [billSearchQuery, setBillSearchQuery] = useState('');
  const [billStatusFilter, setBillStatusFilter] = useState('ALL');
  const [dashboardDeptTab, setDashboardDeptTab] = useState<'ALL' | 'GST' | 'Expense'>('ALL');
  const [ledgerDeptTab, setLedgerDeptTab] = useState<'ALL' | 'GST' | 'Expense'>('ALL');
  const [salesSearchQuery, setSalesSearchQuery] = useState('');
  const [salesDeptTab, setSalesDeptTab] = useState<'ALL' | 'GST' | 'Expense'>('ALL');
  const [salesTypeFilter, setSalesTypeFilter] = useState<'ALL' | 'SALES' | 'RETURNS'>('ALL');
  const [isSalesReturnModalOpen, setIsSalesReturnModalOpen] = useState(false);
  const [isPurchaseReturnModalOpen, setIsPurchaseReturnModalOpen] = useState(false);
  const [purchaseTypeFilter, setPurchaseTypeFilter] = useState<'ALL' | 'PURCHASES' | 'RETURNS'>('ALL');
  const [vendorDetailTypeFilter, setVendorDetailTypeFilter] = useState<'ALL' | 'PURCHASES' | 'RETURNS'>('ALL');
  const [salesMonthFilter, setSalesMonthFilter] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [purchaseSearchQuery, setPurchaseSearchQuery] = useState('');
  const [clientSearchQuery, setClientSearchQuery] = useState('');
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [productDeptTab, setProductDeptTab] = useState<'ALL' | 'GST' | 'Expense'>('ALL');
  const [selectedClientForBills, setSelectedClientForBills] = useState<ClientData | null>(null);
  const [checkedInvoices, setCheckedInvoices] = useState<Record<string, boolean>>({});

  // Modals Toggles
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientData | null>(null);
  
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [isUserModalOpen, setIsUserModalOpen] = useState(false);

  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  const [isDailyEntryModalOpen, setIsDailyEntryModalOpen] = useState(false);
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

  // Searchable Client dropdown
  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false);
  const [quickAddClientFromSales, setQuickAddClientFromSales] = useState(false);
  const [quickAddProductRowId, setQuickAddProductRowId] = useState<string | null>(null);
  const [isPaidOnSave, setIsPaidOnSave] = useState(false);
  const [billingDept, setBillingDept] = useState<'GST' | 'Expense'>('GST');

  // Forms States
  const [clientForm, setClientForm] = useState({
    name: '',
    mobileNumber: '',
    address: '',
    state: 'Gujarat',
    pincode: '',
    gstNumber: '',
    maxDueDays: 30,
  });
  const [clientError, setClientError] = useState('');
  const [clientSuccess, setClientSuccess] = useState('');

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
    unit: '',
    productFrom: 'GST',
    inventory: '',
  });
  const [productError, setProductError] = useState('');

  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'ACCOUNTANT',
  });
  const [userError, setUserError] = useState('');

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

  // Daily Entry Sells Grid
  const [billingClientId, setBillingClientId] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [billExtraCharges, setBillExtraCharges] = useState(0);
  const [billExtraGstRate, setBillExtraGstRate] = useState<number>(18);
  const [billingItems, setBillingItems] = useState<BillingItem[]>([
    { id: '1', productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0 }
  ]);
  const [billingError, setBillingError] = useState('');
  const [invoiceSales, setInvoiceSales] = useState<any[] | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => getTodayDateString());

  // Edit Sale modal states
  const [isEditSaleModalOpen, setIsEditSaleModalOpen] = useState(false);
  const [isLedgerReportModalOpen, setIsLedgerReportModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<any | null>(null);
  const [editingBillNumber, setEditingBillNumber] = useState<string | null>(null);
  const [editSaleForm, setEditSaleForm] = useState({
    date: '',
    billNumber: '',
    productId: '',
    clientId: '',
    quantity: 0,
    amount: 0,
    extraCharges: 0,
    isPaid: false
  });
  const [editSaleError, setEditSaleError] = useState('');
  const [editSaleProductSearch, setEditSaleProductSearch] = useState('');
  const [isEditSaleProductDropdownOpen, setIsEditSaleProductDropdownOpen] = useState(false);
  const [editSaleClientSearch, setEditSaleClientSearch] = useState('');
  const [isEditSaleClientDropdownOpen, setIsEditSaleClientDropdownOpen] = useState(false);

  // Vendor Form states
  const [vendorForm, setVendorForm] = useState({
    name: '',
    mobileNumber: '',
    address: '',
    gstNumber: '',
  });
  const [vendorError, setVendorError] = useState('');
  const [isVendorModalOpen, setIsVendorModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<VendorData | null>(null);
  const [selectedVendorForDetail, setSelectedVendorForDetail] = useState<VendorData | null>(null);
  const [vendorDetailSearch, setVendorDetailSearch] = useState('');
  const [isVendorPaymentModalOpen, setIsVendorPaymentModalOpen] = useState(false);
  const [vendorPaymentForm, setVendorPaymentForm] = useState({
    vendorId: '',
    amount: '',
    paymentType: 'Cash' as 'Cash' | 'Bank Transfer' | 'UPI' | 'Cheque',
    date: getTodayDateString(),
    summary: '',
  });
  const [vendorPaymentError, setVendorPaymentError] = useState('');

  // Purchase Form states
  interface PurchaseFormItem {
    id: string;
    productId: string;
    productSearch: string;
    isDropdownOpen: boolean;
    quantity: string;
    unitPrice: string;
    discountPercent: string;
    totalAmount: string;
    extraCharges: string;
    extraGstRate: number;
  }

  const createEmptyPurchaseItem = (): PurchaseFormItem => ({
    id: String(Date.now() + Math.random()),
    productId: '',
    productSearch: '',
    isDropdownOpen: false,
    quantity: '',
    unitPrice: '',
    discountPercent: '',
    totalAmount: '',
    extraCharges: '',
    extraGstRate: 18,
  });

  const [editingPurchase, setEditingPurchase] = useState<any | null>(null);
  const [isEditPurchaseModalOpen, setIsEditPurchaseModalOpen] = useState(false);
  const [purchaseCommonForm, setPurchaseCommonForm] = useState({
    date: getTodayDateString(),
    vendorId: '',
  });
  const [purchaseItems, setPurchaseItems] = useState<PurchaseFormItem[]>([createEmptyPurchaseItem()]);
  const [purchaseShippingCharges, setPurchaseShippingCharges] = useState<string>('');
  const [purchaseShippingGstRate, setPurchaseShippingGstRate] = useState<number>(18);
  const [purchaseError, setPurchaseError] = useState('');

  // Dropdown search terms and states
  const [purchaseVendorSearch, setPurchaseVendorSearch] = useState('');
  const [isPurchaseVendorDropdownOpen, setIsPurchaseVendorDropdownOpen] = useState(false);
  const [quickAddVendorFromPurchase, setQuickAddVendorFromPurchase] = useState(false);
  const [vendorSearchQuery, setVendorSearchQuery] = useState('');
  const [purchaseDept, setPurchaseDept] = useState<'GST' | 'Expense'>('GST');
  const [purchaseTableDept, setPurchaseTableDept] = useState<'ALL' | 'GST' | 'Expense'>('ALL');

  const addPurchaseItem = () => {
    setPurchaseItems(prev => [...prev, createEmptyPurchaseItem()]);
  };

  const removePurchaseItem = (id: string) => {
    if (purchaseItems.length > 1) {
      setPurchaseItems(prev => prev.filter(item => item.id !== id));
    }
  };

  const updatePurchaseItem = (id: string, updates: Partial<PurchaseFormItem>) => {
    setPurchaseItems(prev => prev.map(item => (item.id === id ? { ...item, ...updates } : item)));
  };
  const [selectedMonthFilter, setSelectedMonthFilter] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  // ----------------------------------------------------
  // DATA QUERIES
  // ----------------------------------------------------

  // 1. Fetch Users
  const { data: users = [], isLoading: usersLoading } = useQuery<UserData[]>({
    queryKey: ['admin-users'],
    queryFn: async () => {
      const res = await axios.get('/api/admin/users');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // 2. Fetch KPI stats
  const { data: adminStats, isLoading: adminStatsLoading } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: async () => {
      const res = await axios.get('/api/admin/stats');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // 2b. Fetch Shop Expenses for dashboard profit & revenue calculation
  const { data: shopExpenses = [] } = useQuery<Array<{ id: number; date: string; name: string; amount: number }>>({
    queryKey: ['shop-expenses'],
    queryFn: async () => {
      const res = await axios.get('/api/expenses');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // 3. Fetch Clients
  const { data: clients = [], isLoading: clientsLoading } = useQuery<ClientData[]>({
    queryKey: ['clients'],
    queryFn: async () => {
      const res = await axios.get('/api/clients');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // 4. Fetch Products
  const { data: products = [], isLoading: productsLoading } = useQuery<Product[]>({
    queryKey: ['products'],
    queryFn: async () => {
      const res = await axios.get('/api/products');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // 5. Fetch Sales Ledger
  const { data: salesHistoryList = [], isLoading: salesLoading } = useQuery<any[]>({
    queryKey: ['sales-history'],
    queryFn: async () => {
      const res = await axios.get('/api/sales');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // 5b. Fetch Sales Returns
  const { data: salesReturnsList = [], isLoading: returnsLoading } = useQuery<any[]>({
    queryKey: ['sales-returns'],
    queryFn: async () => {
      const res = await axios.get('/api/sales/returns');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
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

  // 6. Fetch Vendors
  const { data: vendors = [], isLoading: vendorsLoading } = useQuery<VendorData[]>({
    queryKey: ['vendors'],
    queryFn: async () => {
      const res = await axios.get('/api/vendors');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // 7. Fetch Purchases
  const { data: purchases = [], isLoading: purchasesLoading } = useQuery<PurchaseData[]>({
    queryKey: ['purchases'],
    queryFn: async () => {
      const res = await axios.get('/api/purchases');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // 8. Fetch Vendor Payments
  const { data: vendorPayments = [], isLoading: vendorPaymentsLoading } = useQuery<VendorPaymentData[]>({
    queryKey: ['vendorPayments'],
    queryFn: async () => {
      const res = await axios.get('/api/vendors/payments');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // 8b. Fetch Purchase Returns (Credit Notes)
  const { data: purchaseReturnsList = [], isLoading: purchaseReturnsLoading } = useQuery<any[]>({
    queryKey: ['purchase-returns'],
    queryFn: async () => {
      const res = await axios.get('/api/purchases/returns');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const deletePurchaseReturnMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await axios.delete(`/api/purchases/returns?id=${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-returns'] });
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err: any) => {
      void showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Failed to delete purchase return', variant: 'error' });
    },
  });

  const handleDeletePurchaseReturn = async (returnId: number, creditNoteNumber: string) => {
    const confirmed = await showConfirm({
      title: `Delete Credit Note '${creditNoteNumber}'`,
      message: `Are you sure you want to delete Credit Note '${creditNoteNumber}'? This will restore the returned products back into your store inventory.`,
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (confirmed) {
      deletePurchaseReturnMutation.mutate(returnId);
    }
  };

  // Fetch client specific ledgers
  const { data: clientLedgers = [], isLoading: ledgersLoading } = useQuery<any[]>({
    queryKey: ['client-ledgers', selectedClientForBills?.id],
    queryFn: async () => {
      if (!selectedClientForBills) return [];
      const res = await axios.get(`/api/ledgers?clientId=${selectedClientForBills.id}`);
      return res.data;
    },
    enabled: !!selectedClientForBills,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const filteredProducts = useMemo(() => {
    return (products?.filter((p) => p.productFrom === billingDept) || []).sort((a, b) => {
      const nameComp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      if (nameComp !== 0) return nameComp;
      return a.hsnCode.localeCompare(b.hsnCode, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [products, billingDept]);

  // Calculate totals for daily entry modal
  const totals = useMemo(() => {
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
  }, [billingItems, billExtraCharges, billExtraGstRate, products]);

  // ----------------------------------------------------
  // DATA MUTATIONS
  // ----------------------------------------------------

  // Operators Mutations
  const createUserMutation = useMutation({
    mutationFn: async (data: typeof userForm) => {
      const res = await axios.post('/api/admin/users', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      setIsUserModalOpen(false);
      setUserForm({ name: '', email: '', password: '', role: 'ACCOUNTANT' });
      setUserError('');
    },
    onError: (err: any) => {
      setUserError(err.response?.data?.error || 'Failed to create operator');
    },
  });

  const toggleUserMutation = useMutation({
    mutationFn: async ({ userId, isActive }: { userId: string; isActive: boolean }) => {
      const res = await axios.put('/api/admin/users', { userId, isActive });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
    },
  });

  const deleteUserMutation = useMutation({
    mutationFn: async (userId: string) => {
      const res = await axios.delete(`/api/admin/users?userId=${userId}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
    },
    onError: (err: any) => {
      void showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Failed to delete operator', variant: 'error' });
    },
  });

  // Clients Mutations
  const createClientMutation = useMutation({
    mutationFn: async (data: typeof clientForm) => {
      const res = await axios.post('/api/clients', data);
      return res.data;
    },
    onSuccess: (createdClient: ClientData) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setClientSuccess('Customer created successfully!');
      setClientError('');
      setClientForm({ name: '', mobileNumber: '', address: '', state: 'Gujarat', pincode: '', gstNumber: '', maxDueDays: 30 });
      if (quickAddClientFromSales && createdClient?.id) {
        setBillingClientId(String(createdClient.id));
        setClientSearchTerm('');
        setIsClientDropdownOpen(false);
        setQuickAddClientFromSales(false);
        setClientSuccess('');
        setIsClientModalOpen(false);
        return;
      }
      setTimeout(() => {
        setClientSuccess('');
        setIsClientModalOpen(false);
      }, 2000);
    },
    onError: (err: any) => {
      setClientError(err.response?.data?.error || 'Failed to create client');
    },
  });

  const updateClientMutation = useMutation({
    mutationFn: async (data: ClientData) => {
      const res = await axios.put('/api/clients', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setClientSuccess('Customer profile updated successfully!');
      setClientError('');
      setEditingClient(null);
      setTimeout(() => {
        setClientSuccess('');
        setIsClientModalOpen(false);
      }, 2000);
    },
    onError: (err: any) => {
      setClientError(err.response?.data?.error || 'Failed to update client');
    },
  });

  const deleteClientMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await axios.delete(`/api/clients?id=${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
    },
    onError: (err: any) => {
      void showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Failed to delete client', variant: 'error' });
    },
  });

  // Products Mutations
  const createProductMutation = useMutation({
    mutationFn: async (data: typeof productForm) => {
      const res = await axios.post('/api/products', data);
      return res.data;
    },
    onSuccess: (createdProduct: Product) => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setIsProductModalOpen(false);
      setProductForm({ name: '', hsnCode: '', purchasePrice: 0, sellingPrice: 0, gstRate: 18, unit: '', productFrom: 'GST', inventory: 0 });
      setProductError('');
      if (quickAddProductRowId && createdProduct?.id) {
        const targetRowId = quickAddProductRowId;
        setBillingItems((prev) =>
          prev.map((row) => {
            if (row.id !== targetRowId) return row;
            const price = createdProduct.sellingPrice || createdProduct.purchasePrice || 0;
            const gstRate = createdProduct.gstRate ?? 18;
            const base = price * row.quantity;
            const raw = base + base * (gstRate / 100);
            const discPercent = row.discountPercent ?? 0;
            const discAmount = raw * (discPercent / 100);
            return {
              ...row,
              productId: String(createdProduct.id),
              sellingPrice: price,
              amount: Math.max(0, raw - discAmount),
              discount: discAmount,
            };
          })
        );
        setProductSearchTerms((prev) => ({ ...prev, [targetRowId]: createdProduct.name }));
        setActiveProductDropdownRowId(null);
        setQuickAddProductRowId(null);
      }
    },
    onError: (err: any) => {
      setProductError(err.response?.data?.error || 'Failed to add product');
    },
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
      setProductError(err.response?.data?.error || 'Failed to edit product');
    },
  });

  const deleteProductMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await axios.delete(`/api/products?productId=${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });

  // Sales (Bills) Mutations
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
    },
  });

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
      setPaymentForm({ amount: '', paymentType: 'Cash', department: ledgerDeptTab !== 'ALL' ? (ledgerDeptTab as 'GST' | 'Expense') : 'GST', date: getTodayDateString(), summary: '', targetBillNumber: '' });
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

  const generateBillMutation = useMutation({
    mutationFn: async (data: { billNumber: string; clientId: number; items: BillingItem[]; date?: string; isPaid?: boolean }) => {
      const res = await axios.post('/api/sales', data);
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['ledgers'] });
      queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
      setInvoiceSales(data);
      setIsDailyEntryModalOpen(false);
      setBillingClientId('');
      setBillNumber('');
      setBillExtraCharges(0);
      setIsPaidOnSave(false);
      setSelectedDate(getTodayDateString());
      setBillingItems([{ id: '1', productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0 }]);
      setBillingError('');
    },
    onError: (err: any) => {
      setBillingError(err.response?.data?.error || 'Failed to submit sells daily entries');
    },
  });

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
    },
    onError: (err: any) => {
      void showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Failed to delete sales record', variant: 'error' });
    }
  });

  // Vendor Mutations
  const createVendorMutation = useMutation({
    mutationFn: async (data: typeof vendorForm) => {
      const res = await axios.post('/api/vendors', data);
      return res.data;
    },
    onSuccess: (createdVendor: VendorData) => {
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
      setIsVendorModalOpen(false);
      setVendorForm({ name: '', mobileNumber: '', address: '', gstNumber: '' });
      setVendorError('');
      if (quickAddVendorFromPurchase && createdVendor?.id) {
        setPurchaseCommonForm((prev) => ({
          ...prev,
          vendorId: String(createdVendor.id),
        }));
        setPurchaseVendorSearch(createdVendor.name || '');
        setIsPurchaseVendorDropdownOpen(false);
        setQuickAddVendorFromPurchase(false);
      }
    },
    onError: (err: any) => {
      setVendorError(err.response?.data?.error || 'Failed to create vendor');
    },
  });

  const updateVendorMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await axios.put('/api/vendors', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
      setIsVendorModalOpen(false);
      setEditingVendor(null);
      setVendorForm({ name: '', mobileNumber: '', address: '', gstNumber: '' });
      setVendorError('');
    },
    onError: (err: any) => {
      setVendorError(err.response?.data?.error || 'Failed to update vendor');
    },
  });

  const deleteVendorMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await axios.delete(`/api/vendors?id=${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err: any) => {
      void showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Failed to delete vendor', variant: 'error' });
    },
  });

  const recordVendorPaymentMutation = useMutation({
    mutationFn: async (data: { vendorId: number; amount: number; paymentType: string; date: string; summary: string }) => {
      const res = await axios.post('/api/vendors/payments', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendorPayments'] });
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
      setIsVendorPaymentModalOpen(false);
      setVendorPaymentForm({
        vendorId: selectedVendorForDetail?.id ? String(selectedVendorForDetail.id) : '',
        amount: '',
        paymentType: 'Cash',
        date: new Date().toISOString().split('T')[0],
        summary: '',
      });
      setVendorPaymentError('');
    },
    onError: (err: any) => {
      setVendorPaymentError(err.response?.data?.error || 'Failed to record vendor payment');
    }
  });

  const deleteVendorPaymentMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await axios.delete(`/api/vendors/payments?id=${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendorPayments'] });
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err: any) => {
      void showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Failed to delete vendor payment', variant: 'error' });
    }
  });

  // Purchase Mutations
  const createPurchaseMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await axios.post('/api/purchases', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      setPurchaseCommonForm({
        date: new Date().toISOString().split('T')[0],
        vendorId: '',
      });
      setPurchaseVendorSearch('');
      setPurchaseItems([createEmptyPurchaseItem()]);
      setPurchaseShippingCharges('');
      setPurchaseShippingGstRate(18);
      setPurchaseError('');
    },
    onError: (err: any) => {
      setPurchaseError(err.response?.data?.error || 'Failed to save purchase');
    },
  });

  const deletePurchaseMutation = useMutation({
    mutationFn: async (payload: { group?: string; ids?: number[]; id?: number }) => {
      let url = '/api/purchases?';
      if (payload.group && payload.group.startsWith('pg_')) {
        url += `group=${encodeURIComponent(payload.group)}`;
      } else if (payload.ids && payload.ids.length > 0) {
        url += `ids=${payload.ids.join(',')}`;
      } else if (payload.id) {
        url += `id=${payload.id}`;
      }
      const res = await axios.delete(url);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
    },
    onError: (err: any) => {
      void showAlert({ title: 'Delete Failed', message: err.response?.data?.error || 'Failed to delete purchase record', variant: 'error' });
    },
  });

  const updatePurchaseMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await axios.put('/api/purchases', data);
      return res.data;
    },
    onMutate: () => {
      setIsEditPurchaseModalOpen(false);
      setEditingPurchase(null);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      setPurchaseCommonForm({
        date: getTodayDateString(),
        vendorId: '',
      });
      setPurchaseVendorSearch('');
      setPurchaseItems([createEmptyPurchaseItem()]);
      setPurchaseShippingCharges('');
      setPurchaseShippingGstRate(18);
      setPurchaseError('');
    },
    onError: (err: any) => {
      setIsEditPurchaseModalOpen(true);
      setPurchaseError(err.response?.data?.error || 'Failed to update purchase record');
    },
  });

  // ----------------------------------------------------
  // HANDLERS
  // ----------------------------------------------------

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

  const handleDeleteSale = async (saleId: number) => {
    const confirmed = await showConfirm({
      title: 'Delete Sale Entry',
      message: 'Are you sure you want to delete this sale entry permanently? This will restore the product stock.',
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (confirmed) {
      deleteSaleMutation.mutate({ saleId });
    }
  };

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

  const handleUserSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userForm.name || !userForm.email || !userForm.password || !userForm.role) {
      setUserError('All operator fields are required');
      return;
    }
    createUserMutation.mutate(userForm);
  };

  const handleClientSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientForm.name || !clientForm.mobileNumber || !clientForm.address || !clientForm.state || !clientForm.pincode) {
      setClientError('Name, mobile, and address fields are required');
      return;
    }
    if (!isValidIndianPhone(clientForm.mobileNumber)) {
      setClientError('Please enter a valid 10-digit Indian mobile number (starting with 6-9)');
      return;
    }
    if (!isValidIndianPincode(clientForm.pincode)) {
      setClientError('Please enter a valid 6-digit Indian pincode (starting with 1-9)');
      return;
    }
    if (!isValidPincodeForState(clientForm.pincode, clientForm.state)) {
      setClientError(`Pincode ${clientForm.pincode} does not belong to ${clientForm.state}. Please enter a valid pincode for ${clientForm.state}.`);
      return;
    }
    if (clientForm.gstNumber.trim() && !isValidGstNumber(clientForm.gstNumber)) {
      setClientError('Please enter a valid 15-character Indian GSTIN (e.g. 24AGWPD0844K1Z7)');
      return;
    }
    if (editingClient) {
      updateClientMutation.mutate({
        ...editingClient,
        ...clientForm,
        maxDueDays: Number(clientForm.maxDueDays),
      });
    } else {
      createClientMutation.mutate(clientForm);
    }
  };

  const handleProductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setProductError('');
    const pPrice = Number(productForm.purchasePrice) || 0;
    const sPrice = Number(productForm.sellingPrice) || 0;
    const inv = Number(productForm.inventory) || 0;

    if (!productForm.name || !productForm.hsnCode) {
      setProductError('Product name and HSN code are required');
      return;
    }

    if (!productForm.unit.trim()) {
      setProductError('Please select or add a measuring unit');
      return;
    }
    if (editingProduct) {
      updateProductMutation.mutate({
        id: editingProduct.id,
        name: productForm.name,
        hsnCode: productForm.hsnCode,
        purchasePrice: pPrice,
        sellingPrice: sPrice,
        gstRate: productForm.productFrom === 'Expense' ? 0 : (productForm.gstRate !== undefined && productForm.gstRate !== null ? Number(productForm.gstRate) : 18),
        unit: productForm.unit.trim(),
        productFrom: productForm.productFrom,
        inventory: inv,
      });
    } else {
      createProductMutation.mutate({
        name: productForm.name,
        hsnCode: productForm.hsnCode,
        purchasePrice: pPrice,
        sellingPrice: sPrice,
        gstRate: productForm.productFrom === 'Expense' ? 0 : (productForm.gstRate !== undefined && productForm.gstRate !== null ? Number(productForm.gstRate) : 18),
        unit: productForm.unit.trim(),
        productFrom: productForm.productFrom,
        inventory: inv,
      });
    }
  };

  const handleEditPurchaseGroup = (group: GroupedPurchase) => {
    setEditingPurchase(group);
    setPurchaseCommonForm({
      date: group.date ? toYYYYMMDD(group.date) : getTodayDateString(),
      vendorId: group.vendorId.toString(),
    });
    const totalGroupShipping = group.items.reduce((sum, item) => sum + (item.extraCharges || 0), 0);
    const firstIsExpense = group.items[0]?.product?.productFrom === 'Expense';
    const shippingGstRate = firstIsExpense ? 0 : 18;
    const shippingBase = firstIsExpense
      ? totalGroupShipping
      : (totalGroupShipping > 0 ? Number((totalGroupShipping / 1.18).toFixed(2)) : 0);
    setPurchaseShippingCharges(shippingBase > 0 ? shippingBase.toString() : '');
    setPurchaseShippingGstRate(shippingGstRate);

    setPurchaseItems(
      group.items.map((item, index) => {
        const isExpense = item.product?.productFrom === 'Expense';
        const itemExtra = item.extraCharges || 0;
        const prodSubtotal = Math.max(0, item.totalAmount - itemExtra);
        const qty = item.quantity || 0;
        const disc = item.discountPercent || 0;
        const gstRate = isExpense ? 0 : ((item.product && item.product.gstRate !== undefined) ? Number(item.product.gstRate) : 18);

        let effectiveUnitPrice = '';
        if (item.unitPrice !== undefined && item.unitPrice !== null && !isNaN(Number(item.unitPrice))) {
          effectiveUnitPrice = Number(item.unitPrice).toString();
        } else if (qty > 0 && prodSubtotal > 0) {
          const netBase = prodSubtotal / (1 + (gstRate / 100));
          const baseCost = netBase / (1 - (disc / 100));
          effectiveUnitPrice = (baseCost / qty).toFixed(2);
        } else if (item.product?.purchasePrice !== undefined && item.product?.purchasePrice !== null) {
          effectiveUnitPrice = item.product.purchasePrice.toString();
        }

        return {
          id: String(index + 1),
          productId: item.productId.toString(),
          productSearch: item.product ? `${item.product.name} (#${item.product.hsnCode})` : '',
          isDropdownOpen: false,
          quantity: item.quantity.toString(),
          unitPrice: effectiveUnitPrice,
          discountPercent: (item.discountPercent || 0).toString(),
          totalAmount: prodSubtotal.toString(),
          extraCharges: '',
          extraGstRate: isExpense ? 0 : 18,
        };
      })
    );
    if (group.items[0]?.product?.productFrom) {
      setPurchaseDept(group.items[0].product.productFrom);
    }
    if (group.vendor) {
      setPurchaseVendorSearch(group.vendor.name);
    }
    setPurchaseError('');
    setIsEditPurchaseModalOpen(true);
  };

  const handleDeletePurchaseGroup = async (group: GroupedPurchase) => {
    const prodNames = group.items.map(i => i.product?.name || 'Product').join(', ');
    const confirmed = await showConfirm({
      title: 'Cancel Purchase Record',
      message: `Cancel purchase record for ${group.vendor.name} (${group.items.length} item(s): ${prodNames})? This will revert inventory stock.`,
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (confirmed) {
      deletePurchaseMutation.mutate({
        group: group.purchaseGroup.startsWith('pg_') ? group.purchaseGroup : undefined,
        ids: group.items.map(i => i.id),
      });
    }
  };

  const handlePurchaseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPurchaseError('');

    if (!purchaseCommonForm.vendorId) {
      setPurchaseError('Please select a vendor supplier for this purchase');
      return;
    }

    if (purchaseItems.length === 0) {
      setPurchaseError('Please add at least one product item');
      return;
    }

    for (let idx = 0; idx < purchaseItems.length; idx++) {
      const item = purchaseItems[idx];
      if (!item.productId) {
        setPurchaseError(`Please select a product for Item #${idx + 1}`);
        return;
      }
      const qty = Number(item.quantity);
      if (isNaN(qty) || qty <= 0) {
        setPurchaseError(`Please enter a valid quantity (>0) for Item #${idx + 1}`);
        return;
      }
      const amt = Number(item.totalAmount);
      if (isNaN(amt) || amt < 0) {
        setPurchaseError(`Please enter a valid total paid amount for Item #${idx + 1}`);
        return;
      }
    }

    const shippingBase = Number(purchaseShippingCharges) || 0;
    const shippingGstRate = purchaseDept === 'Expense' ? 0 : (Number(purchaseShippingGstRate) || 0);
    const totalShippingWithGst = Number((shippingBase * (1 + shippingGstRate / 100)).toFixed(2));

    const formattedItems = purchaseItems.map((item, idx) => {
      const baseAmt = Number(item.totalAmount) || 0;
      const itemShipping = idx === 0 ? totalShippingWithGst : 0;
      const finalNetTotal = baseAmt + itemShipping;

      return {
        date: purchaseCommonForm.date,
        productId: Number(item.productId),
        vendorId: Number(purchaseCommonForm.vendorId),
        quantity: Number(item.quantity),
        totalAmount: finalNetTotal,
        extraCharges: itemShipping,
        discountPercent: Number(item.discountPercent) || 0,
      };
    });

    if (editingPurchase) {
      updatePurchaseMutation.mutate({
        purchaseGroup: editingPurchase.purchaseGroup,
        ids: editingPurchase.items ? editingPurchase.items.map((i: any) => i.id) : [editingPurchase.id],
        id: editingPurchase.id,
        date: purchaseCommonForm.date,
        vendorId: Number(purchaseCommonForm.vendorId),
        items: formattedItems,
      });
    } else {
      const purchaseGroup = `pg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      createPurchaseMutation.mutate({
        purchaseGroup,
        items: formattedItems,
      });
    }
  };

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
      summary: finalSummary,
      department: paymentForm.department,
      targetBillNumber: paymentForm.targetBillNumber,
    });
  };

  // Daily Entry row management
  const addRow = () => {
    setBillingItems([
      ...billingItems,
      { id: Date.now().toString(), productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0, discountPercent: 0 }
    ]);
  };

  const deleteRow = (id: string) => {
    if (billingItems.length === 1) return;
    setBillingItems(billingItems.filter((item) => item.id !== id));
  };

  const handleRowChange = (id: string, field: keyof BillingItem, value: any) => {
    const updated = billingItems.map((item) => {
      if (item.id === id) {
        const newItem = { ...item, [field]: value };
        if (field === 'productId') {
          const product = products.find((p) => p.id === Number(value));
          if (product) {
            const price = product.sellingPrice || product.purchasePrice || 0;
            newItem.sellingPrice = price;
            newItem.amount = price * newItem.quantity;
          }
        }
        if (field === 'sellingPrice') {
          const price = Number(value);
          newItem.sellingPrice = price;
          newItem.amount = price * newItem.quantity;
        }
        if (field === 'quantity') {
          const product = products.find((p) => p.id === Number(item.productId));
          const price = item.sellingPrice !== undefined ? Number(item.sellingPrice) : (product ? (product.sellingPrice || product.purchasePrice || 0) : 0);
          newItem.amount = price * Number(value);
        }
        return newItem;
      }
      return item;
    });
    setBillingItems(updated);
  };

  const handleDailyEntrySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!billingClientId || !billNumber || !selectedDate || billingItems.some((item) => !item.productId)) {
      setBillingError('Verify client, bill number, date, and product rows selection');
      return;
    }
    const extraBase = Number(billExtraCharges) || 0;
    const extraGstRate = billingDept === 'Expense' ? 0 : (Number(billExtraGstRate) || 0);
    const extraGstAmount = extraBase * (extraGstRate / 100);
    const totalExtraWithGst = extraBase + extraGstAmount;

    const payload = {
      billNumber,
      clientId: String(billingClientId),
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
      }),
    };

    if (editingBillNumber) {
      updateBatchSaleMutation.mutate({
        isBatchEdit: true,
        originalBillNumber: editingBillNumber,
        ...payload,
      });
    } else {
      generateBillMutation.mutate({ ...payload, clientId: Number(billingClientId), isPaid: isPaidOnSave });
    }
  };

  // Bulk Payment status toggler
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
      console.error("Bulk payment status toggle failed", err);
      await showAlert({ title: 'Update Failed', message: err.response?.data?.error || err.message || "Failed to update payment status for some items.", variant: 'error' });
    } finally {
      setIsBulkProcessing(false);
    }
  };

  // WhatsApp statements & shares
  const shareWhatsApp = (sale: any) => {
    const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(sale.date).getTime()) / (1000 * 60 * 60 * 24)));
    // Credit term limit commented out: show total days elapsed since bill creation date
    // const limitDays = sale.client?.maxDueDays || selectedClientForBills?.maxDueDays || 30;
    // const days = sale.isPaid ? 0 : Math.max(0, totalDays - limitDays);
    const days = sale.isPaid ? 0 : totalDays;
    const statusText = sale.isPaid ? '✅ PAID' : `❌ OUTSTANDING DUE (${days} day(s))`;
    const isExpense = sale.product?.productFrom === 'Expense';
    const text = 
      (isExpense ? `*Expense Bill*\n` : `*Hetal Trading Co. Invoice*\n`) +
      `--------------------------------\n` +
      `*Bill Number:* ${sale.billNumber}\n` +
      `*Date:* ${formatDate(sale.date)}\n` +
      `*Client:* ${sale.client.name}\n` +
      `*Mobile:* ${sale.client.mobileNumber}\n` +
      `*Product:* ${sale.product.name} (${sale.product.productFrom})\n` +
      `*Quantity:* ${sale.quantity} ${sale.product.unit}(s)\n` +
      `*Subtotal:* ₹${sale.amount.toFixed(2)}\n` +
      `*Shipping Charges:* ₹${sale.extraCharges.toFixed(2)}\n` +
      `*Grand Total:* ₹${(sale.amount + sale.extraCharges).toFixed(2)}\n` +
      `*Payment Status:* ${statusText}\n` +
      `--------------------------------\n` +
      `Thank you for doing business with us!`;
    window.open(`https://wa.me/91${sale.client.mobileNumber}?text=${encodeURIComponent(text)}`, '_blank');
  };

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
        // Credit term limit commented out: show total days elapsed since bill creation date
        // const limitDays = selectedClientForBills?.maxDueDays || s.client?.maxDueDays || 30;
        // const days = Math.max(0, totalDays - limitDays);
        const days = totalDays;
        const effectiveReceived = s.receivedAmount || 0;
        const totalDebit = s.amount + s.extraCharges;
        const outstanding = Math.max(0, totalDebit - effectiveReceived);
        statementText += 
          `• *Bill #${s.billNumber}* (${formatDate(s.date)}): ₹${outstanding.toFixed(2)} DUE (${days} day(s) )\n`;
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
      `*Client:* ${selectedClientForBills.name}\n` +
      `*Total Invoiced:* ₹${totalInvoiced.toFixed(2)}\n` +
      `*Total Received:* ₹${totalReceived.toFixed(2)}\n` +
      `*Net Outstanding Due:* ₹${accountSummaryDue.toFixed(2)}\n` +
      `-------------------------------------------\n\n` +
      statementText +
      `Please clear any outstanding payments. Thank you for doing business with us!`;

    window.open(`https://wa.me/91${selectedClientForBills.mobileNumber}?text=${encodeURIComponent(text)}`, '_blank');
  };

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
    aoa.push(['Date', 'Bill Number', 'Product', 'Quantity (meter)', 'Base Amount (₹)', 'Shipping Charges (₹)', 'Total Debit (₹)', 'Received (₹)', 'Outstanding (₹)', 'Days Elapsed', 'Status']);
    
    if (clientSales.length > 0) {
      clientSales.forEach((s: any) => {
        const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
        // Credit term limit commented out: show total days elapsed since bill creation date
        // const limitDays = selectedClientForBills?.maxDueDays || s.client?.maxDueDays || 30;
        // const days = s.isPaid ? 0 : Math.max(0, totalDays - limitDays);
        const days = s.isPaid ? 0 : totalDays;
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
    XLSX.utils.book_append_sheet(wb, ws, 'Invoice Report');
    XLSX.writeFile(wb, `InvoiceReport_${selectedClientForBills.name.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const exportToExcelTotal = () => {
    const exportData = salesHistoryList.map((s) => {
      const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
      // Credit term limit commented out: show total days elapsed since bill creation date
      // const limitDays = s.client?.maxDueDays || 30;
      // const days = s.isPaid ? 0 : Math.max(0, totalDays - limitDays);
      const days = s.isPaid ? 0 : totalDays;
      return {
        'Bill Number': s.billNumber,
        'Date': formatDate(s.date),
        'Customer Name': s.client.name,
        'Product': s.product.name,
        'HSN Code': s.product.hsn_code || '',
        'Quantity': s.quantity,
        'Unit': s.product.unit || '',
        'Amount (₹)': s.amount,
        'Shipping Charges (₹)': s.extraCharges,
        'Total (₹)': s.amount + s.extraCharges,
        'Days Elapsed': days,
        'Payment Status': s.isPaid ? 'PAID' : 'DUE'
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'All Bills');
    XLSX.writeFile(workbook, `Hetal_Trading_Co_All_Invoices_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // ----------------------------------------------------
  // CALCULATIONS & FILTERINGS
  // ----------------------------------------------------

  const { unpaidSalesList, totalOutstandingSum } = useMemo(() => {
    const list = salesHistoryList.filter((s) => !s.isPaid && (ledgerDeptTab === 'ALL' || s.product?.productFrom === ledgerDeptTab));
    const sum = list.reduce((acc, s) => acc + (s.amount + s.extraCharges - (s.receivedAmount || 0)), 0);
    return { unpaidSalesList: list, totalOutstandingSum: sum };
  }, [salesHistoryList, ledgerDeptTab]);

  // 1. Total inventory purchase price (Current available stock valuation at purchase price per department)
  const inventoryValuation = useMemo(() => {
    const rePrice = products
      .filter((p) => p.productFrom === 'GST')
      .reduce((sum, p) => sum + ((p.inventory || 0) * (p.purchasePrice || 0)), 0);

    const phdPrice = products
      .filter((p) => p.productFrom === 'Expense')
      .reduce((sum, p) => sum + ((p.inventory || 0) * (p.purchasePrice || 0)), 0);

    const total = rePrice + phdPrice;
    const activeVal = dashboardDeptTab === 'GST' ? rePrice : dashboardDeptTab === 'Expense' ? phdPrice : total;

    return { total, rePrice, phdPrice, activeVal };
  }, [products, dashboardDeptTab]);

  // Monthly aggregated financial logs calculation with GST / Expense department breakdowns
  const monthlyLogs = useMemo(() => {
    const monthsMap: Record<string, {
      key: string;
      label: string;
      totalSales: number;
      soldStockCost: number;
      monthExpenses: number;
      monthProfit: number;
      outstandingDues: number;
      monthRevenue: number;
      salesCount: number;
      gstSales: number;
      expenseSales: number;
      reStockCost: number;
      phdStockCost: number;
      reProfit: number;
      phdProfit: number;
      gstDues: number;
      expenseDues: number;
      reRevenue: number;
      phdRevenue: number;
      gstSalesCount: number;
      expenseSalesCount: number;
    }> = {};

    const now = new Date();
    const currKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const currMonthName = now.toLocaleString('default', { month: 'long', year: 'numeric' });
    
    monthsMap[currKey] = {
      key: currKey,
      label: currMonthName,
      totalSales: 0,
      soldStockCost: 0,
      monthExpenses: 0,
      monthProfit: 0,
      outstandingDues: 0,
      monthRevenue: 0,
      salesCount: 0,
      gstSales: 0,
      expenseSales: 0,
      reStockCost: 0,
      phdStockCost: 0,
      reProfit: 0,
      phdProfit: 0,
      gstDues: 0,
      expenseDues: 0,
      reRevenue: 0,
      phdRevenue: 0,
      gstSalesCount: 0,
      expenseSalesCount: 0,
    };

    salesHistoryList.forEach((s) => {
      if (!s.date) return;
      const d = new Date(s.date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('default', { month: 'long', year: 'numeric' });

      if (!monthsMap[key]) {
        monthsMap[key] = {
          key,
          label,
          totalSales: 0,
          soldStockCost: 0,
          monthExpenses: 0,
          monthProfit: 0,
          outstandingDues: 0,
          monthRevenue: 0,
          salesCount: 0,
          gstSales: 0,
          expenseSales: 0,
          reStockCost: 0,
          phdStockCost: 0,
          reProfit: 0,
          phdProfit: 0,
          gstDues: 0,
          expenseDues: 0,
          reRevenue: 0,
          phdRevenue: 0,
          gstSalesCount: 0,
          expenseSalesCount: 0,
        };
      }

      const saleTotal = s.amount + (s.extraCharges || 0);
      const pPrice = s.product?.purchasePrice || 0;
      const stockCost = s.quantity * pPrice;
      const profit = saleTotal - stockCost;
      const uncollected = !s.isPaid ? Math.max(0, saleTotal - (s.receivedAmount || 0)) : 0;
      const received = s.isPaid ? saleTotal : (s.receivedAmount || 0);

      const isGST = s.product?.productFrom === 'GST';
      const isExpense = s.product?.productFrom === 'Expense';

      monthsMap[key].totalSales += saleTotal;
      monthsMap[key].soldStockCost += stockCost;
      monthsMap[key].monthProfit += profit;
      monthsMap[key].outstandingDues += uncollected;
      monthsMap[key].monthRevenue += received;
      monthsMap[key].salesCount += 1;

      if (isGST) {
        monthsMap[key].gstSales += saleTotal;
        monthsMap[key].reStockCost += stockCost;
        monthsMap[key].reProfit += profit;
        monthsMap[key].gstDues += uncollected;
        monthsMap[key].reRevenue += received;
        monthsMap[key].gstSalesCount += 1;
      } else if (isExpense) {
        monthsMap[key].expenseSales += saleTotal;
        monthsMap[key].phdStockCost += stockCost;
        monthsMap[key].phdProfit += profit;
        monthsMap[key].expenseDues += uncollected;
        monthsMap[key].phdRevenue += received;
        monthsMap[key].expenseSalesCount += 1;
      }
    });

    // Aggregate shop expenses per month and deduct from Month Profit and Month Revenue
    (shopExpenses || []).forEach((exp) => {
      if (!exp.date) return;
      const d = new Date(exp.date);
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('default', { month: 'long', year: 'numeric' });
      if (!monthsMap[key]) {
        monthsMap[key] = {
          key,
          label,
          totalSales: 0,
          soldStockCost: 0,
          monthExpenses: 0,
          monthProfit: 0,
          outstandingDues: 0,
          monthRevenue: 0,
          salesCount: 0,
          gstSales: 0,
          expenseSales: 0,
          reStockCost: 0,
          phdStockCost: 0,
          reProfit: 0,
          phdProfit: 0,
          gstDues: 0,
          expenseDues: 0,
          reRevenue: 0,
          phdRevenue: 0,
          gstSalesCount: 0,
          expenseSalesCount: 0,
        };
      }
      monthsMap[key].monthExpenses += Number(exp.amount) || 0;
    });

    Object.values(monthsMap).forEach((m) => {
      m.monthProfit -= m.monthExpenses;
      m.reProfit -= m.monthExpenses;
      m.monthRevenue -= m.monthExpenses;
      m.reRevenue -= m.monthExpenses;
    });

    return Object.values(monthsMap).sort((a, b) => b.key.localeCompare(a.key));
  }, [salesHistoryList, shopExpenses]);

  // Selected Month details based on active dashboard department tab
  const selectedMonthData = useMemo(() => {
    const log = monthlyLogs.find((m) => m.key === selectedMonthFilter);
    const baseLog = log || {
      key: selectedMonthFilter,
      label: selectedMonthFilter,
      totalSales: 0,
      soldStockCost: 0,
      monthExpenses: 0,
      monthProfit: 0,
      outstandingDues: 0,
      monthRevenue: 0,
      salesCount: 0,
      gstSales: 0,
      expenseSales: 0,
      reStockCost: 0,
      phdStockCost: 0,
      reProfit: 0,
      phdProfit: 0,
      gstDues: 0,
      expenseDues: 0,
      reRevenue: 0,
      phdRevenue: 0,
      gstSalesCount: 0,
      expenseSalesCount: 0,
    };

    if (dashboardDeptTab === 'GST') {
      return {
        ...baseLog,
        totalSales: baseLog.gstSales,
        soldStockCost: baseLog.reStockCost,
        monthProfit: baseLog.reProfit,
        outstandingDues: baseLog.gstDues,
        monthRevenue: baseLog.reRevenue,
        salesCount: baseLog.gstSalesCount,
      };
    }
    if (dashboardDeptTab === 'Expense') {
      return {
        ...baseLog,
        totalSales: baseLog.expenseSales,
        soldStockCost: baseLog.phdStockCost,
        monthProfit: baseLog.phdProfit,
        outstandingDues: baseLog.expenseDues,
        monthRevenue: baseLog.phdRevenue,
        salesCount: baseLog.expenseSalesCount,
      };
    }

    return baseLog;
  }, [monthlyLogs, selectedMonthFilter, dashboardDeptTab]);



  // Filter client details invoices list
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
  const { clientSalesHistory, creditLedgersFiltered, totalInvoiced, totalReceivedFromLedgers, totalReceivedFromSales, totalReceived, totalDuePayment } = useMemo(() => {
    if (!selectedClientForBills) {
      return {
        clientSalesHistory: [],
        creditLedgersFiltered: [],
        totalInvoiced: 0,
        totalReceivedFromLedgers: 0,
        totalReceivedFromSales: 0,
        totalReceived: 0,
        totalDuePayment: 0,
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
      totalDuePayment: due,
    };
  }, [salesHistoryList, clientLedgers, selectedClientForBills, ledgerDeptTab]);

  // Bulk processing check
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);


  const filteredPurchaseVendors = useMemo(() => {
    if (!purchaseVendorSearch) return vendors;
    return vendors.filter(v =>
      v.name.toLowerCase().includes(purchaseVendorSearch.toLowerCase())
    );
  }, [vendors, purchaseVendorSearch]);

  const groupedPurchases = useMemo<GroupedPurchase[]>(() => {
    if (!purchases || purchases.length === 0) return [];

    const map = new Map<string, GroupedPurchase>();

    purchases.forEach((p) => {
      let key = p.purchaseGroup;
      if (!key) {
        if (p.createdAt) {
          const timeBucket = new Date(p.createdAt).toISOString().slice(0, 16);
          key = `legacy_${p.vendorId}_${p.date.slice(0, 10)}_${timeBucket}`;
        } else {
          key = `single_${p.id}`;
        }
      }

      if (!map.has(key)) {
        map.set(key, {
          purchaseGroup: key,
          date: p.date,
          vendorId: p.vendorId,
          vendor: p.vendor,
          items: [p],
          totalAmount: p.totalAmount,
          totalQuantity: p.quantity,
          createdAt: p.createdAt,
        });
      } else {
        const existing = map.get(key)!;
        existing.items.push(p);
        existing.totalAmount += p.totalAmount;
        existing.totalQuantity += p.quantity;
      }
    });

    return Array.from(map.values());
  }, [purchases]);

  const vendorFinancialSummaries = useMemo(() => {
    const summaryMap: Record<number, { totalPurchased: number; totalPaid: number; totalReturns: number; due: number; purchaseCount: number }> = {};
    vendors.forEach(v => {
      const totalPurchased = purchases
        .filter(p => p.vendorId === v.id)
        .reduce((s, p) => s + Math.max(0, (p.totalAmount || 0) - (p.extraCharges || 0)), 0);
      const totalPaid = vendorPayments
        .filter(vp => vp.vendorId === v.id)
        .reduce((s, vp) => s + (vp.amount || 0), 0);
      const totalReturns = (purchaseReturnsList || [])
        .filter((pr: any) => pr.vendorId === v.id)
        .reduce((s: number, pr: any) => s + (pr.totalAmount || 0), 0);
      const purchaseCount = groupedPurchases.filter(gp => gp.vendorId === v.id).length;
      summaryMap[v.id] = {
        totalPurchased,
        totalPaid,
        totalReturns,
        due: totalPurchased - totalPaid - totalReturns,
        purchaseCount
      };
    });
    return summaryMap;
  }, [vendors, purchases, vendorPayments, groupedPurchases, purchaseReturnsList]);

  const totalVendorDue = useMemo(() => {
    return Object.values(vendorFinancialSummaries).reduce((sum, s) => sum + Math.max(0, s.due || 0), 0);
  }, [vendorFinancialSummaries]);

  const vendorsWithDueCount = useMemo(() => {
    return Object.values(vendorFinancialSummaries).filter((s) => (s.due || 0) > 0).length;
  }, [vendorFinancialSummaries]);

  const vendorGroupedPurchases = useMemo(() => {
    if (!selectedVendorForDetail) return [];
    return groupedPurchases.filter(gp => gp.vendorId === selectedVendorForDetail.id);
  }, [groupedPurchases, selectedVendorForDetail]);

  const vendorTotalPurchases = useMemo(() => {
    if (!selectedVendorForDetail) return 0;
    return purchases
      .filter((p) => p.vendorId === selectedVendorForDetail.id)
      .reduce((sum, p) => sum + Math.max(0, (p.totalAmount || 0) - (p.extraCharges || 0)), 0);
  }, [purchases, selectedVendorForDetail]);

  const vendorTotalPaid = useMemo(() => {
    if (!selectedVendorForDetail) return 0;
    return vendorPayments
      .filter((vp) => vp.vendorId === selectedVendorForDetail.id)
      .reduce((sum, vp) => sum + (vp.amount || 0), 0);
  }, [vendorPayments, selectedVendorForDetail]);

  const vendorTotalReturns = useMemo(() => {
    if (!selectedVendorForDetail) return 0;
    return (purchaseReturnsList || [])
      .filter((pr: any) => pr.vendorId === selectedVendorForDetail.id)
      .reduce((sum: number, pr: any) => sum + (pr.totalAmount || 0), 0);
  }, [purchaseReturnsList, selectedVendorForDetail]);

  const vendorDueAmount = vendorTotalPurchases - vendorTotalPaid - vendorTotalReturns;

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

  const filteredPurchasesTable = useMemo(() => {
    const combined: any[] = [];

    // 1. Regular Purchases
    if (purchaseTypeFilter !== 'RETURNS') {
      let list = groupedPurchases;
      if (purchaseTableDept !== 'ALL') {
        list = list.filter(g => g.items.some(item => item.product?.productFrom === purchaseTableDept));
      }
      list.forEach(g => {
        combined.push({
          type: 'PURCHASE',
          id: g.items[0]?.id ? `purchase_group_${g.items[0].id}` : (g.purchaseGroup || 'purchase_group'),
          date: g.date,
          vendor: g.vendor,
          vendorId: g.vendorId,
          items: g.items,
          totalAmount: g.totalAmount,
          totalQuantity: g.totalQuantity,
          rawGroup: g,
        });
      });
    }

    // 2. Purchase Returns (Credit Notes)
    if (purchaseTypeFilter !== 'PURCHASES') {
      let retList = purchaseReturnsList || [];
      if (purchaseTableDept !== 'ALL') {
        retList = retList.filter((r: any) => r.department === purchaseTableDept);
      }
      retList.forEach((r: any) => {
        combined.push({
          type: 'RETURN',
          id: `purchase_return_${r.id}`,
          returnId: r.id,
          creditNoteNumber: r.creditNoteNumber,
          originalBillNumber: r.originalBillNumber,
          reason: r.reason,
          date: r.date,
          vendor: r.vendor,
          vendorId: r.vendorId,
          items: r.items,
          totalAmount: r.totalAmount,
          totalQuantity: (r.items || []).reduce((sum: number, it: any) => sum + (it.quantity || 0), 0),
          rawReturn: r,
        });
      });
    }

    let result = combined;
    if (purchaseSearchQuery.trim()) {
      const q = purchaseSearchQuery.toLowerCase().trim();
      result = result.filter(row => {
        const matchVendor = row.vendor?.name?.toLowerCase().includes(q) || row.vendor?.mobileNumber?.includes(q);
        const matchProduct = row.items?.some((i: any) =>
          i.product?.name?.toLowerCase().includes(q) ||
          i.product?.hsnCode?.toLowerCase().includes(q)
        );
        const matchDate = new Date(row.date).toLocaleDateString().toLowerCase().includes(q);
        const matchCost = row.totalAmount.toString().includes(q);
        const matchCN = row.creditNoteNumber?.toLowerCase().includes(q);
        return matchVendor || matchProduct || matchDate || matchCost || matchCN || (row.type === 'RETURN' && 'return credit note cn'.includes(q));
      });
    }

    result.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return result;
  }, [groupedPurchases, purchaseReturnsList, purchaseTableDept, purchaseSearchQuery, purchaseTypeFilter]);

  const handleVendorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorForm.name || !vendorForm.mobileNumber || !vendorForm.address) {
      setVendorError('Name, mobile, and address fields are required');
      return;
    }
    if (!isValidIndianPhone(vendorForm.mobileNumber)) {
      setVendorError('Please enter a valid 10-digit Indian mobile number (starting with 6-9)');
      return;
    }
    if (vendorForm.gstNumber.trim() && !isValidGstNumber(vendorForm.gstNumber)) {
      setVendorError('Please enter a valid 15-character Indian GSTIN (e.g. 24AGWPD0844K1Z7)');
      return;
    }
    if (editingVendor) {
      updateVendorMutation.mutate({
        id: editingVendor.id,
        ...vendorForm,
      });
    } else {
      createVendorMutation.mutate(vendorForm);
    }
  };

  const getTabTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return 'Dashboard';
      case 'daily-entry':
        return 'Sales desk';
      case 'bills':
        return 'Invoices';
      case 'purchases':
        return 'Product Inventory Purchases';
      case 'vendors':
        return 'Vendor Supplier Directory';
      case 'clients':
        return 'Customer accounts directory';
      case 'products':
        return 'Product Specs Catalog';
      case 'categories':
        return 'Product Categories';
      case 'units':
        return 'Measuring Units';
      case 'expenses':
        return 'Shop Expenses';
      case 'users':
        return 'User operator credentials';
      default:
        return 'Security Console';
    }
  };

  return (
    <DashboardShell title={getTabTitle()}>
      {/* ====================================================
          TAB 1: DASHBOARD (ADMIN MASTER SUMMARY)
          ==================================================== */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Header & Department / Month Filter Bar */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-zinc-200/80 shadow-sm flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 sm:gap-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-zinc-900 flex flex-wrap items-center gap-2">
                <span>Month Summary &amp; Performance Metrics</span>
                <span className="text-[11px] sm:text-xs bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full font-bold whitespace-nowrap shrink-0">
                  {selectedMonthData.label}
                </span>
              </h2>
              <p className="text-[11px] sm:text-xs text-zinc-400 mt-0.5">Filter financial summary metrics by month.</p>
            </div>
            
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full lg:w-auto">
              {/* Selected Month Dropdown */}
              <div className="flex items-center space-x-2 w-full sm:w-auto">
                <span className="text-xs font-semibold text-zinc-500 whitespace-nowrap">Selected Month:</span>
                <select
                  value={selectedMonthFilter}
                  onChange={(e) => setSelectedMonthFilter(e.target.value)}
                  className="flex-1 sm:flex-none text-xs font-bold border border-zinc-300 rounded-xl px-3 py-2 text-zinc-800 bg-zinc-50 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6] cursor-pointer"
                >
                  {monthlyLogs.map((log) => (
                    <option key={log.key} value={log.key}>
                      {log.label} ({log.salesCount} bills)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Financials Overview Card */}
          <div className="p-4 rounded-2xl border bg-white border-zinc-200/80 shadow-xs">
            <div className="flex justify-between items-center mb-3">
              <div className="flex items-center space-x-2">
                <span className="w-3 h-3 rounded-full bg-[#0B2747]"></span>
                <h4 className="text-xs font-black uppercase tracking-wider text-[#0B2747]">Business Financials</h4>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="bg-zinc-50/80 p-2.5 rounded-xl border border-zinc-150">
                <span className="text-[9px] font-bold text-zinc-400 block uppercase">Stock Valuation</span>
                <span className="font-mono font-bold text-indigo-700">₹{inventoryValuation.activeVal.toFixed(2)}</span>
              </div>
              <div className="bg-zinc-50/80 p-2.5 rounded-xl border border-zinc-150">
                <span className="text-[9px] font-bold text-zinc-400 block uppercase">Month Sales</span>
                <span className="font-mono font-bold text-sky-700">₹{selectedMonthData.totalSales.toFixed(2)}</span>
              </div>
              <div className="bg-zinc-50/80 p-2.5 rounded-xl border border-zinc-150">
                <span className="text-[9px] font-bold text-zinc-400 block uppercase">Month Expenses</span>
                <span className="font-mono font-bold text-orange-600">₹{selectedMonthData.monthExpenses.toFixed(2)}</span>
              </div>
              <div className="bg-zinc-50/80 p-2.5 rounded-xl border border-zinc-150">
                <span className="text-[9px] font-bold text-zinc-400 block uppercase">Month Profit</span>
                <span className={`font-mono font-bold ${selectedMonthData.monthProfit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>₹{selectedMonthData.monthProfit.toFixed(2)}</span>
              </div>
              <Link
                href="/admin/bills"
                className="group bg-rose-50/60 hover:bg-rose-50 p-2.5 rounded-xl border border-rose-200/80 hover:border-rose-300 transition-all block"
                title="View customer pending dues and invoices"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9px] font-bold text-rose-600 uppercase">Customer Dues (Month)</span>
                  <span className="text-[10px] font-bold text-rose-500 group-hover:translate-x-0.5 transition-transform">&rarr;</span>
                </div>
                <span className="font-mono font-bold text-rose-700 block">₹{selectedMonthData.outstandingDues.toFixed(2)}</span>
                <span className="text-[9px] font-semibold text-rose-500/80 block mt-0.5">Pending to receive</span>
              </Link>
              <Link
                href="/admin/vendors"
                className="group bg-amber-50/60 hover:bg-amber-50 p-2.5 rounded-xl border border-amber-200/80 hover:border-amber-300 transition-all block"
                title="View vendor payable dues"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9px] font-bold text-amber-700 uppercase">Vendor Dues (Total)</span>
                  <span className="text-[10px] font-bold text-amber-600 group-hover:translate-x-0.5 transition-transform">&rarr;</span>
                </div>
                <span className="font-mono font-bold text-amber-800 block">₹{totalVendorDue.toFixed(2)}</span>
                <span className="text-[9px] font-semibold text-amber-600/90 block mt-0.5">
                  To pay ({vendorsWithDueCount} vendor{vendorsWithDueCount === 1 ? '' : 's'})
                </span>
              </Link>
            </div>
          </div>

          {/* 7 Summary stats widgets */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7 gap-3 sm:gap-4">
            <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-zinc-200/80 shadow-sm space-y-1 min-w-0">
              <span className="text-[9px] sm:text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Total Inventory Purchase Price</span>
              <span className="text-sm sm:text-lg xl:text-xl font-black text-blue-600 font-mono block break-all">₹{inventoryValuation.activeVal.toFixed(2)}</span>
            </div>
            <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-zinc-200/80 shadow-sm space-y-1 min-w-0">
              <span className="text-[9px] sm:text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Total Sale of {selectedMonthData.label}</span>
              <span className="text-sm sm:text-lg xl:text-xl font-black text-sky-600 font-mono block break-all">₹{selectedMonthData.totalSales.toFixed(2)}</span>
            </div>
            <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-zinc-200/80 shadow-sm space-y-1 min-w-0">
              <span className="text-[9px] sm:text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Purchase Price of Sold Stock</span>
              <span className="text-sm sm:text-lg xl:text-xl font-black text-amber-600 font-mono block break-all">₹{selectedMonthData.soldStockCost.toFixed(2)}</span>
            </div>
            <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-zinc-200/80 shadow-sm space-y-1 min-w-0">
              <span className="text-[9px] sm:text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Total Month Expenses</span>
              <span className="text-sm sm:text-lg xl:text-xl font-black text-orange-600 font-mono block break-all">₹{selectedMonthData.monthExpenses.toFixed(2)}</span>
            </div>
            <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-zinc-200/80 shadow-sm space-y-1 min-w-0">
              <span className="text-[9px] sm:text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Total Month Profit</span>
              <span className={`text-sm sm:text-lg xl:text-xl font-black font-mono block break-all ${selectedMonthData.monthProfit < 0 ? 'text-rose-600' : 'text-[#1BA8E6]'}`}>₹{selectedMonthData.monthProfit.toFixed(2)}</span>
            </div>
            <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-zinc-200/80 shadow-sm space-y-1 min-w-0">
              <span className="text-[9px] sm:text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Month Outstanding Dues</span>
              <span className="text-sm sm:text-lg xl:text-xl font-black text-rose-600 font-mono block break-all">₹{selectedMonthData.outstandingDues.toFixed(2)}</span>
            </div>
            <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-zinc-200/80 shadow-sm space-y-1 min-w-0 col-span-2 sm:col-span-1">
              <span className="text-[9px] sm:text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Total Month Revenue</span>
              <span className={`text-sm sm:text-lg xl:text-xl font-black font-mono block break-all ${selectedMonthData.monthRevenue < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>₹{selectedMonthData.monthRevenue.toFixed(2)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top Outstanding Clients progress map */}
            <div className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm space-y-6">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Top Outstanding Customer Balances</h3>
                  <p className="text-xs text-zinc-400 mt-1">Largest pending receivables and debt accounts currently open.</p>
                </div>
                {dashboardDeptTab !== 'ALL' && (
                  <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase ${dashboardDeptTab === 'GST' ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                    {dashboardDeptTab} Dept
                  </span>
                )}
              </div>

              <div className="space-y-4">
                {(() => {
                  const clientDues = clients.map((c) => {
                    const due = salesHistoryList
                      .filter((s) => s.clientId === c.id && !s.isPaid && (dashboardDeptTab === 'ALL' || s.product?.productFrom === dashboardDeptTab))
                      .reduce((sum, s) => sum + (s.amount + s.extraCharges - (s.receivedAmount || 0)), 0);

                    const gstDue = salesHistoryList
                      .filter((s) => s.clientId === c.id && !s.isPaid && s.product?.productFrom === 'GST')
                      .reduce((sum, s) => sum + (s.amount + s.extraCharges - (s.receivedAmount || 0)), 0);

                    const expenseDue = salesHistoryList
                      .filter((s) => s.clientId === c.id && !s.isPaid && s.product?.productFrom === 'Expense')
                      .reduce((sum, s) => sum + (s.amount + s.extraCharges - (s.receivedAmount || 0)), 0);

                    return { name: c.name, due, gstDue, expenseDue };
                  })
                  .filter((c) => c.due > 0)
                  .sort((a, b) => b.due - a.due)
                  .slice(0, 5);

                  if (clientDues.length === 0) {
                    return <div className="text-center py-6 text-zinc-500 text-xs font-semibold">No pending balances in the registry!</div>;
                  }

                  const maxDue = clientDues[0]?.due || 1;

                  return clientDues.map((c) => {
                    const percentage = Math.min(100, (c.due / maxDue) * 100);
                    return (
                      <div key={c.name} className="space-y-2">
                        <div className="flex justify-between items-center text-xs font-bold">
                          <span className="text-zinc-800">{c.name}</span>
                          <div className="flex items-center space-x-2">
                            {dashboardDeptTab === 'ALL' && (
                              <div className="flex space-x-1.5 text-[9px] font-mono">
                                {c.gstDue > 0 && <span className="bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded">GST: ₹{c.gstDue.toFixed(0)}</span>}
                                {c.expenseDue > 0 && <span className="bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded">Expense: ₹{c.expenseDue.toFixed(0)}</span>}
                              </div>
                            )}
                            <span className="text-rose-600 font-mono">₹{c.due.toFixed(2)}</span>
                          </div>
                        </div>
                        <div className="w-full bg-zinc-100 h-2 rounded-full overflow-hidden">
                          <div className="bg-indigo-600 h-full rounded-full" style={{ width: `${percentage}%` }} />
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Oldest unpaid invoices list */}
            <div className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm space-y-6">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Oldest Pending Bills</h3>
                  <p className="text-xs text-zinc-400 mt-1">Pending payment logs showing days elapsed since bill creation date.</p>
                </div>
                {dashboardDeptTab !== 'ALL' && (
                  <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase ${dashboardDeptTab === 'GST' ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                    {dashboardDeptTab} Dept
                  </span>
                )}
              </div>

              <div className="space-y-3">
                {(() => {
                  const oldest = salesHistoryList
                    .filter((s) => !s.isPaid && (dashboardDeptTab === 'ALL' || s.product?.productFrom === dashboardDeptTab))
                    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
                    .slice(0, 4);

                  if (oldest.length === 0) {
                    return <div className="text-center py-6 text-zinc-500 text-xs font-semibold">All bills are settled!</div>;
                  }

                  return oldest.map((sale) => {
                    const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(sale.date).getTime()) / (1000 * 60 * 60 * 24)));
                    // Credit term limit commented out: show total days elapsed since bill creation date
                    // const limitDays = sale.client?.maxDueDays || 30;
                    // const days = Math.max(0, totalDays - limitDays);
                    const days = totalDays;
                    const dept = sale.product?.productFrom || 'GST';
                    return (
                      <div key={sale.id} className="flex justify-between items-center p-3.5 border border-zinc-150 rounded-xl">
                        <div>
                          <div className="text-xs font-bold text-zinc-800 flex items-center space-x-1.5">
                            <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${dept === 'GST' ? 'bg-indigo-50 text-indigo-700 border border-indigo-100' : 'bg-amber-50 text-amber-700 border border-amber-100'}`}>
                              {dept}
                            </span>
                            <span>#{sale.billNumber} &bull; {sale.client.name}</span>
                          </div>
                          <span className="text-[10px] text-zinc-400 mt-0.5 block font-mono">{sale.product.name} ({sale.quantity} {sale.product.unit}s)</span>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-bold text-rose-600 font-mono block">₹{(sale.amount + sale.extraCharges).toFixed(2)}</span>
                          <span className="text-[9px] font-bold text-rose-500 uppercase tracking-wider flex items-center justify-end mt-0.5">
                            <FiClock className="mr-1" /> {days} days old
                          </span>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>

          {/* Monthly Performance Log Table */}
          <div className="bg-white p-6 rounded-2xl border border-zinc-200/80 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Monthly Financial Performance Log Table</h3>
                <p className="text-xs text-zinc-400 mt-0.5">Historical monthly breakdown of sales, inventory costs, profits, dues, and collected revenue.</p>
              </div>
              {dashboardDeptTab !== 'ALL' && (
                <span className={`text-[10px] font-extrabold px-2.5 py-1 rounded-lg uppercase ${dashboardDeptTab === 'GST' ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                  Filtered: {dashboardDeptTab} Department Only
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 text-[10px] font-black uppercase tracking-wider text-zinc-400 bg-zinc-50/50">
                    <th className="py-3 px-4">Month & Year</th>
                    <th className="py-3 px-4">Bills Issued</th>
                    <th className="py-3 px-4">Total Sale (₹)</th>
                    <th className="py-3 px-4">Sold Stock Cost (₹)</th>
                    <th className="py-3 px-4">Month Expenses (₹)</th>
                    <th className="py-3 px-4">Month Profit (₹)</th>
                    <th className="py-3 px-4">Outstanding Dues (₹)</th>
                    <th className="py-3 px-4">Month Revenue (₹)</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-xs font-medium">
                  {monthlyLogs.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-6 text-zinc-400 text-xs">No monthly logs recorded yet.</td>
                    </tr>
                  ) : (
                    monthlyLogs.map((log) => {
                      const isSelected = log.key === selectedMonthFilter;
                      const displaySales = dashboardDeptTab === 'GST' ? log.gstSales : dashboardDeptTab === 'Expense' ? log.expenseSales : log.totalSales;
                      const displayStockCost = dashboardDeptTab === 'GST' ? log.reStockCost : dashboardDeptTab === 'Expense' ? log.phdStockCost : log.soldStockCost;
                      const displayProfit = dashboardDeptTab === 'GST' ? log.reProfit : dashboardDeptTab === 'Expense' ? log.phdProfit : log.monthProfit;
                      const displayDues = dashboardDeptTab === 'GST' ? log.gstDues : dashboardDeptTab === 'Expense' ? log.expenseDues : log.outstandingDues;
                      const displayRevenue = dashboardDeptTab === 'GST' ? log.reRevenue : dashboardDeptTab === 'Expense' ? log.phdRevenue : log.monthRevenue;
                      const displayCount = dashboardDeptTab === 'GST' ? log.gstSalesCount : dashboardDeptTab === 'Expense' ? log.expenseSalesCount : log.salesCount;

                      return (
                        <tr
                          key={log.key}
                          className={`hover:bg-zinc-50/80 transition-colors ${isSelected ? 'bg-indigo-50/40 font-semibold' : ''}`}
                        >
                          <td className="py-3.5 px-4 font-bold text-zinc-900 flex items-center space-x-2">
                            <span>{log.label}</span>
                            {isSelected && (
                              <span className="text-[9px] bg-indigo-600 text-white px-2 py-0.5 rounded-full font-bold uppercase tracking-wide">
                                Active Filter
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-zinc-600 font-mono">{displayCount} bills</td>
                          <td className="py-3.5 px-4 text-sky-600 font-bold font-mono">
                            <div>₹{displaySales.toFixed(2)}</div>
                            {dashboardDeptTab === 'ALL' && (log.gstSales > 0 || log.expenseSales > 0) && (
                              <div className="text-[9px] font-normal text-zinc-400 space-x-1 font-sans">
                                <span>GST: ₹{log.gstSales.toFixed(0)}</span>
                                <span>&bull;</span>
                                <span>Expense: ₹{log.expenseSales.toFixed(0)}</span>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-amber-600 font-bold font-mono">₹{displayStockCost.toFixed(2)}</td>
                          <td className="py-3.5 px-4 text-orange-600 font-bold font-mono">₹{log.monthExpenses.toFixed(2)}</td>
                          <td className="py-3.5 px-4 text-[#1BA8E6] font-bold font-mono">₹{displayProfit.toFixed(2)}</td>
                          <td className="py-3.5 px-4 text-rose-600 font-bold font-mono">₹{displayDues.toFixed(2)}</td>
                          <td className="py-3.5 px-4 text-emerald-600 font-bold font-mono">₹{displayRevenue.toFixed(2)}</td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              onClick={() => setSelectedMonthFilter(log.key)}
                              className={`text-[11px] px-3 py-1 rounded-lg font-bold transition-all ${
                                isSelected
                                  ? 'bg-indigo-600 text-white shadow-sm'
                                  : 'bg-zinc-100 text-zinc-700 hover:bg-indigo-50 hover:text-[#1BA8E6]'
                              }`}
                            >
                              {isSelected ? 'Viewing' : 'Filter Cards'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================
          TAB 2: DAILY ENTRY (ACCOUNTANT FUNCTION)
          ==================================================== */}
      {/* 2. Daily Entry Tab */}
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
                    setBillingClientId('');
                    setBillNumber('');
                    setBillExtraCharges(0);
                    setBillingItems([{ id: '1', productId: '', quantity: 1, extraCharges: 0, amount: 0, discount: 0 }]);
                    setBillingDept('GST');
                    setBillingError('');
                    setIsDailyEntryModalOpen(true);
                  }}
                  className="flex items-center px-2.5 py-1.5 h-8 text-[11px] font-semibold text-white bg-black hover:bg-zinc-800 rounded-lg shadow-xs hover:shadow transition-all cursor-pointer whitespace-nowrap"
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
              <div className="p-12 text-center text-zinc-500 text-xs font-semibold">
                {salesSearchQuery ? `No sales records found matching "${salesSearchQuery}"` : 'No daily sales logged yet.'}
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
                      <th className="px-3 py-2 text-right">Shipping Charges</th>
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
                            {isBulk ? (
                              <span className="text-zinc-400 font-normal">-</span>
                            ) : group.items.length === 1 ? (
                              <span>{group.items[0].quantity}</span>
                            ) : (
                              <div>
                                <div>{group.totalQuantity} total</div>
                                <div className="text-[10px] font-normal text-zinc-400 font-sans">({group.items.length} items)</div>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-xs align-top">
                            {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${group.totalBaseAmount.toFixed(2)}`}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-xs align-top">
                            {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${group.totalRawTotal.toFixed(2)}`}
                          </td>
                          <td className="px-3 py-2 text-right text-zinc-900 font-mono text-xs align-top">
                            {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${group.totalDiscount.toFixed(2)}`}
                          </td>
                          <td className={`px-3 py-2 text-right font-bold font-mono text-xs align-top ${
                            group.isReturn ? 'text-amber-700' : 'text-emerald-600'
                          }`}>
                            {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${group.totalDiscountedAmount.toFixed(2)}`}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-xs align-top">
                            {isBulk ? <span className="text-zinc-400 font-normal">-</span> : `₹${group.totalExtraCharges.toFixed(2)}`}
                          </td>
                          <td className={`px-3 py-2 text-right font-black font-mono text-xs align-top ${
                            group.isReturn ? 'text-amber-700' : 'text-zinc-900'
                          }`}>
                            ₹{group.totalPrice.toFixed(2)}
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
        </div>
      )}

      {/* ====================================================
          TAB 3: BILLS (MASTER-DETAIL + PAYMENT ALLOCATIONS)
          ==================================================== */}
      {activeTab === 'bills' && (
        <div className="space-y-6 animate-in fade-in duration-300">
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
                <div className="flex space-x-4">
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
                        // Overdue check commented out while credit term limit is disabled (shows Clear / Due only)
                        // const hasOverdue = dueSales.some((s) => {
                        //   const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
                        //   const limitDays = s.client?.maxDueDays || client.maxDueDays || 30;
                        //   return totalDays > limitDays;
                        // });
                        const hasOverdue = false;
                        return { client, pendingCount, gstDue, expenseDue, totalDue, hasOverdue };
                      }).filter((cs) => cs.client.name.toLowerCase().includes(billSearchQuery.toLowerCase()))
                        .sort((a, b) => b.totalDue - a.totalDue);

                      exportCustomerDuesToExcel(summaryData, ledgerDeptTab);
                    }}
                    className="flex items-center px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold rounded-xl transition-all shadow-md cursor-pointer border border-transparent"
                  >
                    <FiDownload className="mr-1.5 h-3.5 w-3.5" /> Export All Customer Due Payment Data
                  </button>

                  <div className="flex items-center space-x-6 text-xs text-zinc-500 font-medium bg-zinc-50 px-4 py-2 rounded-xl border border-zinc-200">
                    <div>
                      <span>Outstanding: </span>
                      <span className="font-bold text-rose-600 font-mono">{formatCurrency(totalOutstandingSum)}</span>
                    </div>
                    <div>
                      <span>Bills count: </span>
                      <span className="font-bold text-zinc-800 font-mono">{unpaidSalesList.length}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Client Summary Table */}
              <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
                <div className="p-6 border-b border-zinc-150 flex justify-between items-center bg-zinc-50/20">
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Customer Accounts Dues</h3>
                    <p className="text-xs text-zinc-500 mt-1">Outstanding balances, invoice count, and credit terms status per customer.</p>
                  </div>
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
                          <th className="px-3 py-2 text-right">Total Due Payment</th>
                          {/* Credit term limit commented out */}
                          {/* <th className="px-3 py-2 text-center">Allowed Terms Limit</th> */}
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

                            // Overdue check commented out while credit term limit is disabled (shows Clear / Due only)
                            // const hasOverdue = dueSales.some((s) => {
                            //   const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
                            //   const limitDays = s.client?.maxDueDays || client.maxDueDays || 30;
                            //   return totalDays > limitDays;
                            // });
                            const hasOverdue = false;

                            return { client, pendingCount, gstDue, expenseDue, totalDue, hasOverdue };
                          });

                          const filteredSummary = clientBillsSummary.filter((cs) =>
                            cs.client.name.toLowerCase().includes(billSearchQuery.toLowerCase())
                          );

                          const sortedSummary = [...filteredSummary].sort((a, b) => b.totalDue - a.totalDue);

                          if (sortedSummary.length === 0) {
                            return (
                              <tr>
                                <td colSpan={5} className="px-6 py-12 text-center text-zinc-500 font-semibold">
                                  No customer records match the search lookup.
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
                              <td className="px-3 py-2 text-right font-bold font-mono text-xs text-zinc-900 font-bold">
                                {formatCurrency(totalDue)}
                              </td>
                              {/* Credit term limit commented out */}
                              {/* <td className="px-3 py-2 text-center text-zinc-600 font-mono text-xs">
                                {client.maxDueDays}
                              </td> */}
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
                      {formatCurrency(totalDuePayment)}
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
                        {/* Credit term limit commented out */}
                        {/* Allowed term: {selectedClientForBills.maxDueDays} Days &bull; */} {selectedClientForBills.address}
                      </p>
                    </div>
                  </div>
                  
                  {/* Quick stats and Record Payment button */}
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
                          <FiPrinter className="mr-1 h-3 w-3" /> Print Invoice / PDF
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
                    No customer invoices match the filters.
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
                          <th className="px-3 py-2 text-right font-semibold">Shipping Charges</th>
                          <th className="px-3 py-2 text-right font-semibold">Total Price</th>
                          <th className="px-3 py-2 text-right font-semibold">Received</th>
                          <th className="px-3 py-2 text-right font-semibold">Due</th>
                          <th className="px-3 py-2 text-center font-semibold">Days Elapsed</th>
                          {/* Credit term limit commented out */}
                          {/* <th className="px-3 py-2 text-center font-semibold">Credit Limit</th> */}
                          <th className="px-3 py-2 text-center font-semibold">Payment Status</th>
                          <th className="px-3 py-2 text-right font-semibold">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                        {groupedClientInvoices.map((group) => {
                          const isBulk = group.billNumber?.startsWith('BULK') || group.items.some((i: any) => (i.product?.name || '').toLowerCase().includes('bulk'));
                          const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(group.date).getTime()) / (1000 * 60 * 60 * 24)));
                          // Credit term limit commented out: show total days elapsed since bill creation date
                          // const limitDays = selectedClientForBills?.maxDueDays || group.items[0]?.client?.maxDueDays || 30;
                          // const daysElapsed = group.isPaid ? 0 : Math.max(0, totalDays - limitDays);
                          const daysElapsed = group.isPaid ? 0 : totalDays;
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
                              {/* Credit term limit commented out */}
                              {/* <td className="px-3 py-2 text-center font-mono font-medium text-xs text-zinc-500 align-top">
                                {selectedClientForBills?.maxDueDays || 30} Days
                              </td> */}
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
                                  title="Click to toggle status for this bill"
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
                  const creditLedgers = clientLedgers.filter((l: any) => 
                    l.type === 'CREDIT' && (ledgerDeptTab === 'ALL' || l.department === ledgerDeptTab)
                  );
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
                                {new Date(item.date).toLocaleDateString('en-IN', {
                                  year: 'numeric',
                                  month: 'short',
                                  day: 'numeric'
                                })}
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
                                  <button
                                    onClick={() => handleDeletePaymentLog(item)}
                                    className="p-1 text-zinc-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                    title="Delete Payment Log"
                                  >
                                    <FiTrash2 className="h-3.5 w-3.5" />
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

      {/* ====================================================
          TAB 4: CLIENTS (WITH FULL ADD, EDIT, DELETE)
          ==================================================== */}
      {activeTab === 'clients' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-zinc-100 flex flex-wrap justify-between items-center gap-4 bg-zinc-50/20">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Customer Accounts registry</h3>
                <p className="text-xs text-zinc-400 mt-1">Manage accounts, credit limits, or delete Customers permanently.</p>
              </div>
              <div className="flex items-center space-x-3 w-full sm:w-auto">
                <div className="relative flex-1 sm:flex-initial">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
                    <FiSearch className="h-4 w-4" />
                  </span>
                  <input
                    type="text"
                    placeholder="Search customer directory..."
                    value={clientSearchQuery}
                    onChange={(e) => setClientSearchQuery(e.target.value)}
                    className="pl-9 pr-4 py-2 border border-zinc-200 rounded-xl text-xs w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors text-zinc-800 bg-white placeholder-zinc-500 font-medium"
                  />
                </div>
                <button
                  onClick={() => {
                    setEditingClient(null);
                    setClientForm({ name: '', mobileNumber: '', address: '', state: 'Gujarat', pincode: '', gstNumber: '', maxDueDays: 30 });
                    setClientError('');
                    setClientSuccess('');
                    setIsClientModalOpen(true);
                  }}
                  className="flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#0B2747] hover:bg-[#133863] rounded-xl shadow transition-all cursor-pointer whitespace-nowrap"
                >
                  <FiPlus className="mr-1.5 h-4 w-4" /> Add Customer
                </button>
              </div>
            </div>

            {clientsLoading ? (
              <div className="p-12 text-center text-zinc-400">
                <FiLoader className="animate-spin h-6 w-6 mx-auto mb-2 text-indigo-500" />
                <span className="text-xs font-semibold text-zinc-500">Loading clients...</span>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                  <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                    <tr>
                      <th className="px-3 py-2">Customer Name</th>
                      <th className="px-3 py-2">Contact Phone</th>
                      <th className="px-3 py-2">Billing Address</th>
                      {/* Credit term limit commented out */}
                      {/* <th className="px-3 py-2 text-center">Credit Term Limit</th> */}
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                    {(() => {
                      const filtered = clients.filter((c) =>
                        c.name.toLowerCase().includes(clientSearchQuery.toLowerCase()) ||
                        c.mobileNumber.includes(clientSearchQuery) ||
                        (c.gstNumber && c.gstNumber.toLowerCase().includes(clientSearchQuery.toLowerCase()))
                      );

                      if (filtered.length === 0) {
                        return (
                          <tr>
                            <td colSpan={4} className="px-6 py-12 text-center text-zinc-500 font-semibold">
                              No clients match the query lookup.
                            </td>
                          </tr>
                        );
                      }

                      return filtered.map((cust) => (
                        <tr key={cust.id} className="hover:bg-zinc-50/10 transition-colors">
                          <td className="px-3 py-2">
                            <div className="font-bold text-zinc-900">{cust.name}</div>
                            {cust.gstNumber && (
                              <div className="text-[10px] font-mono font-semibold text-indigo-600 mt-0.5">
                                GSTIN: {cust.gstNumber}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-zinc-550 font-medium text-xs font-mono">
                            <span className="flex items-center">
                              <span className="mr-1.5 text-zinc-600">📞</span>
                              {cust.mobileNumber}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-zinc-500 text-xs">
                            <span className="flex items-start">
                              <span className="mr-1.5 mt-0.5 text-zinc-600 flex-shrink-0">📍</span>
                              <div>
                                <div className="font-semibold text-zinc-800">{cust.address}</div>
                                <div className="text-[10px] text-zinc-400 font-medium mt-0.5">{cust.state} &bull; {cust.pincode}</div>
                              </div>
                            </span>
                          </td>
                          {/* Credit term limit commented out */}
                          {/* <td className="px-3 py-2 text-center font-bold text-zinc-900 font-mono text-xs">
                            {cust.maxDueDays} Days
                          </td> */}
                          <td className="px-3 py-2 text-right">
                            <div className="flex items-center justify-end space-x-3">
                              <button
                                onClick={() => {
                                  setEditingClient(cust);
                                  setClientForm({
                                    name: cust.name,
                                    mobileNumber: cust.mobileNumber,
                                    address: cust.address,
                                    state: normalizeIndianState(cust.state) || 'Gujarat',
                                    pincode: cust.pincode,
                                    gstNumber: cust.gstNumber || '',
                                    maxDueDays: cust.maxDueDays,
                                  });
                                  setClientError('');
                                  setClientSuccess('');
                                  setIsClientModalOpen(true);
                                }}
                                className="text-zinc-600 hover:text-[#1BA8E6] p-1 border border-zinc-200 hover:border-indigo-200 rounded-lg transition-colors cursor-pointer bg-white"
                                title="Edit customer profile"
                              >
                                <FiEdit className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={async () => {
                                  const confirmed = await showConfirm({
                                    title: 'Delete Customer',
                                    message: `Are you sure you want to delete customer '${cust.name}'? This will delete all their invoices permanently.`,
                                    confirmText: 'Delete',
                                    variant: 'danger',
                                  });
                                  if (confirmed) {
                                    deleteClientMutation.mutate(cust.id);
                                  }
                                }}
                                className="text-rose-600 hover:text-rose-800 p-1 border border-zinc-200 hover:border-rose-200 rounded-lg transition-colors cursor-pointer bg-white"
                                title="Delete client"
                              >
                                <FiTrash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================
          TAB 5: PRODUCTS (ADD, EDIT, DELETE)
          ==================================================== */}
      {activeTab === 'products' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-zinc-100 flex flex-wrap justify-between items-center gap-4 bg-zinc-50/20">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Product specs catalog</h3>
                <p className="text-xs text-zinc-400 mt-1">Manage price specs, shops (GST/Expense), and stock levels.</p>
              </div>
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                <div className="relative flex-1 sm:flex-initial">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
                    <FiSearch className="h-4 w-4" />
                  </span>
                  <input
                    type="text"
                    placeholder="Search catalog..."
                    value={productSearchQuery}
                    onChange={(e) => setProductSearchQuery(e.target.value)}
                    className="pl-9 pr-4 py-2 border border-zinc-200 rounded-xl text-xs w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors text-zinc-800 bg-white placeholder-zinc-500 font-medium"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const filteredToExport = products.filter((p) => {
                      const matchesDept = productDeptTab === 'ALL' || p.productFrom === productDeptTab;
                      const matchesSearch = p.name.toLowerCase().includes(productSearchQuery.toLowerCase()) ||
                        p.hsnCode.toLowerCase().includes(productSearchQuery.toLowerCase());
                      return matchesDept && matchesSearch;
                    }).sort((a, b) => {
                      const nameComp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
                      if (nameComp !== 0) return nameComp;
                      return a.hsnCode.localeCompare(b.hsnCode, undefined, { numeric: true, sensitivity: 'base' });
                    });
                    exportProductsToExcel(
                      filteredToExport,
                      productDeptTab,
                      `Products_Catalog_${productDeptTab}_${new Date().toISOString().slice(0, 10)}.xlsx`
                    );
                  }}
                  className="flex items-center px-3.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 rounded-xl shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                >
                  <FiDownload className="mr-1.5 h-4 w-4 text-emerald-600" /> Export Excel
                </button>
                <button
                  onClick={() => {
                    setEditingProduct(null);
                    setProductForm({ name: '', hsnCode: '', purchasePrice: '', sellingPrice: '', gstRate: 18, unit: '', productFrom: 'GST', inventory: '' });
                    setProductError('');
                    setIsProductModalOpen(true);
                  }}
                  className="flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#0B2747] hover:bg-[#133863] rounded-xl shadow transition-all cursor-pointer whitespace-nowrap"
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
                      <th className="px-3 py-2">Serial No.</th>
                      <th className="px-3 py-2">HSN Code</th>
                      <th className="px-3 py-2">Product Name</th>
                      <th className="px-3 py-2 text-right">Purchase Price</th>
                      <th className="px-3 py-2 text-right">Selling Price</th>
                      <th className="px-3 py-2 text-center">GST</th>
                      <th className="px-3 py-2 text-center">Available Stock</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                    {(() => {
                      const filtered = products.filter((p) => {
                        const matchesDept = productDeptTab === 'ALL' || p.productFrom === productDeptTab;
                        const matchesSearch = p.name.toLowerCase().includes(productSearchQuery.toLowerCase()) ||
                          p.hsnCode.toLowerCase().includes(productSearchQuery.toLowerCase()) ||
                          (p.serialNumber || '').toLowerCase().includes(productSearchQuery.toLowerCase());
                        return matchesDept && matchesSearch;
                      }).sort((a, b) => {
                        const nameComp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
                        if (nameComp !== 0) return nameComp;
                        return a.hsnCode.localeCompare(b.hsnCode, undefined, { numeric: true, sensitivity: 'base' });
                      });

                      if (filtered.length === 0) {
                        return (
                          <tr>
                            <td colSpan={8} className="px-6 py-12 text-center text-zinc-500 font-semibold">
                              No products matching search layout.
                            </td>
                          </tr>
                        );
                      }

                      return filtered.map((prod) => (
                        <tr key={prod.id} className="hover:bg-zinc-50/10 transition-colors">
                          <td className="px-3 py-2 font-mono font-bold text-[#0B2747] text-xs whitespace-nowrap">{prod.serialNumber || '-'}</td>
                          <td className="px-3 py-2 font-mono font-bold text-zinc-900 text-xs">#{prod.hsnCode}</td>
                          <td className="px-3 py-2 font-bold text-zinc-900">{prod.name}</td>
                          <td className="px-3 py-2 text-right font-mono text-zinc-800 text-xs">₹{prod.purchasePrice.toFixed(2)}</td>
                          <td className="px-3 py-2 text-right font-mono text-zinc-800 text-xs">₹{(prod.sellingPrice || 0).toFixed(2)}</td>
                          <td className="px-3 py-2 text-center font-mono text-zinc-800 text-xs">{`${prod.gstRate ?? 18}%`}</td>
                          <td className={`px-3 py-2 text-center font-mono font-bold text-xs ${prod.inventory <= 5 ? 'text-rose-600' : 'text-zinc-600'}`}>
                            {prod.inventory} / {prod.unit}s
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex items-center justify-end space-x-3">
                              <button
                                onClick={() => {
                                  setEditingProduct(prod);
                                  setProductForm({
                                    name: prod.name,
                                    hsnCode: prod.hsnCode,
                                    purchasePrice: prod.purchasePrice === 0 ? '' : prod.purchasePrice.toString(),
                                    sellingPrice: prod.sellingPrice === 0 ? '' : prod.sellingPrice.toString(),
                                    gstRate: prod.productFrom === 'Expense' ? 0 : (prod.gstRate ?? 18),
                                    unit: prod.unit || 'mtr',
                                    productFrom: prod.productFrom || 'GST',
                                    inventory: prod.inventory === 0 ? '' : prod.inventory.toString(),
                                  });
                                  setProductError('');
                                  setIsProductModalOpen(true);
                                }}
                                className="text-zinc-600 hover:text-[#1BA8E6] p-1 border border-zinc-200 hover:border-indigo-200 rounded-lg transition-colors cursor-pointer bg-white"
                                title="Edit product specification"
                              >
                                <FiEdit className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={async () => {
                                  const confirmed = await showConfirm({
                                    title: 'Delete Product',
                                    message: `Delete product ${prod.name}?`,
                                    confirmText: 'Delete',
                                    variant: 'danger',
                                  });
                                  if (confirmed) {
                                    deleteProductMutation.mutate(prod.id);
                                  }
                                }}
                                className="text-rose-600 hover:text-rose-800 p-1 border border-zinc-200 hover:border-rose-200 rounded-lg transition-colors cursor-pointer bg-white"
                                title="Delete product"
                              >
                                <FiTrash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================
          TAB 6: MANAGE USERS (ADMIN OPERATIONS & DELETES)
          ==================================================== */}
      {activeTab === 'users' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-zinc-100 flex flex-wrap justify-between items-center gap-4 bg-zinc-50/20">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">System Operator security logs</h3>
                <p className="text-xs text-zinc-400 mt-1">Manage platform operator credentials, suspend access, or delete profiles.</p>
              </div>
              <button
                onClick={() => {
                  setUserForm({ name: '', email: '', password: '', role: 'ACCOUNTANT' });
                  setUserError('');
                  setIsUserModalOpen(true);
                }}
                className="flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#0B2747] hover:bg-[#133863] rounded-xl shadow transition-all cursor-pointer"
              >
                <FiUserPlus className="mr-1.5 h-4 w-4" /> Add Operator
              </button>
            </div>

            {usersLoading ? (
              <div className="p-12 text-center text-zinc-400">
                <FiLoader className="animate-spin h-6 w-6 mx-auto mb-2 text-indigo-500" />
                <span className="text-xs font-semibold text-zinc-500">Loading user directory...</span>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                  <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                    <tr>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Email Address</th>
                      <th className="px-3 py-2">Operator System Role</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Registered Date</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                    {users.map((userItem) => (
                      <tr key={userItem.id} className="hover:bg-zinc-50/10 transition-colors">
                        <td className="px-3 py-2 font-bold text-zinc-900">{userItem.name}</td>
                        <td className="px-3 py-2 text-zinc-550 font-medium text-xs font-mono">{userItem.email}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold border uppercase ${
                              userItem.role === 'ADMIN'
                                ? 'bg-rose-100 text-rose-800 border-rose-200'
                                : userItem.role === 'ACCOUNTANT'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : 'bg-indigo-100 text-indigo-800 border-indigo-200'
                            }`}
                          >
                            {userItem.role}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          {userItem.isActive ? (
                            <span className="inline-flex items-center text-xs font-semibold text-emerald-600">
                              <FiCheckCircle className="mr-1.5 h-3.5 w-3.5" /> Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center text-xs font-semibold text-zinc-400">
                              <FiXCircle className="mr-1.5 h-3.5 w-3.5" /> Suspended
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-zinc-400 text-xs font-medium">
                          {new Date(userItem.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="flex items-center justify-end space-x-3">
                            <button
                              onClick={() =>
                                toggleUserMutation.mutate({
                                  userId: userItem.id,
                                  isActive: !userItem.isActive,
                                })
                              }
                              className={`text-xs font-bold underline hover:no-underline transition-colors cursor-pointer ${
                                userItem.isActive
                                  ? 'text-rose-600 hover:text-rose-800'
                                  : 'text-emerald-600 hover:text-emerald-800'
                              }`}
                            >
                              {userItem.isActive ? 'Suspend' : 'Reactivate'}
                            </button>
                            <button
                              onClick={async () => {
                                const confirmed = await showConfirm({
                                  title: 'Delete System User',
                                  message: `Are you sure you want to delete system user ${userItem.name}?`,
                                  confirmText: 'Delete',
                                  variant: 'danger',
                                });
                                if (confirmed) {
                                  deleteUserMutation.mutate(userItem.id);
                                }
                              }}
                              className="text-rose-600 hover:text-rose-800 p-1 border border-zinc-200 hover:border-rose-200 rounded-lg transition-colors cursor-pointer bg-white"
                              title="Delete user permanently"
                            >
                              <FiTrash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'ledgers' && (
        <LedgersTab clients={clients || []} />
      )}

      {activeTab === 'categories' && (
        <ProductCategoriesTab />
      )}

      {activeTab === 'units' && (
        <UnitsTab />
      )}

      {activeTab === 'expenses' && (
        <ExpensesTab />
      )}

      {/* ====================================================
          TAB: PURCHASES
          ==================================================== */}
      {activeTab === 'purchases' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* Purchase Intake Form */}
            <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm p-6 lg:col-span-1 space-y-4 max-h-[calc(100vh-140px)] overflow-y-auto">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">
                  {editingPurchase ? 'Edit Purchase Record' : 'Record New Purchase'}
                </h3>
                <p className="text-xs text-zinc-400 mt-1">
                  {editingPurchase ? 'Modify details of recorded stock purchase.' : 'Record a supplier purchase to add quantities into stock.'}
                </p>
              </div>

              {purchaseError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {purchaseError}
                </div>
              )}

              <form onSubmit={handlePurchaseSubmit} className="space-y-4">
                {/* Date */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Purchase Date
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-400">
                      <FiCalendar className="h-4 w-4" />
                    </span>
                    <input
                      type="date"
                      value={purchaseCommonForm.date}
                      onChange={(e) => setPurchaseCommonForm({ ...purchaseCommonForm, date: e.target.value })}
                      className="w-full pl-10 pr-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                      required
                    />
                  </div>
                </div>

                {/* Vendor Searchable Dropdown */}
                <div className="relative">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Select Vendor
                  </label>
                  <input
                    type="text"
                    placeholder="Search vendor name..."
                    value={purchaseVendorSearch}
                    onChange={(e) => {
                      setPurchaseVendorSearch(e.target.value);
                      setIsPurchaseVendorDropdownOpen(true);
                    }}
                    onFocus={() => setIsPurchaseVendorDropdownOpen(true)}
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  />
                  {isPurchaseVendorDropdownOpen && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setIsPurchaseVendorDropdownOpen(false)} />
                      <div className="absolute left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-zinc-200 rounded-xl shadow-lg z-20 divide-y divide-zinc-100">
                        {filteredPurchaseVendors.length === 0 ? (
                          <div className="p-3 text-center space-y-2">
                            <div className="text-xs text-zinc-400 italic">No matching vendors</div>
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setEditingVendor(null);
                                setVendorForm({
                                  name: toTitleCase(purchaseVendorSearch.trim()),
                                  mobileNumber: '',
                                  address: '',
                                  gstNumber: '',
                                });
                                setVendorError('');
                                setQuickAddVendorFromPurchase(true);
                                setIsPurchaseVendorDropdownOpen(false);
                                setIsVendorModalOpen(true);
                              }}
                              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl transition-colors cursor-pointer"
                            >
                              <FiPlus className="h-3.5 w-3.5" />
                              Add Vendor{purchaseVendorSearch.trim() ? ` "${toTitleCase(purchaseVendorSearch.trim())}"` : ''}
                            </button>
                          </div>
                        ) : (
                          filteredPurchaseVendors.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setPurchaseCommonForm({
                                  ...purchaseCommonForm,
                                  vendorId: v.id.toString(),
                                });
                                setPurchaseVendorSearch(v.name);
                                setIsPurchaseVendorDropdownOpen(false);
                              }}
                              className="w-full text-left px-4 py-2 hover:bg-zinc-50 flex justify-between items-center text-xs font-semibold text-zinc-800 cursor-pointer"
                            >
                              <span>{v.name}</span>
                              <span className="text-[10px] text-zinc-400 font-mono">{v.mobileNumber}</span>
                            </button>
                          ))
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Display selected vendor details if any */}
                {(() => {
                  const selVendor = vendors.find(v => v.id === Number(purchaseCommonForm.vendorId));
                  if (!selVendor) return null;
                  return (
                    <div className="bg-zinc-50 border border-zinc-200/80 rounded-xl p-3 text-xs space-y-1 font-semibold text-zinc-700">
                      <div className="flex justify-between">
                        <span className="text-[10px] text-zinc-400 uppercase">Selected Vendor:</span>
                        <span className="text-zinc-900">{selVendor.name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[10px] text-zinc-400 uppercase">Mobile Number:</span>
                        <span className="text-zinc-900">{selVendor.mobileNumber}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[10px] text-zinc-400 uppercase">Address:</span>
                        <span className="text-zinc-900 truncate max-w-[200px]">{selVendor.address}</span>
                      </div>
                    </div>
                  );
                })()}

                {/* PRODUCT ITEMS BUILDER */}
                <div className="space-y-4 pt-2 border-t border-zinc-100">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-extrabold uppercase tracking-wider text-zinc-700">
                      Product Items ({purchaseItems.length})
                    </label>
                  </div>

                  {purchaseItems.map((item, idx) => {
                    const filteredItemProducts = products
                      .filter(p => p.productFrom === purchaseDept)
                      .filter(p =>
                        !item.productSearch ||
                        p.name.toLowerCase().includes(item.productSearch.toLowerCase()) ||
                        p.hsnCode.toLowerCase().includes(item.productSearch.toLowerCase())
                      );
                    const selProd = products.find(p => p.id === Number(item.productId));

                    return (
                      <div key={item.id} className="bg-zinc-50/70 border border-zinc-200 rounded-2xl p-4 space-y-3 relative transition-all">
                        {/* Item Header */}
                        <div className="flex justify-between items-center pb-2 border-b border-zinc-200/60">
                          <span className="text-xs font-bold text-zinc-800 uppercase tracking-wider flex items-center">
                            <span className="w-5 h-5 rounded-full bg-[#0B2747] text-white flex items-center justify-center text-[10px] font-bold mr-2">
                              {idx + 1}
                            </span>
                            Item #{idx + 1}
                          </span>
                          {purchaseItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removePurchaseItem(item.id)}
                              className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 p-1 rounded-lg transition-colors cursor-pointer"
                              title="Remove item"
                            >
                              <FiTrash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>

                        {/* Product Searchable Dropdown */}
                        <div className="relative">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                            Select Product
                          </label>
                          <input
                            type="text"
                            placeholder="Search product name or HSN code..."
                            value={item.productSearch ?? ''}
                            onChange={(e) => {
                              updatePurchaseItem(item.id, {
                                productSearch: e.target.value,
                                isDropdownOpen: true,
                              });
                            }}
                            onFocus={() => updatePurchaseItem(item.id, { isDropdownOpen: true })}
                            className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                          />
                          {item.isDropdownOpen && (
                            <>
                              <div className="fixed inset-0 z-10" onClick={() => updatePurchaseItem(item.id, { isDropdownOpen: false })} />
                              <div className="absolute left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-zinc-200 rounded-xl shadow-lg z-20 divide-y divide-zinc-100">
                                {filteredItemProducts.length === 0 ? (
                                  <div className="p-3 text-xs text-zinc-400 text-center font-medium">
                                    No products found matching "{item.productSearch}"
                                  </div>
                                ) : (
                                  filteredItemProducts.map((p) => (
                                    <button
                                      key={p.id}
                                      type="button"
                                      onClick={() => {
                                        const selGstRate = (purchaseDept === 'Expense' || p.productFrom === 'Expense') ? 0 : (p.gstRate !== undefined ? Number(p.gstRate) : 18);
                                        const qtyNum = Number(item.quantity) || 1;
                                        const baseCost = qtyNum * p.purchasePrice;
                                        const gstCost = baseCost * (selGstRate / 100);
                                        const totalPaidWithGst = baseCost + gstCost;

                                        updatePurchaseItem(item.id, {
                                          productId: p.id.toString(),
                                          productSearch: `${p.name} (#${p.hsnCode})`,
                                          quantity: item.quantity || '1',
                                          totalAmount: totalPaidWithGst.toFixed(2),
                                          isDropdownOpen: false,
                                        });
                                      }}
                                      className="w-full text-left px-4 py-2 hover:bg-zinc-50 flex justify-between items-center text-xs font-semibold text-zinc-800"
                                    >
                                      <span>{p.name} <span className="text-[10px] font-mono text-zinc-400">#{p.hsnCode}</span></span>
                                      <span className="text-[10px] text-indigo-650 bg-indigo-50/50 px-1.5 py-0.5 rounded-md">₹{p.purchasePrice.toFixed(2)} / {p.unit}</span>
                                    </button>
                                  ))
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setProductForm({
                                      name: item.productSearch,
                                      hsnCode: '',
                                      purchasePrice: '',
                                      sellingPrice: '',
                                      gstRate: 18,
                                      unit: '',
                                      productFrom: purchaseDept,
                                      inventory: '',
                                    });
                                    setProductError('');
                                    setEditingProduct(null);
                                    setIsProductModalOpen(true);
                                    updatePurchaseItem(item.id, { isDropdownOpen: false });
                                  }}
                                  className="w-full text-left px-4 py-2.5 bg-zinc-50 hover:bg-zinc-100 flex items-center text-xs font-bold text-zinc-900 border-t border-zinc-200 cursor-pointer"
                                >
                                  <FiPlus className="mr-1.5 h-3.5 w-3.5 text-zinc-650" /> Add New Product
                                </button>
                              </div>
                            </>
                          )}
                        </div>

                        {/* Selected Product Details Badge */}
                        {selProd && (() => {
                          const gstRate = (purchaseDept === 'Expense' || selProd.productFrom === 'Expense') ? 0 : (selProd.gstRate !== undefined ? Number(selProd.gstRate) : 18);
                          const unitWithGst = selProd.purchasePrice * (1 + (gstRate / 100));
                          return (
                            <div className="bg-white border border-zinc-200/80 rounded-xl p-2.5 text-[11px] space-y-1 font-semibold text-zinc-700">
                              <div className="flex justify-between">
                                <span className="text-[10px] text-zinc-400 uppercase">Product:</span>
                                <span className="text-zinc-900 font-bold">{selProd.name} (#{selProd.hsnCode})</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-[10px] text-zinc-400 uppercase">Current Stock:</span>
                                <span className="text-zinc-900">{selProd.inventory} {selProd.unit}s</span>
                              </div>
                              <div className="flex justify-between pt-0.5 border-t border-zinc-100">
                                <span className="text-[10px] text-[#1BA8E6] uppercase font-bold">Cost per unit (inc. GST):</span>
                                <span className="text-indigo-700 font-bold font-mono">₹{unitWithGst.toFixed(2)} / {selProd.unit}</span>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Quantity, Unit Price, Discount (%), Total Paid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                              Qty
                            </label>
                            <input
                              type="number"
                              min="0.001"
                              step="any"
                              placeholder="e.g. 50"
                              value={item.quantity ?? ''}
                              onChange={(e) => {
                                const qty = e.target.value;
                                if (qty !== '' && Number(qty) < 0) return;
                                const prod = products.find(p => p.id === Number(item.productId));
                                const effectiveUnitPrice = item.unitPrice !== '' ? item.unitPrice : (prod ? prod.purchasePrice.toString() : '');
                                let amt = '';
                                if (qty && effectiveUnitPrice !== '') {
                                  const selGstRate = (purchaseDept === 'Expense' || prod?.productFrom === 'Expense') ? 0 : ((prod && prod.gstRate !== undefined) ? Number(prod.gstRate) : 18);
                                  const baseCost = Number(qty) * Number(effectiveUnitPrice);
                                  const discPercent = Number(item.discountPercent) || 0;
                                  const discAmt = baseCost * (discPercent / 100);
                                  const netBase = Math.max(0, baseCost - discAmt);
                                  const gstCost = netBase * (selGstRate / 100);
                                  amt = (netBase + gstCost).toFixed(2);
                                }
                                updatePurchaseItem(item.id, {
                                  quantity: qty,
                                  unitPrice: effectiveUnitPrice,
                                  totalAmount: amt || item.totalAmount,
                                });
                              }}
                              className="w-full px-2.5 py-1.5 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                              required
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#1BA8E6] mb-1 flex items-center justify-between">
                              <span>Unit Price (₹)</span>
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              placeholder={selProd ? String(selProd.purchasePrice) : "e.g. 500"}
                              value={item.unitPrice ?? ''}
                              onChange={(e) => {
                                const uPrice = e.target.value;
                                if (uPrice !== '' && Number(uPrice) < 0) return;
                                const prod = products.find(p => p.id === Number(item.productId));
                                const qty = Number(item.quantity) || 0;
                                let amt = '';
                                if (qty > 0 && uPrice !== '') {
                                  const selGstRate = (purchaseDept === 'Expense' || prod?.productFrom === 'Expense') ? 0 : ((prod && prod.gstRate !== undefined) ? Number(prod.gstRate) : 18);
                                  const baseCost = qty * Number(uPrice);
                                  const discPercent = Number(item.discountPercent) || 0;
                                  const discAmt = baseCost * (discPercent / 100);
                                  const netBase = Math.max(0, baseCost - discAmt);
                                  const gstCost = netBase * (selGstRate / 100);
                                  amt = (netBase + gstCost).toFixed(2);
                                }
                                updatePurchaseItem(item.id, {
                                  unitPrice: uPrice,
                                  totalAmount: amt || item.totalAmount,
                                });
                              }}
                              className="w-full px-2.5 py-1.5 border border-indigo-200 focus:border-[#1BA8E6] rounded-xl text-xs font-bold text-zinc-900 bg-indigo-50/20 font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-emerald-600 mb-1">
                              Disc (%)
                            </label>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="any"
                              placeholder="e.g. 10"
                              value={item.discountPercent ?? ''}
                              onChange={(e) => {
                                const disc = e.target.value;
                                if (disc !== '' && Number(disc) < 0) return;
                                const prod = products.find(p => p.id === Number(item.productId));
                                const qty = Number(item.quantity) || 0;
                                const effectiveUnitPrice = item.unitPrice !== '' ? item.unitPrice : (prod ? prod.purchasePrice.toString() : '');
                                let amt = '';
                                if (qty > 0 && effectiveUnitPrice !== '') {
                                  const selGstRate = (purchaseDept === 'Expense' || prod?.productFrom === 'Expense') ? 0 : ((prod && prod.gstRate !== undefined) ? Number(prod.gstRate) : 18);
                                  const baseCost = qty * Number(effectiveUnitPrice);
                                  const discPercent = Number(disc) || 0;
                                  const discAmt = baseCost * (discPercent / 100);
                                  const netBase = Math.max(0, baseCost - discAmt);
                                  const gstCost = netBase * (selGstRate / 100);
                                  amt = (netBase + gstCost).toFixed(2);
                                }
                                updatePurchaseItem(item.id, {
                                  discountPercent: disc,
                                  unitPrice: effectiveUnitPrice,
                                  totalAmount: amt || item.totalAmount,
                                });
                              }}
                              className="w-full px-2.5 py-1.5 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-colors font-medium text-zinc-800 bg-white font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                              Subtotal Amount (₹)
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              placeholder="e.g. 2275"
                              value={item.totalAmount ?? ''}
                              onChange={(e) => {
                                const tot = e.target.value;
                                if (tot !== '' && Number(tot) < 0) return;
                                const prod = products.find(p => p.id === Number(item.productId));
                                const qty = Number(item.quantity) || 0;
                                const discPercent = Number(item.discountPercent) || 0;
                                const gstRate = (purchaseDept === 'Expense' || prod?.productFrom === 'Expense') ? 0 : ((prod && prod.gstRate !== undefined) ? Number(prod.gstRate) : 18);
                                let computedUnit = item.unitPrice;
                                if (qty > 0 && Number(tot) > 0) {
                                  const netBase = Number(tot) / (1 + gstRate / 100);
                                  const baseCost = netBase / (1 - discPercent / 100);
                                  computedUnit = (baseCost / qty).toFixed(2);
                                }
                                updatePurchaseItem(item.id, {
                                  totalAmount: tot,
                                  unitPrice: computedUnit,
                                });
                              }}
                              className="w-full px-2.5 py-1.5 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white font-mono"
                              required
                            />
                          </div>
                        </div>

                        {/* Live Item Calculation Summary */}
                        {(() => {
                          const qty = Number(item.quantity) || 0;
                          const totalPaidInput = Number(item.totalAmount) || 0;
                          const discPercent = Number(item.discountPercent) || 0;

                          if (totalPaidInput <= 0) return null;

                          const gstRate = (purchaseDept === 'Expense' || selProd?.productFrom === 'Expense') ? 0 : ((selProd && selProd.gstRate !== undefined) ? Number(selProd.gstRate) : 18);
                          const effectiveUnitNum = (item.unitPrice !== undefined && item.unitPrice !== null && item.unitPrice !== '' && !isNaN(Number(item.unitPrice)))
                            ? Number(item.unitPrice)
                            : (selProd ? selProd.purchasePrice : 0);
                          const rawBase = (qty > 0 && effectiveUnitNum > 0)
                            ? (qty * effectiveUnitNum)
                            : (totalPaidInput / (1 + (gstRate / 100)));
                          const discAmount = rawBase * (discPercent / 100);
                          const netBase = Math.max(0, rawBase - discAmount);
                          const productGstAmount = netBase * (gstRate / 100);

                          return (
                            <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl p-2.5 text-[11px] space-y-1 font-semibold text-zinc-800">
                              <div className="flex justify-between text-zinc-600">
                                <span>{purchaseDept === 'Expense' ? 'Item Base:' : 'Item Base (excl. GST):'}</span>
                                <span className="font-mono font-bold text-zinc-900">₹{rawBase.toFixed(2)}</span>
                              </div>
                              {discPercent > 0 && (
                                <div className="flex justify-between text-emerald-600 font-bold">
                                  <span>Discount ({discPercent}%):</span>
                                  <span className="font-mono">- ₹{discAmount.toFixed(2)}</span>
                                </div>
                              )}
                              {purchaseDept !== 'Expense' && (
                                <div className="flex justify-between text-emerald-700">
                                  <span>Item GST ({gstRate}%):</span>
                                  <span className="font-mono font-bold">+ ₹{productGstAmount.toFixed(2)}</span>
                                </div>
                              )}
                              <div className="flex justify-between text-indigo-950 font-bold pt-1 border-t border-indigo-200">
                                <span>Item Bill Subtotal:</span>
                                <span className="font-mono text-indigo-700">₹{totalPaidInput.toFixed(2)}</span>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}

                  {/* Add Product Button */}
                  <button
                    type="button"
                    onClick={addPurchaseItem}
                    className="w-full py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl border border-indigo-200/80 transition-colors flex items-center justify-center cursor-pointer shadow-sm"
                  >
                    <FiPlus className="mr-1.5 h-4 w-4 text-[#1BA8E6]" /> Add Another Product
                  </button>
                </div>

                {/* Bill-Level Shipping Charges (once per purchase bill, excluded from vendor Bill Amount) */}
                <div className="bg-amber-50/40 border border-amber-200/80 rounded-2xl p-3.5 space-y-2">
                  <div className={purchaseDept === 'Expense' ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-2 gap-2.5'}>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 mb-1">
                        Shipping Charges (₹) <span className="text-zinc-400 font-normal lowercase">(per bill)</span>
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="e.g. 200"
                        value={purchaseShippingCharges}
                        onChange={(e) => {
                          if (e.target.value !== '' && Number(e.target.value) < 0) return;
                          setPurchaseShippingCharges(e.target.value);
                        }}
                        className="w-full px-3 py-1.5 border border-amber-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500 transition-colors font-medium text-zinc-800 bg-white font-mono"
                      />
                    </div>
                    {purchaseDept !== 'Expense' && (
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 mb-1">
                          Shipping GST
                        </label>
                        <select
                          value={purchaseShippingGstRate}
                          onChange={(e) => setPurchaseShippingGstRate(Number(e.target.value))}
                          className="w-full px-3 py-1.5 border border-amber-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500 transition-colors font-bold text-zinc-800 bg-white cursor-pointer"
                        >
                          <option value={0}>0% GST</option>
                          <option value={5}>5% GST</option>
                          <option value={12}>12% GST</option>
                          <option value={18}>18% GST</option>
                        </select>
                      </div>
                    )}
                  </div>
                </div>

                {/* Grand Total Summary across all items */}
                {(() => {
                  const billAmount = purchaseItems.reduce((acc, item) => acc + (Number(item.totalAmount) || 0), 0);
                  const shippingBase = Number(purchaseShippingCharges) || 0;
                  const shippingGstRate = purchaseDept === 'Expense' ? 0 : (Number(purchaseShippingGstRate) || 0);
                  const totalShipping = shippingBase * (1 + shippingGstRate / 100);
                  const grandTotal = billAmount + totalShipping;

                  if (grandTotal <= 0) return null;

                  return (
                    <div className="bg-[#0B2747] text-white rounded-2xl p-4 shadow-sm space-y-1.5">
                      <div className="flex justify-between items-center text-xs font-medium text-zinc-400">
                        <span>Total Products Selected:</span>
                        <span className="font-bold text-white">{purchaseItems.length} Product{purchaseItems.length > 1 ? 's' : ''}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs font-medium text-zinc-300">
                        <span>Bill Amount (Vendor Payable):</span>
                        <span className="font-mono font-bold text-white">₹{billAmount.toFixed(2)}</span>
                      </div>
                      {totalShipping > 0 && (
                        <div className="flex justify-between items-center text-xs font-medium text-amber-300">
                          <span>Shipping Charges {purchaseDept !== 'Expense' && shippingGstRate > 0 ? `(inc. ${shippingGstRate}% GST)` : ''}:</span>
                          <span className="font-mono font-bold">+ ₹{totalShipping.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between items-center text-sm font-bold pt-1.5 border-t border-white/10">
                        <span className="uppercase tracking-wider text-xs text-zinc-300">Total Amount:</span>
                        <span className="font-mono text-lg text-emerald-400">₹{Math.round(grandTotal).toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })()}

                {/* Form Actions */}
                <div className="flex space-x-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPurchase(null);
                      setPurchaseCommonForm({
                        date: getTodayDateString(),
                        vendorId: '',
                      });
                      setPurchaseVendorSearch('');
                      setPurchaseItems([createEmptyPurchaseItem()]);
                      setPurchaseShippingCharges('');
                      setPurchaseShippingGstRate(18);
                      setPurchaseError('');
                    }}
                    className="flex-1 py-2.5 border border-zinc-200 hover:bg-zinc-100 text-zinc-500 text-xs font-bold rounded-xl transition-colors cursor-pointer text-center bg-white"
                  >
                    {editingPurchase ? 'Cancel Edit' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={createPurchaseMutation.isPending || updatePurchaseMutation.isPending}
                    className="flex-[2] flex items-center justify-center py-2.5 bg-[#0B2747] hover:bg-[#133863] disabled:bg-zinc-300 text-white text-xs font-bold rounded-xl shadow transition-colors cursor-pointer"
                  >
                    {createPurchaseMutation.isPending || updatePurchaseMutation.isPending ? (
                      <FiLoader className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <>{editingPurchase ? 'Update Purchase' : `Save Purchase (${purchaseItems.length})`}</>
                    )}
                  </button>
                </div>
              </form>
            </div>

            {/* Purchase History List */}
            <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden lg:col-span-2 flex flex-col max-h-[calc(100vh-140px)]">
              <div className="p-6 border-b border-zinc-100 bg-zinc-50/20 flex flex-wrap justify-between items-center gap-4 shrink-0">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Purchase History Logs</h3>
                  <p className="text-xs text-zinc-400 mt-1">Audit trail of stock purchases recorded in the system.</p>
                </div>
                
                <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                  {/* Purchase Search Input */}
                  <div className="relative flex-1 sm:flex-initial">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
                      <FiSearch className="h-4 w-4" />
                    </span>
                    <input
                      type="text"
                      placeholder="Search vendor, product, CN #, date..."
                      value={purchaseSearchQuery}
                      onChange={(e) => setPurchaseSearchQuery(e.target.value)}
                      className="pl-9 pr-4 py-1.5 border border-zinc-200 rounded-xl text-xs w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors text-zinc-800 bg-white placeholder-zinc-400 font-medium"
                    />
                  </div>

                  {/* Purchases vs Returns Filter */}
                  <div className="flex border border-zinc-200/80 rounded-xl p-0.5 bg-zinc-100 items-center">
                    <button
                      type="button"
                      onClick={() => setPurchaseTypeFilter('ALL')}
                      className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        purchaseTypeFilter === 'ALL' ? 'bg-[#0B2747] text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setPurchaseTypeFilter('PURCHASES')}
                      className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        purchaseTypeFilter === 'PURCHASES' ? 'bg-[#0B2747] text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      Purchases
                    </button>
                    <button
                      type="button"
                      onClick={() => setPurchaseTypeFilter('RETURNS')}
                      className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        purchaseTypeFilter === 'RETURNS' ? 'bg-amber-600 text-white shadow-xs' : 'text-zinc-600 hover:text-amber-800'
                      }`}
                    >
                      Returns (CN)
                    </button>
                  </div>

                  {/* Purchase Return (CN) Button */}
                  <button
                    type="button"
                    onClick={() => setIsPurchaseReturnModalOpen(true)}
                    className="flex items-center px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-xs cursor-pointer transition-all whitespace-nowrap"
                  >
                    <FiRotateCcw className="mr-1.5 h-3.5 w-3.5" /> Return / Credit Note
                  </button>
                </div>
              </div>

              {purchasesLoading || purchaseReturnsLoading ? (
                <div className="p-12 text-center text-zinc-400 flex-1 flex flex-col justify-center items-center">
                  <FiLoader className="animate-spin h-6 w-6 mb-2 text-indigo-500" />
                  <span className="text-xs font-semibold text-zinc-500">Loading purchase records...</span>
                </div>
              ) : (
                <div className="overflow-x-auto overflow-y-auto flex-1">
                  <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                    <thead className="bg-zinc-50 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100 sticky top-0 z-10 shadow-xs">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Product Specifications</th>
                        <th className="px-4 py-3">Vendor Supplier</th>
                        <th className="px-4 py-3 text-right">Quantity</th>
                        <th className="px-4 py-3 text-right">Bill Amount</th>
                        <th className="px-4 py-3 text-right">Shipping Charges</th>
                        <th className="px-4 py-3 text-right">Total Amount</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                      {filteredPurchasesTable.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-6 py-12 text-center text-zinc-500 font-semibold text-xs">
                            {purchaseSearchQuery ? `No purchase records found matching "${purchaseSearchQuery}"` : 'No purchases recorded yet.'}
                          </td>
                        </tr>
                      ) : (
                        filteredPurchasesTable.map((row) => {
                          if (row.type === 'RETURN') {
                            return (
                              <tr key={row.id} className="hover:bg-amber-50/30 bg-amber-50/10 transition-colors">
                                <td className="px-4 py-3 text-xs font-semibold text-zinc-500 align-top">
                                  {formatDateShort(row.date)}
                                </td>
                                <td className="px-4 py-3 align-top">
                                  <div className="space-y-1">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                                        CN: {row.creditNoteNumber}
                                      </span>
                                      {row.originalBillNumber && (
                                        <span className="text-[10px] font-mono text-zinc-500 bg-zinc-100 px-1.5 py-0.5 rounded">
                                          Ref: {row.originalBillNumber}
                                        </span>
                                      )}
                                    </div>
                                    <div className="space-y-0.5 pl-1 border-l-2 border-amber-300">
                                      {row.items?.map((item: any, iIdx: number) => (
                                        <div key={iIdx} className="text-xs">
                                          <span className="font-bold text-zinc-800">{item.product?.name || 'Product'}</span>
                                          <span className="text-[10px] font-mono font-semibold text-zinc-400 ml-1">#{item.product?.hsnCode}</span>
                                          <span className="text-[11px] font-semibold text-amber-700 ml-2">({item.quantity} {item.product?.unit || 'mtr'}s returned)</span>
                                        </div>
                                      ))}
                                    </div>
                                    {row.reason && (
                                      <p className="text-[11px] text-zinc-400 italic">"{row.reason}"</p>
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 py-3 align-top">
                                  <div className="font-bold text-zinc-900">{row.vendor?.name || 'N/A'}</div>
                                  <div className="text-[10px] font-semibold text-zinc-400 mt-0.5">{row.vendor?.mobileNumber}</div>
                                </td>
                                <td className="px-4 py-3 text-right font-mono font-bold text-amber-700 text-xs align-top">
                                  - {row.totalQuantity} items
                                </td>
                                <td className="px-4 py-3 text-right font-mono font-bold text-amber-700 text-xs align-top">
                                  <div>- ₹{Math.round(row.totalAmount).toFixed(2)}</div>
                                  <div className="text-[10px] text-amber-600 font-medium">(Credit Note)</div>
                                </td>
                                <td className="px-4 py-3 text-right font-mono text-zinc-400 text-xs align-top">
                                  -
                                </td>
                                <td className="px-4 py-3 text-right font-mono font-bold text-amber-700 text-xs align-top">
                                  - ₹{Math.round(row.totalAmount).toFixed(2)}
                                </td>
                                <td className="px-4 py-3 text-right align-top">
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePurchaseReturn(row.returnId, row.creditNoteNumber)}
                                    className="text-rose-600 hover:text-rose-800 p-1 border border-zinc-200 hover:border-rose-200 rounded-lg transition-colors cursor-pointer bg-white"
                                    title="Delete credit note & restore inventory"
                                  >
                                    <FiTrash2 className="h-3.5 w-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          }

                          const group = row.rawGroup || row;
                          return (
                            <tr key={group.items[0]?.id ? `purchase_group_${group.items[0].id}` : (group.purchaseGroup || 'purchase_group')} className="hover:bg-zinc-50/10 transition-colors">
                              <td className="px-4 py-3 text-xs font-semibold text-zinc-500 align-top">
                                {formatDateShort(group.date)}
                              </td>
                              <td className="px-4 py-3 align-top">
                                {group.items.length === 1 ? (
                                  <div>
                                    <div className="font-bold text-zinc-900">{group.items[0].product?.name || 'Unknown Product'}</div>
                                    <div className="text-[10px] font-mono font-bold text-zinc-400 mt-0.5">#{group.items[0].product?.hsnCode || 'N/A'}</div>
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center space-x-1.5">
                                      <span className="text-xs font-extrabold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                                        {group.items.length} Products
                                      </span>
                                    </div>
                                    <div className="space-y-1 pl-1 border-l-2 border-indigo-200">
                                      {group.items.map((item: any) => (
                                        <div key={item.id} className="text-xs">
                                          <span className="font-bold text-zinc-800">{item.product?.name || 'Product'}</span>
                                          <span className="text-[10px] font-mono font-semibold text-zinc-400 ml-1">#{item.product?.hsnCode}</span>
                                          <span className="text-[11px] font-semibold text-zinc-500 ml-2">({item.quantity} {item.product?.unit || 'mtr'}s)</span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 align-top">
                                <div className="font-bold text-zinc-900">{group.vendor?.name || 'N/A'}</div>
                                <div className="text-[10px] font-semibold text-zinc-400 mt-0.5">{group.vendor?.mobileNumber}</div>
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-bold text-zinc-900 text-xs align-top">
                                {group.items.length === 1 ? (
                                  `${group.items[0].quantity} ${group.items[0].product?.unit || 'mtr'}s`
                                ) : (
                                  <div>
                                    <div>{group.totalQuantity} total</div>
                                    <div className="text-[10px] font-normal text-zinc-400 font-sans">({group.items.length} items)</div>
                                  </div>
                                )}
                              </td>
                              {(() => {
                                const groupShipping = group.items.reduce((sum: number, i: any) => sum + (i.extraCharges || 0), 0);
                                const groupBillAmount = Math.max(0, group.totalAmount - groupShipping);
                                return (
                                  <>
                                    <td className="px-4 py-3 text-right font-mono font-bold text-zinc-900 text-xs align-top">
                                      <div>₹{Math.round(groupBillAmount).toFixed(2)}</div>
                                      {group.items.some((i: any) => Boolean(i.discountPercent && i.discountPercent > 0)) && (
                                        <div className="text-[10px] text-emerald-600 font-medium">(Discount applied)</div>
                                      )}
                                    </td>
                                    <td className="px-4 py-3 text-right font-mono font-bold text-amber-700 text-xs align-top">
                                      {groupShipping > 0 ? `₹${Math.round(groupShipping).toFixed(2)}` : <span className="text-zinc-400 font-normal">-</span>}
                                    </td>
                                    <td className="px-4 py-3 text-right font-mono font-bold text-zinc-900 text-xs align-top">
                                      ₹{Math.round(group.totalAmount).toFixed(2)}
                                    </td>
                                  </>
                                );
                              })()}
                              <td className="px-4 py-3 text-right align-top whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleEditPurchaseGroup(group)}
                                    className="text-[#1BA8E6] hover:text-indigo-800 p-1 border border-zinc-200 hover:border-indigo-200 rounded-lg transition-colors cursor-pointer bg-white"
                                    title="Edit purchase record"
                                  >
                                    <FiEdit className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePurchaseGroup(group)}
                                    className="text-rose-600 hover:text-rose-800 p-1 border border-zinc-200 hover:border-rose-200 rounded-lg transition-colors cursor-pointer bg-white"
                                    title="Delete purchase record"
                                  >
                                    <FiTrash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================
          TAB: VENDORS
          ==================================================== */}
      {/* ====================================================
          TAB: VENDORS (SUPPLIER DIRECTORY & DETAIL VIEW)
          ==================================================== */}
      {activeTab === 'vendors' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {selectedVendorForDetail ? (
            /* ================================================
               VENDOR DETAIL VIEW
               ================================================ */
            <div className="space-y-6">
              {/* Top Navigation & Controls */}
              <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-zinc-200/80 shadow-sm">
                <div className="flex items-center space-x-3">
                  <button
                    onClick={() => setSelectedVendorForDetail(null)}
                    className="flex items-center text-xs font-semibold text-zinc-600 hover:text-zinc-950 px-3 py-1.5 rounded-xl border border-zinc-200 hover:bg-zinc-50 transition-colors cursor-pointer"
                  >
                    <FiArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Vendor Directory
                  </button>
                  <span className="text-zinc-300">|</span>
                  <div className="flex items-center space-x-2">
                    <label className="text-xs font-semibold text-zinc-500">Switch Vendor:</label>
                    <select
                      value={selectedVendorForDetail.id}
                      onChange={(e) => {
                        const vId = Number(e.target.value);
                        const found = vendors.find((v) => v.id === vId);
                        if (found) setSelectedVendorForDetail(found);
                      }}
                      className="px-3 py-1.5 text-xs font-bold text-zinc-900 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10"
                    >
                      {vendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.mobileNumber})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => {
                      setIsPurchaseReturnModalOpen(true);
                    }}
                    className="flex items-center px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow transition-all cursor-pointer"
                  >
                    <FiRotateCcw className="mr-1.5 h-4 w-4" /> Record Credit Note (CN)
                  </button>
                  <button
                    onClick={() => {
                      setVendorPaymentForm({
                        vendorId: String(selectedVendorForDetail.id),
                        amount: '',
                        paymentType: 'Cash',
                        date: new Date().toISOString().split('T')[0],
                        summary: '',
                      });
                      setVendorPaymentError('');
                      setIsVendorPaymentModalOpen(true);
                    }}
                    className="flex items-center px-4 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl shadow transition-all cursor-pointer"
                  >
                    <FiDollarSign className="mr-1.5 h-4 w-4" /> Record Payment
                  </button>
                  <button
                    onClick={() => {
                      setEditingVendor(selectedVendorForDetail);
                      setVendorForm({
                        name: selectedVendorForDetail.name,
                        mobileNumber: selectedVendorForDetail.mobileNumber,
                        address: selectedVendorForDetail.address,
                        gstNumber: selectedVendorForDetail.gstNumber || '',
                      });
                      setVendorError('');
                      setIsVendorModalOpen(true);
                    }}
                    className="flex items-center px-3.5 py-2 text-xs font-semibold text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-xl transition-all cursor-pointer"
                  >
                    <FiEdit className="mr-1.5 h-3.5 w-3.5 text-zinc-500" /> Edit Profile
                  </button>
                </div>
              </div>

              {/* Vendor Profile Card */}
              <div className="bg-white rounded-2xl border border-zinc-200/80 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-start space-x-4">
                  <div className="p-3.5 bg-indigo-50 rounded-2xl border border-indigo-100 text-[#1BA8E6]">
                    <FiTruck className="h-7 w-7" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h2 className="text-xl font-bold text-zinc-900">{selectedVendorForDetail.name}</h2>
                      <span className="text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full bg-zinc-100 text-zinc-600 border border-zinc-200">
                        Vendor Profile
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-zinc-500 mt-1.5">
                      <span className="flex items-center text-zinc-600">
                        <FiPhone className="mr-1.5 h-3.5 w-3.5 text-indigo-500" /> {selectedVendorForDetail.mobileNumber}
                      </span>
                      <span className="flex items-center text-zinc-600">
                        <FiMapPin className="mr-1.5 h-3.5 w-3.5 text-indigo-500" /> {selectedVendorForDetail.address}
                      </span>
                      {selectedVendorForDetail.gstNumber && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 font-mono text-[11px] font-bold">
                          GSTIN: {selectedVendorForDetail.gstNumber}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Financial Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Total Purchases Card */}
                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm relative overflow-hidden">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Total Purchase Amount</span>
                    <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                      <FiBox className="h-5 w-5" />
                    </div>
                  </div>
                  <p className="text-2xl font-black text-zinc-900 mt-2 font-mono">
                    ₹ {vendorTotalPurchases.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-xs text-zinc-400 mt-1 font-medium">
                    {vendorGroupedPurchases.length} total purchase orders
                  </p>
                </div>

                {/* 2. Paid Amount Card */}
                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm relative overflow-hidden">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Total Paid Amount</span>
                    <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                      <FiCheckCircle className="h-5 w-5" />
                    </div>
                  </div>
                  <p className="text-2xl font-black text-emerald-600 mt-2 font-mono">
                    ₹ {vendorTotalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-xs text-zinc-400 mt-1 font-medium">
                    {vendorPayments.filter(vp => vp.vendorId === selectedVendorForDetail.id).length} payment records
                  </p>
                </div>

                {/* 3. Total Returns (CN) Card */}
                <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm relative overflow-hidden">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-600">Total Returns (CN)</span>
                    <div className="p-2 bg-amber-50 text-amber-600 rounded-xl">
                      <FiRotateCcw className="h-5 w-5" />
                    </div>
                  </div>
                  <p className="text-2xl font-black text-amber-600 mt-2 font-mono">
                    ₹ {vendorTotalReturns.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-xs text-zinc-400 mt-1 font-medium">
                    {(purchaseReturnsList || []).filter((pr: any) => pr.vendorId === selectedVendorForDetail.id).length} credit notes
                  </p>
                </div>

                {/* 4. Due Payment Card */}
                <div className={`p-5 rounded-2xl border shadow-sm relative overflow-hidden ${
                  vendorDueAmount > 0 
                    ? 'bg-rose-50/40 border-rose-200/80' 
                    : 'bg-emerald-50/30 border-emerald-200/80'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Outstanding Due Payment</span>
                    <div className={`p-2 rounded-xl ${
                      vendorDueAmount > 0 ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-600'
                    }`}>
                      <FiClock className="h-5 w-5" />
                    </div>
                  </div>
                  <p className={`text-2xl font-black mt-2 font-mono ${
                    vendorDueAmount > 0 ? 'text-rose-600' : 'text-emerald-700'
                  }`}>
                    ₹ {vendorDueAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </p>
                  <div className="mt-1 flex items-center">
                    {vendorDueAmount > 0 ? (
                      <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded-md bg-rose-100 text-rose-800 border border-rose-200">
                        Payment Pending
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200">
                        Fully Settled
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Section: Purchases History */}
              <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
                <div className="p-6 border-b border-zinc-100 flex flex-wrap justify-between items-center gap-4 bg-zinc-50/20">
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Purchases & Returns Bills History</h3>
                    <p className="text-xs text-zinc-400 mt-1">All purchase orders and credit notes recorded for {selectedVendorForDetail.name}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {/* Filter Type Toggle */}
                    <div className="flex border border-zinc-200/80 rounded-xl p-0.5 bg-zinc-100 items-center">
                      <button
                        type="button"
                        onClick={() => setVendorDetailTypeFilter('ALL')}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          vendorDetailTypeFilter === 'ALL' ? 'bg-[#0B2747] text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-950'
                        }`}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setVendorDetailTypeFilter('PURCHASES')}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          vendorDetailTypeFilter === 'PURCHASES' ? 'bg-[#0B2747] text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-950'
                        }`}
                      >
                        Purchases
                      </button>
                      <button
                        type="button"
                        onClick={() => setVendorDetailTypeFilter('RETURNS')}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          vendorDetailTypeFilter === 'RETURNS' ? 'bg-amber-600 text-white shadow-xs' : 'text-zinc-600 hover:text-amber-800'
                        }`}
                      >
                        Returns (CN)
                      </button>
                    </div>

                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
                        <FiSearch className="h-4 w-4" />
                      </span>
                      <input
                        type="text"
                        placeholder="Filter records..."
                        value={vendorDetailSearch}
                        onChange={(e) => setVendorDetailSearch(e.target.value)}
                        className="pl-9 pr-4 py-2 border border-zinc-200 rounded-xl text-xs w-52 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] text-zinc-800 bg-white font-medium"
                      />
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                    <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Products & Specifications</th>
                        <th className="px-4 py-3 text-right">Bill Amount</th>
                        <th className="px-4 py-3 text-right">Shipping Charges</th>
                        <th className="px-4 py-3 text-right">Total Amount</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                      {(() => {
                        const combinedList: any[] = [];

                        if (vendorDetailTypeFilter !== 'RETURNS') {
                          vendorGroupedPurchases.forEach(gp => {
                            combinedList.push({
                              type: 'PURCHASE',
                              id: gp.items[0]?.id ? `v_gp_${gp.items[0].id}` : (gp.purchaseGroup || 'v_gp'),
                              date: gp.date,
                              items: gp.items,
                              totalAmount: gp.totalAmount,
                              totalQuantity: gp.totalQuantity,
                              rawGroup: gp,
                            });
                          });
                        }

                        if (vendorDetailTypeFilter !== 'PURCHASES') {
                          const returns = (purchaseReturnsList || []).filter((pr: any) => pr.vendorId === selectedVendorForDetail.id);
                          returns.forEach((ret: any) => {
                            combinedList.push({
                              type: 'RETURN',
                              id: `v_ret_${ret.id}`,
                              returnId: ret.id,
                              date: ret.date,
                              creditNoteNumber: ret.creditNoteNumber,
                              originalBillNumber: ret.originalBillNumber,
                              reason: ret.reason,
                              items: ret.items,
                              totalAmount: ret.totalAmount,
                              totalQuantity: (ret.items || []).reduce((sum: number, it: any) => sum + (it.quantity || 0), 0),
                              rawReturn: ret,
                            });
                          });
                        }

                        combinedList.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

                        const filteredList = combinedList.filter(row => {
                          if (!vendorDetailSearch.trim()) return true;
                          const q = vendorDetailSearch.toLowerCase();
                          const matchDate = new Date(row.date).toLocaleDateString().toLowerCase().includes(q);
                          const matchItem = row.items?.some((i: any) => i.product?.name?.toLowerCase().includes(q) || i.product?.hsnCode?.toLowerCase().includes(q));
                          const matchCN = row.creditNoteNumber?.toLowerCase().includes(q);
                          return matchDate || matchItem || matchCN;
                        });

                        if (filteredList.length === 0) {
                          return (
                            <tr>
                              <td colSpan={7} className="px-6 py-12 text-center text-zinc-500 font-semibold">
                                No purchases or credit notes found for this vendor.
                              </td>
                            </tr>
                          );
                        }

                        return filteredList.map(row => {
                          if (row.type === 'RETURN') {
                            return (
                              <tr key={row.id} className="hover:bg-amber-50/20 bg-amber-50/5 transition-colors">
                                <td className="px-4 py-3 font-semibold text-zinc-800 text-xs whitespace-nowrap align-top">
                                  {new Date(row.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                                </td>
                                <td className="px-4 py-3 align-top">
                                  <span className="inline-flex items-center text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                                    Credit Note
                                  </span>
                                </td>
                                <td className="px-4 py-3 align-top">
                                  <div className="space-y-1">
                                    <div className="font-bold text-zinc-900 text-xs">
                                      CN #{row.creditNoteNumber}
                                      {row.originalBillNumber && (
                                        <span className="text-[10px] font-mono font-normal text-zinc-500 ml-2">
                                          (Ref: {row.originalBillNumber})
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 max-w-lg">
                                      {row.items?.map((item: any, idx: number) => (
                                        <span key={idx} className="inline-flex items-center text-[11px] font-semibold bg-amber-100/60 text-amber-900 border border-amber-200/80 px-2 py-0.5 rounded-lg">
                                          <span className="font-bold mr-1">{item.product?.name || `Prod #${item.productId}`}</span>
                                          <span>({item.quantity} {item.product?.unit || 'units'} returned)</span>
                                        </span>
                                      ))}
                                    </div>
                                    {row.reason && (
                                      <p className="text-[11px] text-zinc-400 italic">"{row.reason}"</p>
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-right font-black text-amber-700 font-mono text-xs align-top">
                                  <div>- ₹ {Math.round(row.totalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                                  <div className="text-[10px] text-amber-600 font-medium">(Credit Note)</div>
                                </td>
                                <td className="px-4 py-3 text-right font-mono text-zinc-400 text-xs align-top">
                                  -
                                </td>
                                <td className="px-4 py-3 text-right font-black text-amber-700 font-mono text-xs align-top">
                                  - ₹ {Math.round(row.totalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                                <td className="px-4 py-3 text-right align-top">
                                  <button
                                    onClick={() => handleDeletePurchaseReturn(row.returnId, row.creditNoteNumber)}
                                    className="text-rose-600 hover:text-rose-800 p-1 border border-zinc-200 rounded-lg hover:border-rose-200 transition-colors cursor-pointer bg-white"
                                    title="Delete credit note & restore inventory"
                                  >
                                    <FiTrash2 className="h-3.5 w-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          }

                          const gp = row.rawGroup || row;
                          return (
                            <tr key={row.id} className="hover:bg-zinc-50/30 transition-colors">
                              <td className="px-4 py-3 font-semibold text-zinc-800 text-xs whitespace-nowrap align-top">
                                {new Date(gp.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                              </td>
                              <td className="px-4 py-3 align-top">
                                <span className="inline-flex items-center text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                                  Purchase
                                </span>
                              </td>
                              <td className="px-4 py-3 align-top">
                                <div className="flex flex-wrap gap-1.5 max-w-lg">
                                  {gp.items?.map((item: any, idx: number) => (
                                    <span key={idx} className="inline-flex items-center text-[11px] font-semibold bg-zinc-100 text-zinc-800 border border-zinc-200 px-2 py-1 rounded-lg">
                                      <span className="font-bold text-indigo-700 mr-1">{item.product?.name || `Prod #${item.productId}`}</span>
                                      <span className="text-zinc-500">({item.quantity} {item.product?.unit || 'units'} @ ₹{item.product?.purchasePrice})</span>
                                    </span>
                                  ))}
                                </div>
                              </td>
                              {(() => {
                                const gpShipping = (gp.items || []).reduce((sum: number, i: any) => sum + (i.extraCharges || 0), 0);
                                const gpBillAmount = Math.max(0, gp.totalAmount - gpShipping);
                                return (
                                  <>
                                    <td className="px-4 py-3 text-right font-black text-zinc-900 font-mono text-xs align-top">
                                      ₹ {Math.round(gpBillAmount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </td>
                                    <td className="px-4 py-3 text-right font-bold text-amber-700 font-mono text-xs align-top">
                                      {gpShipping > 0 ? `₹ ${Math.round(gpShipping).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : <span className="text-zinc-400 font-normal">-</span>}
                                    </td>
                                    <td className="px-4 py-3 text-right font-black text-zinc-900 font-mono text-xs align-top">
                                      ₹ {Math.round(gp.totalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </td>
                                  </>
                                );
                              })()}
                              <td className="px-4 py-3 text-right align-top">
                                <div className="flex items-center justify-end space-x-2">
                                  <button
                                    onClick={() => handleEditPurchaseGroup(gp)}
                                    className="text-zinc-600 hover:text-[#1BA8E6] p-1 border border-zinc-200 rounded-lg hover:border-indigo-200 transition-colors cursor-pointer bg-white"
                                    title="Edit purchase"
                                  >
                                    <FiEdit className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDeletePurchaseGroup(gp)}
                                    className="text-rose-600 hover:text-rose-800 p-1 border border-zinc-200 rounded-lg hover:border-rose-200 transition-colors cursor-pointer bg-white"
                                    title="Delete purchase"
                                  >
                                    <FiTrash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Section: Payment History */}
              <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
                <div className="p-6 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/20">
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Payment History</h3>
                    <p className="text-xs text-zinc-400 mt-1">Audit trail of payments recorded to {selectedVendorForDetail.name}</p>
                  </div>
                  <button
                    onClick={() => {
                      setVendorPaymentForm({
                        vendorId: String(selectedVendorForDetail.id),
                        amount: '',
                        paymentType: 'Cash',
                        date: new Date().toISOString().split('T')[0],
                        summary: '',
                      });
                      setVendorPaymentError('');
                      setIsVendorPaymentModalOpen(true);
                    }}
                    className="flex items-center px-3.5 py-1.5 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl shadow transition-all cursor-pointer"
                  >
                    <FiPlus className="mr-1 h-3.5 w-3.5" /> Record Payment
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                    <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Payment Method</th>
                        <th className="px-4 py-3">Summary / Remarks</th>
                        <th className="px-4 py-3 text-right">Amount Paid</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                      {(() => {
                        const vendorPaymentsList = vendorPayments.filter(vp => vp.vendorId === selectedVendorForDetail.id);

                        if (vendorPaymentsList.length === 0) {
                          return (
                            <tr>
                              <td colSpan={5} className="px-6 py-12 text-center text-zinc-500 font-semibold">
                                No payments recorded yet for this vendor.
                              </td>
                            </tr>
                          );
                        }

                        return vendorPaymentsList.map(vp => (
                          <tr key={vp.id} className="hover:bg-zinc-50/30 transition-colors">
                            <td className="px-4 py-3 font-semibold text-zinc-800 text-xs whitespace-nowrap">
                              {new Date(vp.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </td>
                            <td className="px-4 py-3">
                              <span className="inline-flex items-center px-2.5 py-1 text-[11px] font-bold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                                {vp.paymentType}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-xs text-zinc-600 font-medium">
                              {vp.summary || <span className="text-zinc-400 italic font-normal">No summary provided</span>}
                            </td>
                            <td className="px-4 py-3 text-right font-black text-emerald-600 font-mono text-xs">
                              ₹ {vp.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                onClick={async () => {
                                  const confirmed = await showConfirm({
                                    title: 'Delete Payment Record',
                                    message: `Are you sure you want to delete this payment record of ₹${vp.amount}?`,
                                    confirmText: 'Delete',
                                    variant: 'danger',
                                  });
                                  if (confirmed) {
                                    deleteVendorPaymentMutation.mutate(vp.id);
                                  }
                                }}
                                className="text-rose-600 hover:text-rose-800 p-1 border border-zinc-200 rounded-lg hover:border-rose-200 transition-colors cursor-pointer bg-white"
                                title="Delete payment record"
                              >
                                <FiTrash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ));
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* ================================================
               VENDOR SUPPLIER DIRECTORY TABLE
               ================================================ */
            <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
              <div className="p-6 border-b border-zinc-100 flex flex-wrap justify-between items-center gap-4 bg-zinc-50/20">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Vendor Supplier Directory</h3>
                  <p className="text-xs text-zinc-400 mt-1">Manage vendor contacts, supplier profiles, yarn/fabrics sources, and purchase balances.</p>
                </div>
                <div className="flex items-center space-x-3 w-full sm:w-auto">
                  <div className="relative flex-1 sm:flex-initial">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
                      <FiSearch className="h-4 w-4" />
                    </span>
                    <input
                      type="text"
                      placeholder="Search vendors..."
                      value={vendorSearchQuery}
                      onChange={(e) => setVendorSearchQuery(e.target.value)}
                      className="pl-9 pr-4 py-2 border border-zinc-200 rounded-xl text-xs w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors text-zinc-800 bg-white placeholder-zinc-500 font-medium"
                    />
                  </div>
                  <button
                    onClick={() => {
                      setEditingVendor(null);
                      setVendorForm({ name: '', mobileNumber: '', address: '', gstNumber: '' });
                      setVendorError('');
                      setIsVendorModalOpen(true);
                    }}
                    className="flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#0B2747] hover:bg-[#133863] rounded-xl shadow transition-all cursor-pointer whitespace-nowrap"
                  >
                    <FiPlus className="mr-1.5 h-4 w-4" /> Add Vendor
                  </button>
                </div>
              </div>

              {vendorsLoading ? (
                <div className="p-12 text-center text-zinc-400">
                  <FiLoader className="animate-spin h-6 w-6 mx-auto mb-2 text-indigo-500" />
                  <span className="text-xs font-semibold text-zinc-500">Loading vendor directory...</span>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                    <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                      <tr>
                        <th className="px-4 py-3">Vendor Name</th>
                        <th className="px-4 py-3">Mobile Contact</th>
                        <th className="px-4 py-3 text-right">Total Purchased</th>
                        <th className="px-4 py-3 text-right">Total Paid</th>
                        <th className="px-4 py-3 text-right">Due Balance</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                      {(() => {
                        const filtered = vendors.filter((v) =>
                          v.name.toLowerCase().includes(vendorSearchQuery.toLowerCase()) ||
                          v.mobileNumber.toLowerCase().includes(vendorSearchQuery.toLowerCase()) ||
                          v.address.toLowerCase().includes(vendorSearchQuery.toLowerCase())
                        );

                        if (filtered.length === 0) {
                          return (
                            <tr>
                              <td colSpan={6} className="px-6 py-12 text-center text-zinc-500 font-semibold">
                                No vendors matching search directory.
                              </td>
                            </tr>
                          );
                        }

                        return filtered.map((vendor) => {
                          const summary = vendorFinancialSummaries[vendor.id] || { totalPurchased: 0, totalPaid: 0, due: 0, purchaseCount: 0 };
                          return (
                            <tr key={vendor.id} className="hover:bg-zinc-50/20 transition-colors">
                              <td className="px-4 py-3">
                                <button
                                  onClick={() => setSelectedVendorForDetail(vendor)}
                                  className="text-left group cursor-pointer focus:outline-none"
                                >
                                  <div className="font-bold text-zinc-900 group-hover:text-[#1BA8E6] transition-colors flex items-center">
                                    {vendor.name}
                                    <FiEye className="ml-1.5 h-3.5 w-3.5 opacity-0 group-hover:opacity-100 text-indigo-500 transition-opacity" />
                                  </div>
                                  <div className="text-[11px] font-medium text-zinc-400 truncate max-w-xs">{vendor.address}</div>
                                  {vendor.gstNumber && (
                                    <div className="text-[10px] font-mono font-semibold text-indigo-700 mt-0.5">
                                      GSTIN: {vendor.gstNumber}
                                    </div>
                                  )}
                                </button>
                              </td>
                              <td className="px-4 py-3 text-zinc-600 font-medium text-xs font-mono">{vendor.mobileNumber}</td>
                              <td className="px-4 py-3 text-right font-bold text-zinc-900 font-mono text-xs">
                                ₹ {summary.totalPurchased.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="px-4 py-3 text-right font-bold text-emerald-600 font-mono text-xs">
                                ₹ {summary.totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-xs">
                                {summary.due > 0 ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                    ₹ {summary.due.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    Settled
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="flex items-center justify-end space-x-2">
                                  <button
                                    onClick={() => setSelectedVendorForDetail(vendor)}
                                    className="px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors cursor-pointer flex items-center"
                                    title="View Vendor Detail & Purchases"
                                  >
                                    <FiEye className="mr-1 h-3.5 w-3.5" /> Details
                                  </button>
                                  <button
                                    onClick={() => {
                                      setVendorPaymentForm({
                                        vendorId: String(vendor.id),
                                        amount: '',
                                        paymentType: 'Cash',
                                        date: new Date().toISOString().split('T')[0],
                                        summary: '',
                                      });
                                      setVendorPaymentError('');
                                      setIsVendorPaymentModalOpen(true);
                                    }}
                                    className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer flex items-center"
                                    title="Record payment to vendor"
                                  >
                                    <FiDollarSign className="mr-1 h-3.5 w-3.5" /> Pay
                                  </button>
                                  <button
                                    onClick={() => {
                                      setEditingVendor(vendor);
                                      setVendorForm({
                                        name: vendor.name,
                                        mobileNumber: vendor.mobileNumber,
                                        address: vendor.address,
                                        gstNumber: vendor.gstNumber || '',
                                      });
                                      setVendorError('');
                                      setIsVendorModalOpen(true);
                                    }}
                                    className="text-zinc-600 hover:text-indigo-650 p-1 border border-zinc-200 hover:border-indigo-200 rounded-lg transition-colors cursor-pointer bg-white"
                                    title="Edit vendor profile"
                                  >
                                    <FiEdit className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={async () => {
                                      const confirmed = await showConfirm({
                                        title: 'Delete Vendor',
                                        message: `Are you sure you want to delete vendor '${vendor.name}'? This will delete all their purchase records permanently.`,
                                        confirmText: 'Delete',
                                        variant: 'danger',
                                      });
                                      if (confirmed) {
                                        deleteVendorMutation.mutate(vendor.id);
                                      }
                                    }}
                                    className="text-rose-600 hover:text-rose-800 p-1 border border-zinc-200 hover:border-rose-200 rounded-lg transition-colors cursor-pointer bg-white"
                                    title="Delete vendor"
                                  >
                                    <FiTrash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'quotation' && (
        <QuotationTab products={products || []} />
      )}

      {/* ====================================================
          MODALS IMPLEMENTATION
          ==================================================== */}

      {/* 1. Add / Edit Client Modal */}
      {isClientModalOpen && (
        <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-[70] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-zinc-100 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/50">
              <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">
                {editingClient ? 'Edit Customer profile' : 'Add Customer profile'}
              </h4>
              <button
                onClick={() => setIsClientModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-600 text-xl font-bold transition-colors cursor-pointer focus:outline-none"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleClientSubmit} className="p-6 space-y-4">
              {clientError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {clientError}
                </div>
              )}

              {clientSuccess && (
                <div className="bg-emerald-50 text-emerald-800 p-3 rounded-xl text-xs font-semibold border border-emerald-100">
                  {clientSuccess}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Customer Name
                </label>
                <input
                  type="text"
                  value={clientForm.name}
                  onChange={(e) => setClientForm({ ...clientForm, name: toTitleCase(e.target.value) })}
                  placeholder="e.g. Ramesh Patel"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    pattern="[6-9][0-9]{9}"
                    value={clientForm.mobileNumber}
                    onChange={(e) => setClientForm({ ...clientForm, mobileNumber: sanitizeIndianPhone(e.target.value) })}
                    placeholder="e.g. 9876543210"
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono bg-white"
                    required
                  />
                  {clientForm.mobileNumber && !isValidIndianPhone(clientForm.mobileNumber) && (
                    <p className="mt-1 text-[10px] font-semibold text-rose-600">
                      Enter a valid 10-digit Indian mobile number (starting with 6-9)
                    </p>
                  )}
                </div>
                {/* Credit term limit commented out */}
                {/* <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Credit Limit (Days)
                  </label>
                  <input
                    type="number"
                    value={clientForm.maxDueDays}
                    onChange={(e) => setClientForm({ ...clientForm, maxDueDays: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono bg-white"
                    required
                  />
                </div> */}
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Billing Address
                </label>
                <input
                  type="text"
                  value={clientForm.address}
                  onChange={(e) => setClientForm({ ...clientForm, address: toTitleCase(e.target.value) })}
                  placeholder="e.g. 100 Main St"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    State
                  </label>
                  <select
                    value={clientForm.state}
                    onChange={(e) => setClientForm({ ...clientForm, state: e.target.value })}
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                    required
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Pincode
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    pattern="[1-9][0-9]{5}"
                    value={clientForm.pincode}
                    onChange={(e) => setClientForm({ ...clientForm, pincode: sanitizeIndianPincode(e.target.value) })}
                    placeholder="e.g. 380009"
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono bg-white"
                    required
                  />
                  {clientForm.pincode && !isValidIndianPincode(clientForm.pincode) && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1">
                      Enter a valid 6-digit Indian pincode (e.g. 380009)
                    </p>
                  )}
                  {clientForm.pincode && isValidIndianPincode(clientForm.pincode) && !isValidPincodeForState(clientForm.pincode, clientForm.state) && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1">
                      This pincode does not belong to {clientForm.state}.
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  GST Number <span className="text-zinc-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={clientForm.gstNumber}
                  onChange={(e) => setClientForm({ ...clientForm, gstNumber: sanitizeGstNumber(e.target.value) })}
                  placeholder="e.g. 24AGWPD0844K1Z7"
                  maxLength={15}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono uppercase bg-white"
                />
                {clientForm.gstNumber.trim() && !isValidGstNumber(clientForm.gstNumber) && (
                  <p className="mt-1 text-[10px] font-semibold text-rose-600">
                    Enter a valid 15-character Indian GSTIN (e.g. 24AGWPD0844K1Z7)
                  </p>
                )}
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
                  disabled={createClientMutation.isPending || updateClientMutation.isPending}
                  className="flex items-center px-4 py-2 bg-[#0B2747] hover:bg-[#133863] disabled:bg-zinc-300 text-white text-xs font-bold rounded-xl shadow transition-colors cursor-pointer"
                >
                  {createClientMutation.isPending || updateClientMutation.isPending ? (
                    <FiLoader className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <FiSend className="mr-2 h-4 w-4" />
                  )}
                  Save client
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Add / Edit Product Modal */}
      {isProductModalOpen && (
        <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-[70] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-zinc-100 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/50">
              <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">
                {editingProduct ? 'Edit product specifications' : 'Add Product catalog'}
              </h4>
              <button
                onClick={() => setIsProductModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-600 text-xl font-bold transition-colors cursor-pointer focus:outline-none"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleProductSubmit} className="p-6 space-y-4">
              {productError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {productError}
                </div>
              )}

<div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    HSN Code
                  </label>
                  <input
                    type="text"
                    value={productForm.hsnCode}
                    onChange={(e) => setProductForm({ ...productForm, hsnCode: e.target.value })}
                    placeholder="e.g. 3209"
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono bg-white"
                    required
                    disabled={!!editingProduct}
                  />
                </div>

                
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Product Name
                </label>
                <input
                  type="text"
                  value={productForm.name}
                  onChange={(e) => setProductForm({ ...productForm, name: toTitleCase(e.target.value) })}
                  placeholder="e.g. Copper Wire GST-80"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-4">
                
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Price Per Unit (₹)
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
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Measuring Unit
                  </label>
                  <UnitSelectDropdown
                    value={productForm.unit}
                    onChange={(val) => setProductForm({ ...productForm, unit: val })}
                    required
                  />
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
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono bg-white"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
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
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono bg-white"
                    required
                  />
                </div>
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
                    <option value={0}>0%</option>
                    <option value={5}>5%</option>
                    <option value={12}>12%</option>
                    <option value={18}>18%</option>
                  </select>
                </div>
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
                  {createProductMutation.isPending || updateProductMutation.isPending ? (
                    <FiLoader className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <FiSend className="mr-2 h-4 w-4" />
                  )}
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Create User Operator Modal */}
      {isUserModalOpen && (
        <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-zinc-100 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/50">
              <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Add System Operator</h4>
              <button
                onClick={() => setIsUserModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-600 text-xl font-bold transition-colors cursor-pointer focus:outline-none"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleUserSubmit} className="p-6 space-y-4">
              {userError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {userError}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  name="name"
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: toTitleCase(e.target.value) })}
                  placeholder="e.g. Rajesh Patel"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  name="email"
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  placeholder="e.g. rajesh@phdcurtains.com"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Initial Password
                </label>
                <input
                  type="password"
                  name="password"
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  System Role
                </label>
                <select
                  name="role"
                  value={userForm.role}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-semibold text-zinc-700 bg-white"
                  required
                >
                  <option value="ADMIN">ADMIN (System Administrator)</option>
                  <option value="ACCOUNTANT">ACCOUNTANT (Sales & Revenue)</option>
                </select>
              </div>

              <div className="pt-4 flex space-x-3 justify-end">
                <button
                  type="button"
                  onClick={() => setIsUserModalOpen(false)}
                  className="px-4 py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-500 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createUserMutation.isPending}
                  className="flex items-center px-4 py-2 bg-[#0B2747] hover:bg-[#133863] disabled:bg-zinc-300 text-white text-xs font-bold rounded-xl shadow transition-colors cursor-pointer"
                >
                  {createUserMutation.isPending && (
                    <FiLoader className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Create Operator
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Record Payment Received Modal */}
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
                  className="flex items-center px-4 py-2 bg-[#0B2747] hover:bg-[#1BA8E6] disabled:bg-indigo-300 text-white text-xs font-bold rounded-xl shadow transition-colors cursor-pointer"
                >
                  {recordPaymentMutation.isPending ? (
                    <FiLoader className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <FiCheckCircle className="mr-2 h-4 w-4" />
                  )}
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

         {/* 5. Add Daily Entry Sells Modal */}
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
                className="text-zinc-400 hover:text-zinc-800 text-xl font-bold transition-colors cursor-pointer focus:outline-none"
              >
                &times;
              </button>
            </div>

            {/* Modal Form Scroll Area */}
            <form onSubmit={handleDailyEntrySubmit} className="flex-1 flex flex-col overflow-hidden">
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

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">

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

                    {/* Client - Searchable Dropdown */}
                    <div className="relative">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                        Select Customer
                      </label>
                      <input
                        type="text"
                        placeholder="Search customer by name..."
                        value={
                          isClientDropdownOpen
                            ? clientSearchTerm
                            : (clients?.find((c) => c.id === Number(billingClientId))?.name || '')
                        }
                        onFocus={() => {
                          setIsClientDropdownOpen(true);
                          setClientSearchTerm('');
                        }}
                        onChange={(e) => setClientSearchTerm(e.target.value)}
                        onBlur={() => setTimeout(() => setIsClientDropdownOpen(false), 200)}
                        className="w-full h-10 px-3 py-2 border border-zinc-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 placeholder-zinc-400"
                        required
                        readOnly={!isClientDropdownOpen && !!billingClientId}
                      />
                      {isClientDropdownOpen && (
                        <div className="absolute left-0 mt-1.5 w-full bg-white border border-zinc-200 rounded-xl shadow-2xl z-[200] max-h-52 overflow-y-auto divide-y divide-zinc-100 py-1 animate-in fade-in slide-in-from-top-1 duration-150">
                          {(clients || [])
                            .filter((c) => c.name.toLowerCase().includes(clientSearchTerm.toLowerCase()) || c.mobileNumber.includes(clientSearchTerm))
                            .map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onMouseDown={() => {
                                  setBillingClientId(c.id.toString());
                                  setClientSearchTerm('');
                                  setIsClientDropdownOpen(false);
                                }}
                                className="w-full px-4 py-2.5 text-left text-xs font-semibold hover:bg-indigo-50/70 text-zinc-800 hover:text-indigo-900 transition-colors flex flex-col cursor-pointer"
                              >
                                <span className="font-bold text-zinc-900">{c.name}</span>
                                <span className="text-[10px] text-zinc-400 font-mono">{c.mobileNumber}</span>
                              </button>
                            ))}
                          {(clients || []).filter((c) => c.name.toLowerCase().includes(clientSearchTerm.toLowerCase()) || c.mobileNumber.includes(clientSearchTerm)).length === 0 && (
                            <div className="p-3 text-center space-y-2">
                              <div className="text-xs text-zinc-400 italic">No matching clients</div>
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setEditingClient(null);
                                  setClientForm({
                                    name: toTitleCase(clientSearchTerm.trim()),
                                    mobileNumber: '',
                                    address: '',
                                    state: 'Gujarat',
                                    pincode: '',
                                    gstNumber: '',
                                    maxDueDays: 30,
                                  });
                                  setClientError('');
                                  setClientSuccess('');
                                  setQuickAddClientFromSales(true);
                                  setIsClientDropdownOpen(false);
                                  setIsClientModalOpen(true);
                                }}
                                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl transition-colors cursor-pointer"
                              >
                                <FiPlus className="h-3.5 w-3.5" />
                                Add Customer{clientSearchTerm.trim() ? ` "${toTitleCase(clientSearchTerm.trim())}"` : ''}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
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
                      onClick={addRow}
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
                            <tr key={item.id} className="hover:bg-zinc-50/10 transition-all duration-150" style={{ position: 'relative', zIndex: activeProductDropdownRowId === item.id ? 50 : 1 }}>
                              <td className="px-4 py-3 relative overflow-visible">
                                <div className="relative">
                                  <input
                                    type="text"
                                    placeholder="Search & choose product..."
                                        value={
                                          activeProductDropdownRowId === item.id
                                            ? (productSearchTerms[item.id] ?? '')
                                            : (selectedProduct ? selectedProduct.name : '')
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
                                            className="w-full px-4 py-2.5 text-left text-xs font-semibold hover:bg-indigo-50/70 text-zinc-800 hover:text-indigo-900 transition-colors flex flex-col space-y-0.5 cursor-pointer"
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
                                        <div className="p-3 text-center space-y-2">
                                          <div className="text-xs text-zinc-400 italic font-medium">No matching products</div>
                                          <button
                                            type="button"
                                            onMouseDown={(e) => {
                                              e.preventDefault();
                                              const typedName = toTitleCase((productSearchTerms[item.id] || '').trim());
                                              setEditingProduct(null);
                                              setProductForm({
                                                name: typedName,
                                                hsnCode: '',
                                                purchasePrice: '',
                                                sellingPrice: '',
                                                gstRate: 18,
                                                unit: '',
                                                productFrom: 'GST',
                                                inventory: '',
                                              });
                                              setProductError('');
                                              setQuickAddProductRowId(item.id);
                                              setActiveProductDropdownRowId(null);
                                              setIsProductModalOpen(true);
                                            }}
                                            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl transition-colors cursor-pointer"
                                          >
                                            <FiPlus className="h-3.5 w-3.5" />
                                            Add Product{(productSearchTerms[item.id] || '').trim() ? ` "${toTitleCase((productSearchTerms[item.id] || '').trim())}"` : ''}
                                          </button>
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
                                  onClick={() => deleteRow(item.id)}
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
                                onClick={addRow}
                                className="flex items-center px-3 py-1.5 text-2xs font-bold text-[#1BA8E6] border border-indigo-100 hover:bg-indigo-50/50 rounded-lg transition-all bg-white shadow-2xs cursor-pointer"
                              >
                                <FiPlus className="mr-1 h-3 w-3" /> Add Product
                              </button>
                              
                              <div className="flex flex-wrap items-center gap-4">
                                <div className="flex items-center space-x-2">
                                  <span className="text-zinc-500 font-bold uppercase tracking-wider text-[10px]">Shipping Charges (₹):</span>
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
                                    <span className="text-zinc-500 font-bold uppercase tracking-wider text-[10px]">Shipping GST:</span>
                                    <select
                                      value={billExtraGstRate}
                                      onChange={(e) => setBillExtraGstRate(Number(e.target.value))}
                                      className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-extrabold text-zinc-950 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/15 focus:border-[#1BA8E6] transition-colors shadow-2xs cursor-pointer font-mono"
                                    >
                                      <option value={18}>18% GST</option>
                                      <option value={12}>12% GST</option>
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
                    <span>Shipping Charges: </span>
                    <span className="font-bold text-zinc-800 font-mono">₹{totals.extraBase.toFixed(2)}</span>
                  </div>
                  {totals.extraGstAmount > 0 && (
                    <div>
                      <span>Shipping GST ({totals.extraGstRate}%): </span>
                      <span className="font-bold text-amber-600 font-mono">+₹{totals.extraGstAmount.toFixed(2)}</span>
                    </div>
                  )}
                  <div>
                    <span>Total Shipping: </span>
                    <span className="font-bold text-indigo-700 font-mono">₹{totals.extra.toFixed(2)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  {!editingBillNumber && (
                    <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isPaidOnSave}
                        onChange={(e) => setIsPaidOnSave(e.target.checked)}
                        className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span className="text-xs font-bold text-emerald-800">Mark as Paid</span>
                    </label>
                  )}
                  <div className="text-right">
                    <span className="text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">Grand Total</span>
                    <span className="text-xl font-black text-emerald-600 font-mono">₹{totals.grand.toFixed(2)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsDailyEntryModalOpen(false);
                      setEditingBillNumber(null);
                      setIsPaidOnSave(false);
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

      {/* 6. Edit Sale Modal */}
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
                      : (clients.find((c) => c.id === Number(editSaleForm.clientId))?.name || '')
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
                    {clients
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
                    {clients.filter((c) => c.name.toLowerCase().includes(editSaleClientSearch.toLowerCase()) || c.mobileNumber.includes(editSaleClientSearch)).length === 0 && (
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
                      : (products.find((p) => p.id === Number(editSaleForm.productId))?.name || '')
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
                    {products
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
                          className="w-full px-4 py-2.5 text-left text-xs font-semibold hover:bg-indigo-50/70 text-zinc-855 hover:text-indigo-900 flex flex-col cursor-pointer"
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
                    {products.filter((p) => p.name.toLowerCase().includes(editSaleProductSearch.toLowerCase()) || p.hsnCode.toLowerCase().includes(editSaleProductSearch.toLowerCase())).length === 0 && (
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
                      const p = products.find((prod) => prod.id === Number(editSaleForm.productId));
                      const rate = p ? p.purchasePrice : 0;
                      setEditSaleForm({ 
                        ...editSaleForm, 
                        quantity: qty,
                        amount: qty * rate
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
                    onChange={(e) => setEditSaleForm({ ...editSaleForm, amount: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-extrabold text-zinc-855 bg-white text-right"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Shipping Charges (₹)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={editSaleForm.extraCharges}
                    onChange={(e) => setEditSaleForm({ ...editSaleForm, extraCharges: Number(e.target.value) })}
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

      {/* Invoice modal printable overlay */}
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
          totalDuePayment={totalDuePayment}
          department={ledgerDeptTab !== 'ALL' ? ledgerDeptTab : undefined}
          onClose={() => setIsLedgerReportModalOpen(false)}
        />
      )}

      {/* 6. Add / Edit Vendor Modal */}
      {isVendorModalOpen && (
        <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-zinc-100 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/50">
              <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">
                {editingVendor ? 'Edit Vendor profile' : 'Add Vendor profile'}
              </h4>
              <button
                onClick={() => setIsVendorModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-600 text-xl font-bold transition-colors cursor-pointer focus:outline-none"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleVendorSubmit} className="p-6 space-y-4">
              {vendorError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {vendorError}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Vendor / Supplier Name
                </label>
                <input
                  type="text"
                  value={vendorForm.name}
                  onChange={(e) => setVendorForm({ ...vendorForm, name: toTitleCase(e.target.value) })}
                  placeholder="e.g. Surat Textiles Ltd"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  pattern="[6-9][0-9]{9}"
                  value={vendorForm.mobileNumber}
                  onChange={(e) => setVendorForm({ ...vendorForm, mobileNumber: sanitizeIndianPhone(e.target.value) })}
                  placeholder="e.g. 9876543210"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono bg-white"
                  required
                />
                {vendorForm.mobileNumber && !isValidIndianPhone(vendorForm.mobileNumber) && (
                  <p className="mt-1 text-[10px] font-semibold text-rose-600">
                    Enter a valid 10-digit Indian mobile number (starting with 6-9)
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Street Address
                </label>
                <textarea
                  value={vendorForm.address}
                  onChange={(e) => setVendorForm({ ...vendorForm, address: toTitleCase(e.target.value) })}
                  placeholder="e.g. Shop 102, Ring Road Textile Market"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white h-20 resize-none"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  GST Number <span className="text-zinc-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={vendorForm.gstNumber}
                  onChange={(e) => setVendorForm({ ...vendorForm, gstNumber: sanitizeGstNumber(e.target.value) })}
                  placeholder="e.g. 24AGWPD0844K1Z7"
                  maxLength={15}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono uppercase bg-white"
                />
                {vendorForm.gstNumber.trim() && !isValidGstNumber(vendorForm.gstNumber) && (
                  <p className="mt-1 text-[10px] font-semibold text-rose-600">
                    Enter a valid 15-character Indian GSTIN (e.g. 24AGWPD0844K1Z7)
                  </p>
                )}
              </div>

              <div className="pt-4 flex space-x-3 justify-end">
                <button
                  type="button"
                  onClick={() => setIsVendorModalOpen(false)}
                  className="px-4 py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-500 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createVendorMutation.isPending || updateVendorMutation.isPending}
                  className="flex items-center px-4 py-2 bg-[#0B2747] hover:bg-[#133863] disabled:bg-zinc-300 text-white text-xs font-bold rounded-xl shadow transition-colors cursor-pointer"
                >
                  {createVendorMutation.isPending || updateVendorMutation.isPending ? (
                    <FiLoader className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <>Save Vendor</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. Record Vendor Payment Modal */}
      {isVendorPaymentModalOpen && (
        <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-zinc-100 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/50">
              <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">
                Record Vendor Payment
              </h4>
              <button
                onClick={() => setIsVendorPaymentModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-600 text-xl font-bold transition-colors cursor-pointer focus:outline-none"
              >
                &times;
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!vendorPaymentForm.vendorId) {
                  setVendorPaymentError('Please select a vendor.');
                  return;
                }
                const amt = parseFloat(vendorPaymentForm.amount);
                if (isNaN(amt) || amt <= 0) {
                  setVendorPaymentError('Please enter a valid positive payment amount.');
                  return;
                }
                recordVendorPaymentMutation.mutate({
                  vendorId: Number(vendorPaymentForm.vendorId),
                  amount: amt,
                  paymentType: vendorPaymentForm.paymentType,
                  date: vendorPaymentForm.date,
                  summary: vendorPaymentForm.summary,
                });
              }}
              className="p-6 space-y-4"
            >
              {vendorPaymentError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {vendorPaymentError}
                </div>
              )}

              {/* Select Vendor */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                  Vendor Supplier <span className="text-rose-500">*</span>
                </label>
                <select
                  value={vendorPaymentForm.vendorId}
                  onChange={(e) => setVendorPaymentForm(prev => ({ ...prev, vendorId: e.target.value }))}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] text-zinc-900 bg-white font-semibold"
                  required
                >
                  <option value="">Select Vendor...</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.mobileNumber})
                    </option>
                  ))}
                </select>
              </div>

              {/* Amount */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                  Payment Amount (₹) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-400 font-bold text-xs">
                    ₹
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={vendorPaymentForm.amount}
                    onChange={(e) => setVendorPaymentForm(prev => ({ ...prev, amount: e.target.value }))}
                    className="pl-8 pr-4 py-2 border border-zinc-200 rounded-xl text-xs w-full focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] text-zinc-900 bg-white font-bold"
                    required
                  />
                </div>
              </div>

              {/* Payment Type & Date */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={vendorPaymentForm.paymentType}
                    onChange={(e) => setVendorPaymentForm(prev => ({ ...prev, paymentType: e.target.value as any }))}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] text-zinc-900 bg-white font-medium"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="UPI">UPI</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    value={vendorPaymentForm.date}
                    onChange={(e) => setVendorPaymentForm(prev => ({ ...prev, date: e.target.value }))}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] text-zinc-900 bg-white font-medium"
                    required
                  />
                </div>
              </div>

              {/* Summary / Remarks */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                  Summary / Note (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Paid via UPI ref #12345 or Cash advance"
                  value={vendorPaymentForm.summary}
                  onChange={(e) => setVendorPaymentForm(prev => ({ ...prev, summary: e.target.value }))}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] text-zinc-900 bg-white font-medium resize-none"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setIsVendorPaymentModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recordVendorPaymentMutation.isPending}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl shadow transition-all cursor-pointer flex items-center"
                >
                  {recordVendorPaymentMutation.isPending && (
                    <FiLoader className="animate-spin mr-1.5 h-3.5 w-3.5" />
                  )}
                  Save Payment Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* 8. Edit Purchase Order Modal */}
      {isEditPurchaseModalOpen && editingPurchase && (
        <div className="fixed inset-0 bg-zinc-950/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-zinc-100 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-zinc-50/50">
              <div>
                <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">
                  Edit Purchase Order
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5 font-medium">
                  Supplier: <span className="font-bold text-zinc-700">{editingPurchase.vendor?.name}</span> &bull; Recorded Date: {formatDate(editingPurchase.date)}
                </p>
              </div>
              <button
                onClick={() => {
                  setIsEditPurchaseModalOpen(false);
                  setEditingPurchase(null);
                }}
                className="text-zinc-400 hover:text-zinc-600 text-xl font-bold transition-colors cursor-pointer focus:outline-none"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handlePurchaseSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
              {purchaseError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {purchaseError}
                </div>
              )}

              {/* Date & Vendor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    Purchase Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={purchaseCommonForm.date}
                    onChange={(e) => setPurchaseCommonForm(prev => ({ ...prev, date: e.target.value }))}
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-800 bg-white"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    Vendor Supplier <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={purchaseCommonForm.vendorId}
                    onChange={(e) => {
                      setPurchaseCommonForm(prev => ({ ...prev, vendorId: e.target.value }));
                      const found = vendors.find(v => v.id === Number(e.target.value));
                      if (found) setPurchaseVendorSearch(found.name);
                    }}
                    className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-xs font-bold text-zinc-900 bg-white"
                    required
                  >
                    <option value="">Select Vendor...</option>
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.mobileNumber})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Products List Header */}
              <div className="flex items-center justify-between pt-2 border-t border-zinc-100">
                <span className="text-xs font-bold text-zinc-900 uppercase tracking-wider">
                  Purchased Items ({purchaseItems.length})
                </span>
                <button
                  type="button"
                  onClick={addPurchaseItem}
                  className="flex items-center text-xs font-bold text-[#1BA8E6] hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-3 py-1 rounded-xl transition-colors cursor-pointer"
                >
                  <FiPlus className="mr-1 h-3.5 w-3.5" /> Add Product Item
                </button>
              </div>

              {/* Items List */}
              <div className="space-y-3">
                {purchaseItems.map((item, index) => {
                  const filteredProds = products.filter(
                    (p) =>
                      p.productFrom === purchaseDept &&
                      (p.name.toLowerCase().includes(item.productSearch.toLowerCase()) ||
                        p.hsnCode.toLowerCase().includes(item.productSearch.toLowerCase()))
                  ).sort((a, b) => {
                    const nameComp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
                    if (nameComp !== 0) return nameComp;
                    return a.hsnCode.localeCompare(b.hsnCode, undefined, { numeric: true, sensitivity: 'base' });
                  });

                  const selProd = products.find((p) => p.id === Number(item.productId));

                  return (
                    <div key={item.id} className="p-4 bg-zinc-50/60 rounded-2xl border border-zinc-200/70 space-y-3 relative">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
                          Item #{index + 1}
                        </span>
                        {purchaseItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removePurchaseItem(item.id)}
                            className="text-rose-500 hover:text-rose-700 p-1 transition-colors cursor-pointer"
                            title="Remove product item"
                          >
                            <FiTrash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      {/* Product Selector Dropdown */}
                      <div className="relative">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                          Product Item <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="Type product name or #HSN code..."
                          value={item.productSearch ?? ''}
                          onFocus={() => updatePurchaseItem(item.id, { isDropdownOpen: true })}
                          onChange={(e) => {
                            updatePurchaseItem(item.id, {
                              productSearch: e.target.value,
                              isDropdownOpen: true,
                            });
                          }}
                          className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-xs font-bold text-zinc-900 bg-white"
                        />
                        {item.isDropdownOpen && (
                          <div className="absolute left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white border border-zinc-200 rounded-xl shadow-xl z-30">
                            {filteredProds.length === 0 ? (
                              <div className="p-3 text-xs text-zinc-400 text-center font-medium">No products matching search</div>
                            ) : (
                              filteredProds.map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => {
                                    const pPrice = p.purchasePrice.toString();
                                    const pQty = Number(item.quantity) || 1;
                                    const selGstRate = (p.gstRate !== undefined) ? Number(p.gstRate) : 18;
                                    const discPercent = Number(item.discountPercent) || 0;
                                    const baseCost = pQty * p.purchasePrice;
                                    const discAmt = baseCost * (discPercent / 100);
                                    const netBase = Math.max(0, baseCost - discAmt);
                                    const gstCost = netBase * (selGstRate / 100);
                                    const pTotal = (netBase + gstCost).toFixed(2);

                                    updatePurchaseItem(item.id, {
                                      productId: String(p.id),
                                      productSearch: `${p.name} (#${p.hsnCode})`,
                                      unitPrice: pPrice,
                                      totalAmount: pTotal,
                                      isDropdownOpen: false,
                                    });
                                  }}
                                  className="w-full text-left px-3.5 py-2 hover:bg-zinc-50 text-xs flex justify-between items-center border-b border-zinc-100 last:border-0 cursor-pointer"
                                >
                                  <div>
                                    <span className="font-bold text-zinc-900">{p.name}</span>
                                    <span className="text-[10px] font-mono text-zinc-400 ml-1.5">#{p.hsnCode}</span>
                                  </div>
                                  <span className="font-mono font-bold text-[#1BA8E6]">₹{p.purchasePrice}/{p.unit}</span>
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>

                      {/* Quantity, Unit Price, Discount %, Subtotal Amount */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                            Quantity ({selProd?.unit || 'mtr'})
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={item.quantity ?? ''}
                            onChange={(e) => {
                              const q = e.target.value;
                              const effectiveUnitPrice = item.unitPrice !== '' ? item.unitPrice : (selProd ? selProd.purchasePrice.toString() : '');
                              let tot = item.totalAmount;
                              if (q !== '' && effectiveUnitPrice !== '') {
                                const selGstRate = (purchaseDept === 'Expense' || selProd?.productFrom === 'Expense') ? 0 : ((selProd && selProd.gstRate !== undefined) ? Number(selProd.gstRate) : 18);
                                const baseCost = Number(q) * Number(effectiveUnitPrice);
                                const discPercent = Number(item.discountPercent) || 0;
                                const discAmt = baseCost * (discPercent / 100);
                                const netBase = Math.max(0, baseCost - discAmt);
                                const gstCost = netBase * (selGstRate / 100);
                                tot = (netBase + gstCost).toFixed(2);
                              }
                              updatePurchaseItem(item.id, { quantity: q, unitPrice: effectiveUnitPrice, totalAmount: tot });
                            }}
                            placeholder="0"
                            className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-bold text-zinc-900 bg-white font-mono"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#1BA8E6] mb-1 flex items-center justify-between">
                            <span>Unit Price (₹)</span>
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            placeholder={selProd ? String(selProd.purchasePrice) : "0"}
                            value={item.unitPrice ?? ''}
                            onChange={(e) => {
                              const uPrice = e.target.value;
                              const q = Number(item.quantity) || 0;
                              let tot = item.totalAmount;
                              if (q > 0 && uPrice !== '') {
                                const selGstRate = (purchaseDept === 'Expense' || selProd?.productFrom === 'Expense') ? 0 : ((selProd && selProd.gstRate !== undefined) ? Number(selProd.gstRate) : 18);
                                const baseCost = q * Number(uPrice);
                                const discPercent = Number(item.discountPercent) || 0;
                                const discAmt = baseCost * (discPercent / 100);
                                const netBase = Math.max(0, baseCost - discAmt);
                                const gstCost = netBase * (selGstRate / 100);
                                tot = (netBase + gstCost).toFixed(2);
                              }
                              updatePurchaseItem(item.id, { unitPrice: uPrice, totalAmount: tot });
                            }}
                            className="w-full px-3 py-2 border border-indigo-200 focus:border-[#1BA8E6] rounded-xl text-xs font-bold text-zinc-900 bg-indigo-50/20 font-mono"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-emerald-600 mb-1">
                            Discount (%)
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={item.discountPercent ?? ''}
                            onChange={(e) => {
                              const disc = e.target.value;
                              const q = Number(item.quantity) || 0;
                              const effectiveUnitPrice = item.unitPrice !== '' ? item.unitPrice : (selProd ? selProd.purchasePrice.toString() : '');
                              let tot = item.totalAmount;
                              if (q > 0 && effectiveUnitPrice !== '') {
                                const selGstRate = (purchaseDept === 'Expense' || selProd?.productFrom === 'Expense') ? 0 : ((selProd && selProd.gstRate !== undefined) ? Number(selProd.gstRate) : 18);
                                const baseCost = q * Number(effectiveUnitPrice);
                                const discPercent = Number(disc) || 0;
                                const discAmt = baseCost * (discPercent / 100);
                                const netBase = Math.max(0, baseCost - discAmt);
                                const gstCost = netBase * (selGstRate / 100);
                                tot = (netBase + gstCost).toFixed(2);
                              }
                              updatePurchaseItem(item.id, { discountPercent: disc, unitPrice: effectiveUnitPrice, totalAmount: tot });
                            }}
                            placeholder="0"
                            className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-bold text-zinc-900 bg-white font-mono"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                            Subtotal Amount (₹)
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={item.totalAmount ?? ''}
                            onChange={(e) => {
                              const tot = e.target.value;
                              const q = Number(item.quantity) || 0;
                              const discPercent = Number(item.discountPercent) || 0;
                              const gstRate = (purchaseDept === 'Expense' || selProd?.productFrom === 'Expense') ? 0 : ((selProd && selProd.gstRate !== undefined) ? Number(selProd.gstRate) : 18);
                              let computedUnit = item.unitPrice;
                              if (q > 0 && Number(tot) > 0) {
                                const netBase = Number(tot) / (1 + gstRate / 100);
                                const baseCost = netBase / (1 - discPercent / 100);
                                computedUnit = (baseCost / q).toFixed(2);
                              }
                              updatePurchaseItem(item.id, { totalAmount: tot, unitPrice: computedUnit });
                            }}
                            className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs font-bold text-zinc-900 bg-white font-mono"
                          />
                        </div>
                      </div>

                      {/* Live Item Calculation Summary */}
                      {(() => {
                        const qty = Number(item.quantity) || 0;
                        const totalPaidInput = Number(item.totalAmount) || 0;
                        const discPercent = Number(item.discountPercent) || 0;

                        if (totalPaidInput <= 0) return null;

                        const gstRate = (purchaseDept === 'Expense' || selProd?.productFrom === 'Expense') ? 0 : ((selProd && selProd.gstRate !== undefined) ? Number(selProd.gstRate) : 18);
                        const effectiveUnitNum = (item.unitPrice !== undefined && item.unitPrice !== null && item.unitPrice !== '' && !isNaN(Number(item.unitPrice)))
                          ? Number(item.unitPrice)
                          : (selProd ? selProd.purchasePrice : 0);
                        const rawBase = (qty > 0 && effectiveUnitNum > 0)
                          ? (qty * effectiveUnitNum)
                          : (totalPaidInput / (1 + (gstRate / 100)));
                        const discAmount = rawBase * (discPercent / 100);
                        const netBase = Math.max(0, rawBase - discAmount);
                        const productGstAmount = netBase * (gstRate / 100);

                        return (
                          <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl p-2.5 text-[11px] space-y-1 font-semibold text-zinc-800 mt-3">
                            <div className="flex justify-between text-zinc-600">
                              <span>{purchaseDept === 'Expense' ? 'Item Base:' : 'Item Base (excl. GST):'}</span>
                              <span className="font-mono font-bold text-zinc-900">₹{rawBase.toFixed(2)}</span>
                            </div>
                            {discPercent > 0 && (
                              <div className="flex justify-between text-emerald-600 font-bold">
                                <span>Discount ({discPercent}%):</span>
                                <span className="font-mono">- ₹{discAmount.toFixed(2)}</span>
                              </div>
                            )}
                            {purchaseDept !== 'Expense' && (
                              <div className="flex justify-between text-emerald-700">
                                <span>Item GST ({gstRate}%):</span>
                                <span className="font-mono font-bold">+ ₹{productGstAmount.toFixed(2)}</span>
                              </div>
                            )}
                            <div className="flex justify-between text-indigo-950 font-bold pt-1 border-t border-indigo-200">
                              <span>Item Bill Subtotal:</span>
                              <span className="font-mono text-indigo-700">₹{totalPaidInput.toFixed(2)}</span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>

              {/* Bill-Level Shipping Charges (once per purchase bill) */}
              <div className="bg-amber-50/40 border border-amber-200/80 rounded-2xl p-4 space-y-2 mt-4">
                <div className={purchaseDept === 'Expense' ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-2 gap-3'}>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 mb-1">
                      Shipping Charges (₹) <span className="text-zinc-400 font-normal lowercase">(per bill)</span>
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={purchaseShippingCharges}
                      onChange={(e) => {
                        if (e.target.value !== '' && Number(e.target.value) < 0) return;
                        setPurchaseShippingCharges(e.target.value);
                      }}
                      placeholder="0"
                      className="w-full px-3 py-2 border border-amber-200 rounded-xl text-xs font-bold text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-colors"
                    />
                  </div>
                  {purchaseDept !== 'Expense' && (
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 mb-1">
                        Shipping GST
                      </label>
                      <select
                        value={purchaseShippingGstRate}
                        onChange={(e) => setPurchaseShippingGstRate(Number(e.target.value))}
                        className="w-full px-3 py-2 border border-amber-200 rounded-xl text-xs font-bold text-zinc-800 bg-white cursor-pointer"
                      >
                        <option value={0}>0% GST</option>
                        <option value={5}>5% GST</option>
                        <option value={12}>12% GST</option>
                        <option value={18}>18% GST</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Total Order Summary */}
              <div className="pt-4 border-t border-zinc-100 flex items-center justify-between">
                {(() => {
                  const billAmt = purchaseItems.reduce((acc, curr) => acc + (Number(curr.totalAmount) || 0), 0);
                  const shipBase = Number(purchaseShippingCharges) || 0;
                  const shipGst = purchaseDept === 'Expense' ? 0 : (Number(purchaseShippingGstRate) || 0);
                  const shipTotal = shipBase * (1 + shipGst / 100);
                  const totalAmt = billAmt + shipTotal;
                  return (
                    <div className="space-y-0.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                        Bill: ₹{billAmt.toFixed(2)} {shipTotal > 0 ? `+ Shipping: ₹${shipTotal.toFixed(2)}` : ''}
                      </span>
                      <span className="text-xl font-black text-zinc-900 font-mono">
                        ₹ {Math.round(totalAmt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  );
                })()}
                <div className="flex space-x-3">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditPurchaseModalOpen(false);
                      setEditingPurchase(null);
                    }}
                    className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 rounded-xl transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updatePurchaseMutation.isPending}
                    className="px-5 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl shadow transition-all cursor-pointer flex items-center"
                  >
                    {updatePurchaseMutation.isPending && (
                      <FiLoader className="animate-spin mr-1.5 h-3.5 w-3.5" />
                    )}
                    Save Changes
                  </button>
                </div>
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

            <form onSubmit={handleSaveEditPayment} className="space-y-4 pt-4 text-xs">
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
      />

      {/* Purchase Return (Credit Note) Modal */}
      <PurchaseReturnModal
        isOpen={isPurchaseReturnModalOpen}
        onClose={() => setIsPurchaseReturnModalOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['purchase-returns'] });
          queryClient.invalidateQueries({ queryKey: ['purchases'] });
          queryClient.invalidateQueries({ queryKey: ['products'] });
          queryClient.invalidateQueries({ queryKey: ['vendors'] });
        }}
        vendors={vendors || []}
        products={products || []}
        initialVendorId={selectedVendorForDetail?.id}
        purchases={purchases || []}
      />
    </DashboardShell>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center">
        <div className="flex flex-col items-center">
          <FiLoader className="h-8 w-8 text-[#1BA8E6] animate-spin mb-2" />
          <span className="text-zinc-500 text-xs font-semibold uppercase tracking-wider">Loading Security Console...</span>
        </div>
      </div>
    }>
      <AdminDashboard />
    </Suspense>
  );
}
