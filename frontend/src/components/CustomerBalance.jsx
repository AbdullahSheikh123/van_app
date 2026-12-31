import * as React from 'react';
import SARSymbol from './SARSymbol';

/**
 * Customer balance from the ERPNext ledger.
 * Positive: the customer owes us. Negative: the customer has paid in advance.
 */
function CustomerBalance({ balance, size = 16 }) {
  const amount = balance || 0;
  const color = amount > 0 ? 'var(--danger)' : amount < 0 ? 'var(--secondary-dark)' : 'var(--gray-600)';
  return (
    <span style={{ color, whiteSpace: 'nowrap' }}>
      <SARSymbol size={size} /> {Math.abs(amount).toFixed(2)}{amount < 0 && ' Advance'}
    </span>
  );
}

export default CustomerBalance;
