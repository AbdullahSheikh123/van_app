
import * as React from 'react';
import { useState } from 'react';
import { Package, Loader2, RefreshCw } from 'lucide-react';
import SARSymbol from './SARSymbol';

function StockModule({ items, loadingItems, error, onRefresh }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [warehouse, setWarehouse] = useState(''); // '' = all
  const warehouses = [...new Set(items.map(item => item.warehouse).filter(Boolean))].sort();

  // Filter items
  const filteredItems = items.filter(item => {
    const matchesSearch = 
      item.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesSearch && (!warehouse || item.warehouse === warehouse);
  });

  // Calculate totals (from API data only)
  const totalItems = new Set(filteredItems.map(item => item.code)).size;
  const totalQuantity = filteredItems.reduce((sum, item) => sum + (item.stock || 0), 0);

  return (
    <div className="stock-module fade-in">
      <div className="flex-between mb-6">
        <h1>Stock Balance</h1>
        <button className="btn btn-secondary" onClick={onRefresh} disabled={loadingItems}>
          <RefreshCw size={18} />
          Refresh
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-2 mb-6">
        <div className="card" style={{ padding: '1rem', borderLeft: '4px solid var(--primary)' }}>
          <div className="text-xs text-gray-600 mb-1">Total Items</div>
          <div className="font-bold text-xl">{totalItems}</div>
          <div className="text-xs text-gray-500 mt-1">Unique SKUs</div>
        </div>

        <div className="card" style={{ padding: '1rem', borderLeft: '4px solid var(--secondary)' }}>
          <div className="text-xs text-gray-600 mb-1">Total Quantity</div>
          <div className="font-bold text-xl">{totalQuantity}</div>
          <div className="text-xs text-gray-500 mt-1">All units</div>
        </div>
      </div>

      {/* Filters */}
      <div className="card mb-4">
        {warehouses.length > 1 && (
          <div className="form-group">
            <label className="form-label">Warehouse</label>
            <select className="form-input" value={warehouse} onChange={(e) => setWarehouse(e.target.value)}>
              <option value="">All warehouses</option>
              {warehouses.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
        )}
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Search Items</label>
          <input
            type="text"
            className="form-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by code or name..."
          />
        </div>
      </div>

      {/* Stock Table */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Package size={20} style={{ display: 'inline', marginRight: '0.5rem' }} />
            Stock Items
          </h3>
        </div>

        {loadingItems ? (
          <div className="empty-state">
            <Loader2 size={32} className="animate-spin" style={{ margin: '0 auto' }} />
            <div className="empty-state-title mt-4">Loading stock items...</div>
          </div>
        ) : error ? (
          <div className="empty-state">
            <div className="empty-state-icon">⚠️</div>
            <div className="empty-state-title">Stock could not be loaded</div>
            <p>{error}</p>
          </div>
        ) : filteredItems.length > 0 ? (
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Item Code</th>
                  <th>Item Name</th>
                  <th>UOM</th>
                  <th>Warehouse</th>
                  <th>Stock Qty</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map(item => {
                  const stockQty = item.stock ?? 0;
                  const isOutOfStock = stockQty <= 0;

                  return (
                    <tr key={`${item.code}|${item.warehouse}`}>
                      <td className="font-semibold">{item.code}</td>
                      <td>{item.name}</td>
                      <td>{item.uom || '—'}</td>
                      <td>
                        <span className="badge badge-gray">{item.warehouse || '—'}</span>
                      </td>
                      <td className="font-semibold">{stockQty}</td>
                      <td>
                        {isOutOfStock ? (
                          <span className="badge badge-danger">Out of Stock</span>
                        ) : (
                          <span className="badge badge-success">In Stock</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ borderTop: '2px solid var(--primary)', background: 'var(--gray-50)' }}>
                  <td colSpan="4" className="font-bold">TOTALS:</td>
                  <td className="font-bold">{totalQuantity}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-state-icon">📦</div>
            <div className="empty-state-title">No items found</div>
            <p>Try adjusting your filters</p>
          </div>
        )}
      </div>

    </div>
  );
}

export default StockModule;
