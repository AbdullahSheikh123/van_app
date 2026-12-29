import * as React from 'react';
import { assetUrl } from '../utils/assetUrl';

/**
 * Currency Symbol Component (Rs)
 * The image file keeps its old name, Saudi_Riyal_Symbol.png, but shows "Rs"
 */
function SARSymbol({ size = 16, className = '', style = {} }) {
  return (
    <img
      src={assetUrl('Saudi_Riyal_Symbol.png')}
      alt="Rs"
      className={`sar-symbol-inline ${className}`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        display: 'inline-block',
        verticalAlign: 'middle',
        objectFit: 'contain',
        ...style
      }}
      aria-label="Rs"
    />
  );
}

export default SARSymbol;

