'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { FiPlus, FiChevronDown, FiLoader } from 'react-icons/fi';
import { toTitleCase } from '@/lib/formatters';

interface UnitRecord {
  id: number;
  name: string;
  productCount?: number;
}

interface UnitSelectDropdownProps {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}

export default function UnitSelectDropdown({ value, onChange, required = false }: UnitSelectDropdownProps) {
  const queryClient = useQueryClient();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number; openUp: boolean }>({
    top: 0,
    left: 0,
    width: 180,
    openUp: false,
  });

  const updateMenuPosition = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    setMenuPos({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left: rect.left,
      width: Math.max(rect.width, 180),
      openUp,
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();
    const handleReposition = () => updateMenuPosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen]);

  const { data: units = [] } = useQuery<UnitRecord[]>({
    queryKey: ['units'],
    queryFn: async () => {
      const res = await axios.get('/api/units');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const addUnitMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await axios.post('/api/units', { name });
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['units'] });
      const unitName = data?.unit?.name || toTitleCase(searchTerm.trim());
      if (unitName) {
        onChange(unitName);
      }
      setSearchTerm('');
      setIsOpen(false);
    },
  });

  const filteredUnits = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return units;
    return units.filter((u) => u.name.toLowerCase().includes(q));
  }, [units, searchTerm]);

  const exactMatchExists = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return units.some((u) => u.name.toLowerCase() === q);
  }, [units, searchTerm]);

  const displayValue = isOpen ? searchTerm : value;

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          type="text"
          value={displayValue}
          onFocus={() => {
            setIsOpen(true);
            setSearchTerm(value || '');
          }}
          onChange={(e) => {
            const val = toTitleCase(e.target.value);
            setSearchTerm(val);
            onChange(val);
            setIsOpen(true);
          }}
          onBlur={() => setTimeout(() => setIsOpen(false), 180)}
          placeholder="Select unit..."
          className="w-full px-3.5 py-2 pr-8 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
          required={required}
        />
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            if (isOpen) {
              setIsOpen(false);
            } else {
              setSearchTerm('');
              setIsOpen(true);
            }
          }}
          className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-zinc-400 hover:text-zinc-600 cursor-pointer"
        >
          <FiChevronDown className="h-4 w-4" />
        </button>
      </div>

      {isOpen && typeof document !== 'undefined' && createPortal(
        <div
          style={{
            position: 'fixed',
            top: menuPos.top,
            left: menuPos.left,
            width: menuPos.width,
            transform: menuPos.openUp ? 'translateY(-100%)' : undefined,
          }}
          className="bg-white border border-zinc-200 rounded-xl shadow-2xl z-[9999] max-h-56 overflow-y-auto divide-y divide-zinc-100 py-1 animate-in fade-in duration-150"
        >
          {filteredUnits.map((u) => (
            <button
              key={u.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(u.name);
                setSearchTerm('');
                setIsOpen(false);
              }}
              className={`w-full px-3.5 py-2 text-left text-xs font-semibold hover:bg-indigo-50/70 transition-colors flex items-center justify-between cursor-pointer ${
                value.toLowerCase() === u.name.toLowerCase()
                  ? 'bg-indigo-50/50 text-[#0B2747] font-bold'
                  : 'text-zinc-800'
              }`}
            >
              <span>{u.name}</span>
            </button>
          ))}

          {!exactMatchExists && searchTerm.trim() && (
            <div className="p-2.5 text-center space-y-1.5">
              {filteredUnits.length === 0 && (
                <div className="text-[11px] text-zinc-400 italic">No matching units</div>
              )}
              <button
                type="button"
                disabled={addUnitMutation.isPending}
                onMouseDown={(e) => {
                  e.preventDefault();
                  addUnitMutation.mutate(toTitleCase(searchTerm.trim()));
                }}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] disabled:bg-zinc-300 rounded-xl transition-colors cursor-pointer"
              >
                {addUnitMutation.isPending ? (
                  <FiLoader className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FiPlus className="h-3.5 w-3.5" />
                )}
                Add Unit &quot;{toTitleCase(searchTerm.trim())}&quot;
              </button>
            </div>
          )}

          {filteredUnits.length === 0 && !searchTerm.trim() && (
            <div className="p-3 text-center text-xs text-zinc-400 italic">
              Type a unit name (e.g. Mtr, Pcs) to add
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}
