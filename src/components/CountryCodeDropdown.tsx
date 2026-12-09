import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Search, ChevronDown, Check, X } from 'lucide-react';
import { hasFlag } from 'country-flag-icons';
import * as FlagIcons from 'country-flag-icons/react/3x2';
import { COUNTRIES, CountryItem } from '../constants/countryCodes.ts';

type FlagSvgComponent = (props: {
  className?: string;
  title?: string;
  'aria-hidden'?: boolean;
}) => React.JSX.Element;

const FLAG_ICON_MAP = FlagIcons as unknown as Record<string, FlagSvgComponent | undefined>;

interface CountryFlagProps {
  code: string;
  name?: string;
  fallbackEmoji?: string;
  className?: string;
}

export function CountryFlag({
  code,
  name,
  fallbackEmoji = '🏳️',
  className = 'w-5 h-3.5',
}: CountryFlagProps) {
  const upperCode = code.toUpperCase();
  const SvgFlag = hasFlag(upperCode) ? FLAG_ICON_MAP[upperCode] : undefined;

  if (SvgFlag) {
    return (
      <span
        className={`inline-flex items-center justify-center overflow-hidden rounded-[3px] ring-1 ring-white/15 shadow-sm shrink-0 bg-slate-800 ${className}`}
        title={name || upperCode}
      >
        <SvgFlag className="w-full h-full object-cover block" aria-hidden={true} />
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center justify-center text-base leading-none shrink-0"
      aria-hidden="true"
      title={name || upperCode}
    >
      {fallbackEmoji}
    </span>
  );
}

interface CountryCodeDropdownProps {
  selectedCountry: CountryItem;
  onSelect: (country: CountryItem) => void;
  variant?: 'full' | 'compact';
  dropdownDirection?: 'down' | 'up';
  disabled?: boolean;
}

export function CountryCodeDropdown({
  selectedCountry,
  onSelect,
  variant = 'full',
  dropdownDirection = 'down',
  disabled = false,
}: CountryCodeDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const filteredCountries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return COUNTRIES;
    const qDigits = q.replace(/^\+/, '');
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.dialCode.toLowerCase().includes(q) ||
        (qDigits.length > 0 && c.dialCode.replace('+', '').includes(qDigits))
    );
  }, [searchQuery]);

  // Close when clicking outside or pressing Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setSearchQuery('');
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
        setSearchQuery('');
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  // Focus search input and highlight currently selected country on open
  useEffect(() => {
    if (isOpen) {
      const idx = filteredCountries.findIndex((c) => c.code === selectedCountry.code);
      setHighlightedIndex(idx >= 0 ? idx : 0);
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Keep highlightedIndex within filtered bounds when search changes
  useEffect(() => {
    setHighlightedIndex(0);
  }, [searchQuery]);

  const handleSelectCountry = (country: CountryItem) => {
    onSelect(country);
    setIsOpen(false);
    setSearchQuery('');
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filteredCountries.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = Math.min(prev + 1, filteredCountries.length - 1);
        listRef.current?.children[next]?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = Math.max(prev - 1, 0);
        listRef.current?.children[next]?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredCountries[highlightedIndex];
      if (target) handleSelectCountry(target);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      {variant === 'full' ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          className={`w-full bg-[#202c33] border rounded-2xl px-4 py-3 flex items-center justify-between text-sm text-slate-100 transition ${
            isOpen
              ? 'border-emerald-500 ring-1 ring-emerald-500/40'
              : 'border-[#2a3942] hover:border-emerald-500/60'
          } disabled:opacity-50`}
        >
          <span className="flex items-center gap-2.5 min-w-0 font-medium">
            <CountryFlag
              code={selectedCountry.code}
              name={selectedCountry.name}
              fallbackEmoji={selectedCountry.flag}
              className="w-6 h-4"
            />
            <span className="truncate">{selectedCountry.name}</span>
            <span className="text-[11px] font-mono text-slate-400 shrink-0">
              ({selectedCountry.code})
            </span>
          </span>
          <div className="flex items-center gap-2 text-slate-400 shrink-0 pl-2">
            <span className="font-mono text-emerald-400 font-bold text-xs">
              {selectedCountry.dialCode}
            </span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-150 ${
                isOpen ? 'rotate-180 text-emerald-400' : ''
              }`}
            />
          </div>
        </button>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-label={`Selected country ${selectedCountry.name} ${selectedCountry.dialCode}`}
          className={`bg-[#202c33] border rounded-xl px-2.5 py-2 flex items-center gap-1.5 text-xs font-mono font-bold text-emerald-400 transition shrink-0 ${
            isOpen
              ? 'border-emerald-500 ring-1 ring-emerald-500/40'
              : 'border-[#2a3942] hover:border-emerald-500/60'
          } disabled:opacity-50`}
        >
          <CountryFlag
            code={selectedCountry.code}
            name={selectedCountry.name}
            fallbackEmoji={selectedCountry.flag}
            className="w-5 h-3.5"
          />
          <span>{selectedCountry.dialCode}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
              isOpen ? 'rotate-180 text-emerald-400' : ''
            }`}
          />
        </button>
      )}

      {isOpen && (
        <div
          role="listbox"
          aria-label="Country code selector"
          className={`absolute left-0 ${
            variant === 'compact' ? 'w-72 sm:w-80' : 'right-0'
          } ${
            dropdownDirection === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
          } bg-[#1b272e] border border-[#2f414b] rounded-2xl shadow-2xl z-40 overflow-hidden flex flex-col max-h-64 animate-in fade-in zoom-in-95 duration-150`}
        >
          {/* Sticky Search Input */}
          <div className="p-2 border-b border-[#2a3942] bg-[#162027] shrink-0">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search country, ISO, or +code..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                className="w-full bg-[#0b141a] border border-[#2a3942] rounded-xl pl-8 pr-8 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2 p-0.5 text-slate-400 hover:text-white rounded"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="mt-1 px-1 flex items-center justify-between text-[10px] text-slate-500">
              <span>
                {filteredCountries.length} of {COUNTRIES.length} countries
              </span>
              <span>↑↓ navigate · Enter select</span>
            </div>
          </div>

          {/* Country List */}
          <div ref={listRef} className="overflow-y-auto divide-y divide-[#25333c]/60">
            {filteredCountries.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400">
                No country matches "{searchQuery}"
              </div>
            ) : (
              filteredCountries.map((country, idx) => {
                const isSelected = selectedCountry.code === country.code;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={country.code}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectCountry(country)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-xs transition ${
                      isSelected
                        ? 'bg-emerald-500/15 text-emerald-300 font-semibold'
                        : isHighlighted
                        ? 'bg-[#23323b] text-white'
                        : 'text-slate-200 hover:bg-[#23323b]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0 pr-2">
                      <CountryFlag
                        code={country.code}
                        name={country.name}
                        fallbackEmoji={country.flag}
                        className="w-5 h-3.5"
                      />
                      <span className="truncate">{country.name}</span>
                      <span className="text-[10px] text-slate-500 font-mono shrink-0">
                        {country.code}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-emerald-400">
                        {country.dialCode}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
