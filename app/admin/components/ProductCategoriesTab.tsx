'use client';

import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { FiSearch, FiArrowLeft, FiTag, FiBox, FiChevronRight, FiLoader } from 'react-icons/fi';
import { formatCurrency } from '@/lib/formatters';

interface CategoryProduct {
  id: number;
  serialNumber?: string | null;
  hsnCode: string;
  name: string;
  purchasePrice: number;
  sellingPrice: number;
  gstRate: number;
  unit: string;
  inventory: number;
}

interface HsnCategory {
  hsnCode: string;
  productCount: number;
  totalInventory: number;
  totalStockValue: number;
  gstRates: number[];
  products: CategoryProduct[];
}

export default function ProductCategoriesTab() {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHsn, setSelectedHsn] = useState<string | null>(null);
  const [detailSearch, setDetailSearch] = useState('');

  const { data: categories = [], isLoading } = useQuery<HsnCategory[]>({
    queryKey: ['product-categories'],
    queryFn: async () => {
      const res = await axios.get('/api/products/categories');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const activeCategory = useMemo(
    () => (selectedHsn ? categories.find((c) => c.hsnCode === selectedHsn) || null : null),
    [categories, selectedHsn]
  );

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (cat) =>
        cat.hsnCode.toLowerCase().includes(q) ||
        cat.products.some(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.serialNumber || '').toLowerCase().includes(q)
        )
    );
  }, [categories, searchQuery]);

  const filteredDetailProducts = useMemo(() => {
    if (!activeCategory) return [];
    const q = detailSearch.trim().toLowerCase();
    if (!q) return activeCategory.products;
    return activeCategory.products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.serialNumber || '').toLowerCase().includes(q)
    );
  }, [activeCategory, detailSearch]);

  const totalProducts = useMemo(
    () => categories.reduce((sum, c) => sum + c.productCount, 0),
    [categories]
  );

  const totalValuation = useMemo(
    () => categories.reduce((sum, c) => sum + c.totalStockValue, 0),
    [categories]
  );

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-zinc-200/80 p-12 text-center text-zinc-400">
        <FiLoader className="animate-spin h-6 w-6 mx-auto mb-2 text-[#1BA8E6]" />
        <span className="text-xs font-semibold text-zinc-500">Loading HSN product categories...</span>
      </div>
    );
  }

  if (activeCategory) {
    return (
      <div className="space-y-5 animate-in fade-in duration-200">
        <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setSelectedHsn(null);
                setDetailSearch('');
              }}
              className="inline-flex items-center text-xs font-bold text-[#1BA8E6] hover:text-[#0B2747] transition-colors cursor-pointer"
            >
              <FiArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back to All HSN Categories
            </button>
            <div className="flex items-center gap-2.5 flex-wrap pt-1">
              <span className="p-2 rounded-xl bg-[#E6F5FC] text-[#0B2747] border border-[#1BA8E6]/25">
                <FiTag className="h-4 w-4" />
              </span>
              <h2 className="text-lg font-extrabold text-zinc-900 font-mono">
                HSN #{activeCategory.hsnCode}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0B2747] text-white">
                {activeCategory.productCount} {activeCategory.productCount === 1 ? 'Product' : 'Products'}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Stock Value: {formatCurrency(activeCategory.totalStockValue)}
              </span>
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
              <FiSearch className="h-4 w-4" />
            </span>
            <input
              type="text"
              placeholder="Search product or PR-00001..."
              value={detailSearch}
              onChange={(e) => setDetailSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6]"
            />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
              <thead className="bg-zinc-50/50 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                <tr>
                  <th className="px-4 py-3">Serial No.</th>
                  <th className="px-4 py-3">Product Name</th>
                  <th className="px-4 py-3 text-right">Purchase Price</th>
                  <th className="px-4 py-3 text-right">Selling Price</th>
                  <th className="px-4 py-3 text-center">GST</th>
                  <th className="px-4 py-3 text-right">Available Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                {filteredDetailProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-xs text-zinc-400 font-semibold">
                      No matching products found under HSN #{activeCategory.hsnCode}.
                    </td>
                  </tr>
                ) : (
                  filteredDetailProducts.map((prod) => (
                    <tr key={prod.id} className="hover:bg-zinc-50/40 transition-colors">
                      <td className="px-4 py-3 font-mono font-bold text-[#0B2747] text-xs whitespace-nowrap">
                        {prod.serialNumber || '-'}
                      </td>
                      <td className="px-4 py-3 font-bold text-zinc-900">{prod.name}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-zinc-800">
                        {formatCurrency(prod.purchasePrice)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-zinc-800">
                        {formatCurrency(prod.sellingPrice || 0)}
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-xs text-zinc-700">
                        {prod.gstRate ?? 18}%
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-xs">
                        <span
                          className={`px-2 py-0.5 rounded-md ${
                            prod.inventory <= 5
                              ? 'text-rose-700 bg-rose-50 border border-rose-200'
                              : 'text-zinc-700'
                          }`}
                        >
                          {prod.inventory} {prod.unit}s
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-zinc-900 flex items-center gap-2">
            <span>HSN Code Product Categories</span>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#E6F5FC] text-[#0B2747] font-bold">
              {categories.length} Unique HSN Codes
            </span>
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            {totalProducts} total products • Total Stock Value: <strong className="text-zinc-800">{formatCurrency(totalValuation)}</strong>. Click any HSN code to view its products.
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
            <FiSearch className="h-4 w-4" />
          </span>
          <input
            type="text"
            placeholder="Search HSN code or product name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6]"
          />
        </div>
      </div>

      {filteredCategories.length === 0 ? (
        <div className="bg-white rounded-2xl border border-zinc-200/80 p-12 text-center text-zinc-400 text-xs font-semibold">
          No HSN categories found matching your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCategories.map((cat) => (
            <button
              key={cat.hsnCode}
              type="button"
              onClick={() => setSelectedHsn(cat.hsnCode)}
              className="text-left bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-xs hover:shadow-md hover:border-[#1BA8E6]/50 transition-all group cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5 w-full">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-xl bg-[#E6F5FC] text-[#0B2747] group-hover:bg-[#0B2747] group-hover:text-white transition-colors">
                      <FiTag className="h-4 w-4" />
                    </span>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                        HSN Code
                      </span>
                      <span className="text-sm font-black font-mono text-zinc-900">
                        #{cat.hsnCode}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-100">
                      {cat.productCount} {cat.productCount === 1 ? 'Product' : 'Products'}
                    </span>
                    <FiChevronRight className="h-4 w-4 text-zinc-400 group-hover:text-[#1BA8E6] group-hover:translate-x-0.5 transition-all" />
                  </div>
                </div>

                <div className="text-xs text-zinc-500 space-y-1 pt-1">
                  {cat.products.slice(0, 3).map((p) => (
                    <div key={p.id} className="truncate flex items-center gap-1.5">
                      <FiBox className="h-3 w-3 text-zinc-400 flex-shrink-0" />
                      <span className="truncate font-medium text-zinc-700">{p.name}</span>
                    </div>
                  ))}
                  {cat.products.length > 3 && (
                    <div className="text-[11px] font-semibold text-[#1BA8E6]">
                      +{cat.products.length - 3} more products
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-between text-[11px] w-full">
                <span className="text-zinc-500 font-medium">
                  Stock: <strong className="text-zinc-800 font-mono">{cat.totalInventory}</strong>
                </span>
                <span className="text-zinc-500 font-medium">
                  GST: <strong className="text-zinc-800 font-mono">{cat.gstRates.map((r) => `${r}%`).join(', ')}</strong>
                </span>
                <span className="font-mono font-bold text-emerald-700">
                  {formatCurrency(cat.totalStockValue)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
