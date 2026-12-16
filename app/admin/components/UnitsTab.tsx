'use client';

import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { FiPlus, FiSearch, FiTrash2, FiLoader, FiLayers, FiBox } from 'react-icons/fi';
import { toTitleCase } from '@/lib/formatters';
import { useAppDialog } from '@/components/AppDialogProvider';

export interface UnitRecord {
  id: number;
  name: string;
  productCount: number;
  createdAt?: string;
}

export default function UnitsTab() {
  const queryClient = useQueryClient();
  const { showConfirm, showAlert } = useAppDialog();
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [unitError, setUnitError] = useState('');

  const { data: units = [], isLoading } = useQuery<UnitRecord[]>({
    queryKey: ['units'],
    queryFn: async () => {
      const res = await axios.get('/api/units');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const createUnitMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await axios.post('/api/units', { name });
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['units'] });
      if (data?.alreadyExists) {
        setUnitError(`"${data.unit?.name}" already exists.`);
        return;
      }
      setNewUnitName('');
      setUnitError('');
      setIsAddModalOpen(false);
    },
    onError: (err: any) => {
      setUnitError(err.response?.data?.error || 'Failed to add unit');
    },
  });

  const deleteUnitMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await axios.delete(`/api/units?id=${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['units'] });
    },
    onError: (err: any) => {
      void showAlert({
        title: 'Cannot Delete Unit',
        message: err.response?.data?.error || 'Failed to delete unit',
        variant: 'error',
      });
    },
  });

  const filteredUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return units;
    return units.filter((u) => u.name.toLowerCase().includes(q));
  }, [units, searchQuery]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = toTitleCase(newUnitName.trim());
    if (!cleaned) {
      setUnitError('Please enter a unit name (e.g. Mtr, Pcs, Kg, Box)');
      return;
    }
    setUnitError('');
    createUnitMutation.mutate(cleaned);
  };

  const handleDelete = async (unit: UnitRecord) => {
    if (unit.productCount > 0) {
      await showAlert({
        title: 'Unit In Use',
        message: `"${unit.name}" is currently used by ${unit.productCount} product(s) and cannot be deleted.`,
        variant: 'warning',
      });
      return;
    }
    const confirmed = await showConfirm({
      title: 'Delete Unit',
      message: `Are you sure you want to delete the unit "${unit.name}"?`,
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (confirmed) {
      deleteUnitMutation.mutate(unit.id);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-extrabold text-[#0B2747] tracking-tight">Measuring Units</h2>
            <span className="px-2.5 py-0.5 text-[11px] font-bold rounded-full bg-[#1BA8E6]/10 text-[#0B2747] border border-[#1BA8E6]/20">
              {units.length} Total
            </span>
          </div>
          <p className="text-xs text-zinc-500 mt-1 font-medium">
            Manage all product measuring units stored in the system. Units created here or from product forms appear automatically in dropdowns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-400">
              <FiSearch className="h-4 w-4" />
            </span>
            <input
              type="text"
              placeholder="Search units..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 pr-4 py-2 border border-zinc-200 rounded-xl text-xs w-56 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/15 focus:border-[#1BA8E6] text-zinc-800 bg-white font-medium"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setNewUnitName('');
              setUnitError('');
              setIsAddModalOpen(true);
            }}
            className="flex items-center px-4 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <FiPlus className="mr-1.5 h-4 w-4" />
            Add New Unit
          </button>
        </div>
      </div>

      {/* Compact Responsive Card Grid */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm p-16 text-center text-zinc-400 flex flex-col items-center justify-center">
          <FiLoader className="animate-spin h-6 w-6 mb-2 text-[#1BA8E6]" />
          <span className="text-xs font-semibold text-zinc-500">Loading units...</span>
        </div>
      ) : filteredUnits.length === 0 ? (
        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm p-16 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 text-zinc-400 flex items-center justify-center mx-auto">
            <FiLayers className="h-6 w-6" />
          </div>
          <p className="text-sm font-bold text-zinc-700">
            {searchQuery ? `No units found matching "${searchQuery}"` : 'No units stored yet'}
          </p>
          <button
            type="button"
            onClick={() => {
              setNewUnitName(toTitleCase(searchQuery.trim()));
              setUnitError('');
              setIsAddModalOpen(true);
            }}
            className="inline-flex items-center px-4 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl transition-colors cursor-pointer"
          >
            <FiPlus className="mr-1.5 h-3.5 w-3.5" />
            Add {searchQuery.trim() ? `"${toTitleCase(searchQuery.trim())}"` : 'New Unit'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {filteredUnits.map((unit) => (
            <div
              key={unit.id}
              className="group bg-white rounded-2xl border border-zinc-200/80 p-4 shadow-xs hover:shadow-md hover:border-[#1BA8E6]/40 transition-all flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#0B2747]/5 text-[#0B2747] group-hover:bg-[#1BA8E6]/10 group-hover:text-[#1BA8E6] flex items-center justify-center transition-colors shrink-0">
                  <FiLayers className="h-4 w-4" />
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(unit)}
                  title={unit.productCount > 0 ? `Used by ${unit.productCount} product(s)` : 'Delete unit'}
                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                    unit.productCount > 0
                      ? 'border-zinc-100 text-zinc-300 hover:text-zinc-400 bg-zinc-50/50'
                      : 'border-zinc-200 text-zinc-400 hover:text-rose-600 hover:border-rose-200 bg-white'
                  }`}
                >
                  <FiTrash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div>
                <div className="text-base font-extrabold text-zinc-900 truncate" title={unit.name}>
                  {unit.name}
                </div>
                <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500">
                  <FiBox className="h-3 w-3 text-[#1BA8E6]" />
                  <span>
                    {unit.productCount} {unit.productCount === 1 ? 'Product' : 'Products'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Unit Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-zinc-200 w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between bg-zinc-50/50">
              <h3 className="text-sm font-extrabold text-[#0B2747] uppercase tracking-wider">Add New Unit</h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-700 text-xl font-bold leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleAddSubmit} className="p-6 space-y-4">
              {unitError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {unitError}
                </div>
              )}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Unit Name
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newUnitName}
                  onChange={(e) => setNewUnitName(toTitleCase(e.target.value))}
                  placeholder="e.g. Mtr, Pcs, Kg, Box"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/15 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  required
                />
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-600 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createUnitMutation.isPending}
                  className="px-4 py-2 bg-[#0B2747] hover:bg-[#1BA8E6] disabled:bg-zinc-300 text-white text-xs font-bold rounded-xl shadow-sm transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  {createUnitMutation.isPending ? (
                    <FiLoader className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FiPlus className="h-3.5 w-3.5" />
                  )}
                  Save Unit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
