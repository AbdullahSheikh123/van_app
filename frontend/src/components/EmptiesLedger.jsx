import * as React from 'react';
import { useState, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { getCustomerEmpties } from '../services/api';

/** Empties a customer holds, and every issue and receipt behind that number */
function EmptiesLedger({ customerId }) {
  const [result, setResult] = useState({});

  useEffect(() => {
    let current = true;
    getCustomerEmpties(customerId)
      .then((data) => current && setResult({ customerId, data }))
      .catch((error) => current && setResult({ customerId, error: error.message }));
    return () => {
      current = false;
    };
  }, [customerId]);

  const { data, error } = result.customerId === customerId ? result : {};
  const severalItems = data?.balances.length > 1;

  return (
    <div className="card mb-4">
      <h3 className="mb-4">Empties</h3>
      {error ? (
        <p style={{ color: 'var(--danger)' }}>Empties could not be loaded: {error}</p>
      ) : !data ? (
        <div style={{ textAlign: 'center', padding: '2rem' }}>
          <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto' }} />
        </div>
      ) : (
        <>
          <div className="grid grid-3 gap-4 mb-4">
            {data.balances.map((row) => (
              <div key={row.empty_item} className="p-4 bg-gray-50 rounded-lg">
                <div className="text-xs text-gray-600 mb-1">{row.item_name} with customer</div>
                <div className="font-bold text-xl">{row.balance}</div>
              </div>
            ))}
          </div>
          {data.ledger.length > 0 ? (
            <div className="table-container">
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    {severalItems && <th>Item</th>}
                    <th>Reference</th>
                    <th>Issued</th>
                    <th>Received</th>
                    <th>Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {data.ledger.map((row, index) => (
                    <tr key={index}>
                      <td>{row.date ? new Date(row.date).toLocaleDateString('en-SA') : '-'}</td>
                      {severalItems && <td>{row.item_name}</td>}
                      <td className="font-semibold">{row.voucher_no || 'Opening'}</td>
                      <td>{row.issued || '-'}</td>
                      <td>{row.received || '-'}</td>
                      <td className="font-semibold">{row.balance}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-gray-600">No empties issued or received yet</p>
          )}
        </>
      )}
    </div>
  );
}

export default EmptiesLedger;
