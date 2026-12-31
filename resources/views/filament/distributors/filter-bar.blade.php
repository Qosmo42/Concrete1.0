@php
    $hasActiveFilters = filled($this->searchQuery) || filled($this->planFilter) || filled($this->statusFilter);
@endphp

<div class="bee-filter-bar">
    <style>
        .bee-filter-bar {
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 0.875rem;
            padding: 0.875rem 1rem;
            box-shadow: 0 2px 10px -4px rgba(20, 43, 59, 0.08);
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.75rem;
        }

        .bee-filter-search-wrap {
            position: relative;
            flex: 1 1 280px;
            min-width: 220px;
        }

        .bee-filter-search-icon {
            position: absolute;
            left: 0.85rem;
            top: 50%;
            transform: translateY(-50%);
            width: 1rem;
            height: 1rem;
            color: #64748b;
            pointer-events: none;
        }

        .bee-filter-input {
            width: 100%;
            height: 2.5rem;
            padding: 0 2.25rem 0 2.4rem;
            border: 1px solid #cbd5e1;
            border-radius: 0.625rem;
            background: #f8fafc;
            color: #142B3B;
            font-family: 'Lexend', ui-sans-serif, system-ui, sans-serif;
            font-size: 0.85rem;
            outline: none;
            transition: border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease;
        }

        .bee-filter-input::placeholder {
            color: #94a3b8;
        }

        .bee-filter-input:focus {
            background: #ffffff;
            border-color: #F5B942;
            box-shadow: 0 0 0 3px rgba(245, 185, 66, 0.22);
        }

        .bee-filter-clear-x {
            position: absolute;
            right: 0.65rem;
            top: 50%;
            transform: translateY(-50%);
            border: none;
            background: transparent;
            color: #94a3b8;
            cursor: pointer;
            padding: 0.2rem;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            border-radius: 9999px;
            transition: color 150ms ease, background-color 150ms ease;
        }

        .bee-filter-clear-x:hover {
            color: #142B3B;
            background: #e2e8f0;
        }

        .bee-filter-controls {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.625rem;
        }

        .bee-filter-select-group {
            display: inline-flex;
            align-items: center;
            gap: 0.45rem;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 0.625rem;
            padding: 0 0.5rem 0 0.75rem;
            height: 2.5rem;
            transition: border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease;
        }

        .bee-filter-select-group:focus-within {
            background: #ffffff;
            border-color: #F5B942;
            box-shadow: 0 0 0 3px rgba(245, 185, 66, 0.22);
        }

        .bee-filter-select-label {
            font-family: 'Saira', ui-sans-serif, system-ui, sans-serif;
            font-size: 0.72rem;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: #64748b;
            white-space: nowrap;
        }

        .bee-filter-select {
            border: none;
            background: transparent;
            color: #142B3B;
            font-family: 'Lexend', ui-sans-serif, system-ui, sans-serif;
            font-size: 0.83rem;
            font-weight: 500;
            padding: 0.25rem 1.75rem 0.25rem 0.25rem;
            outline: none;
            cursor: pointer;
            box-shadow: none !important;
        }

        .bee-filter-reset-btn {
            height: 2.5rem;
            padding: 0 0.9rem;
            border-radius: 0.625rem;
            border: 1px solid rgba(20, 43, 59, 0.16);
            background: #EAF0F3;
            color: #142B3B;
            font-family: 'Saira', ui-sans-serif, system-ui, sans-serif;
            font-size: 0.8rem;
            font-weight: 700;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 0.35rem;
            transition: background-color 150ms ease, border-color 150ms ease;
        }

        .bee-filter-reset-btn:hover {
            background: #F5B942;
            border-color: #D99C24;
            color: #0D1E2A;
        }
    </style>

    {{-- Search Input --}}
    <div class="bee-filter-search-wrap">
        <svg class="bee-filter-search-icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
        </svg>
        <input
            type="text"
            wire:model.live.debounce.300ms="searchQuery"
            placeholder="Search by distributor, owner, email, or phone..."
            aria-label="Search distributors"
            class="bee-filter-input"
        />
        @if (filled($this->searchQuery))
            <button
                type="button"
                wire:click="$set('searchQuery', '')"
                aria-label="Clear search"
                class="bee-filter-clear-x"
            >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="none" viewBox="0 0 24 24" stroke-width="2.2" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
            </button>
        @endif
    </div>

    {{-- Plan & Status Filters --}}
    <div class="bee-filter-controls">
        <div class="bee-filter-select-group">
            <label for="distributor-plan-filter" class="bee-filter-select-label">Plan</label>
            <select
                id="distributor-plan-filter"
                wire:model.live="planFilter"
                class="bee-filter-select"
            >
                <option value="">All Plans</option>
                <option value="Starter">Starter</option>
                <option value="Growth">Growth</option>
                <option value="Enterprise">Enterprise</option>
            </select>
        </div>

        <div class="bee-filter-select-group">
            <label for="distributor-status-filter" class="bee-filter-select-label">Status</label>
            <select
                id="distributor-status-filter"
                wire:model.live="statusFilter"
                class="bee-filter-select"
            >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="suspended">Suspended</option>
            </select>
        </div>

        @if ($hasActiveFilters)
            <button
                type="button"
                wire:click="resetFilters"
                class="bee-filter-reset-btn"
            >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="none" viewBox="0 0 24 24" stroke-width="2.2" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
                <span>Clear</span>
            </button>
        @endif
    </div>
</div>
