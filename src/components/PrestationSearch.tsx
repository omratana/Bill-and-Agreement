import React, { useState, useRef, useEffect } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { cn } from "../lib/utils";

interface PrestationOption {
  name: string;
  priceUsd: number;
}

interface PrestationSearchProps {
  value: string;
  onChange: (value: string, priceUsd?: number) => void;
  options: PrestationOption[];
  placeholder?: string;
  disabled?: boolean;
}

export function PrestationSearch({
  value,
  onChange,
  options,
  placeholder = "Search prestation...",
  disabled = false,
}: PrestationSearchProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  // Sync search input with value when closing/opening or when value from outside changes
  useEffect(() => {
    if (!isOpen) {
      setSearch(value);
    }
  }, [value, isOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setSearch(valueRef.current); // revert search to last selected value
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () =>
      document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredOptions = options.filter((opt) =>
    opt.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="relative w-full" ref={containerRef}>
      <div 
        className={cn(
          "w-full flex items-center bg-white border border-slate-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-blue-100 focus-within:border-blue-400 transition-all",
          disabled && "opacity-50 cursor-not-allowed bg-slate-50"
        )}
      >
        <input
          type="text"
          className="w-full px-3 py-2 outline-none text-xs bg-transparent"
          placeholder={placeholder}
          value={search}
          disabled={disabled}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            const val = e.target.value;
            setSearch(val);
            setIsOpen(true);
            
            if (val === "") {
              onChange("", undefined);
            } else {
              const matched = options.find(
                (o) => o.name.toLowerCase() === val.toLowerCase()
              );
              if (matched) {
                onChange(matched.name, matched.priceUsd);
              }
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (filteredOptions.length > 0) {
                const firstOpt = filteredOptions[0];
                onChange(firstOpt.name, firstOpt.priceUsd);
                setSearch(firstOpt.name);
                setIsOpen(false);
              } else {
                setSearch(valueRef.current);
                setIsOpen(false);
              }
            } else if (e.key === "Escape") {
              setSearch(valueRef.current);
              setIsOpen(false);
            }
          }}
          onBlur={() => {
            setTimeout(() => {
              if (
                document.activeElement &&
                containerRef.current &&
                containerRef.current.contains(document.activeElement)
              ) {
                return;
              }
              setSearch(valueRef.current);
              setIsOpen(false);
            }, 200);
          }}
        />
        {value && !disabled && (
          <button
            type="button"
            className="px-1 text-slate-400 hover:text-red-500 focus:outline-none"
            onMouseDown={(e) => {
              e.preventDefault(); // prevents input focus loss
              onChange("", undefined);
              setSearch("");
            }}
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          disabled={disabled}
          onMouseDown={(e) => {
            e.preventDefault();
            setIsOpen(!isOpen);
          }}
          className="px-2 text-slate-400 hover:text-slate-600 focus:outline-none"
        >
          <ChevronDown className={cn("w-4 h-4 transition-transform", isOpen && "rotate-180")} />
        </button>
      </div>

      {isOpen && !disabled && (
        <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto">
          {filteredOptions.length > 0 ? (
            filteredOptions.map((opt, i) => (
              <button
                key={i}
                type="button"
                className="w-full text-left px-3 py-2 text-xs hover:bg-blue-50 focus:bg-blue-50 focus:outline-none transition-colors border-b border-slate-50 last:border-0"
                onMouseDown={(e) => {
                  e.preventDefault(); // Prevents input from losing focus
                  onChange(opt.name, opt.priceUsd);
                  setSearch(opt.name);
                  setIsOpen(false);
                }}
              >
                <div className="font-medium text-slate-800">{opt.name}</div>
                <div className="text-[10px] text-slate-400 font-mono">${opt.priceUsd.toFixed(2)}</div>
              </button>
            ))
          ) : (
            <div className="px-3 py-4 text-center text-xs text-slate-500 italic">
              No results found.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
