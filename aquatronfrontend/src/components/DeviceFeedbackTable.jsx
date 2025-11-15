import React from 'react';

export default function DeviceFeedbackTable({ feedback }) {
  if (!feedback) return <div>No feedback data available.</div>;

  const { last_iteration, ...summary } = feedback || {};

  // Render key-value summary (excluding last_iteration object)
  const rows = Object.entries(summary).map(([key, value]) => (
    <tr key={key}>
      <td style={{ fontWeight: 'bold', padding: '4px 8px', background: '#222', color: '#fff' }}>{key}</td>
      <td style={{ padding: '4px 8px', background: '#111', color: '#fff' }}>{typeof value === 'object' ? JSON.stringify(value) : String(value)}</td>
    </tr>
  ));

  // Render per-element combined results if present
  const elements = last_iteration?.elements || [];
  const parsedCount = last_iteration?.element_count ?? elements.length;
  const requestedCount = last_iteration?.requested_count ?? parsedCount;

  return (
    <div>
      <table style={{ width: '100%', borderCollapse: 'collapse', background: '#111', color: '#fff', marginTop: '1em' }}>
        <tbody>{rows}</tbody>
      </table>
      {elements.length > 0 && (
        <div style={{ marginTop: '16px' }}>
          <div style={{ fontWeight: 'bold', marginBottom: '8px' }}>
            Last Iteration Results ({parsedCount}{requestedCount ? ` / requested ${requestedCount}` : ''})
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', background: '#111', color: '#fff' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '6px 8px', background: '#222' }}>No.</th>
                <th style={{ textAlign: 'left', padding: '6px 8px', background: '#222' }}>Symbol</th>
                <th style={{ textAlign: 'right', padding: '6px 8px', background: '#222' }}>Target V</th>
                <th style={{ textAlign: 'right', padding: '6px 8px', background: '#222' }}>Achieved V</th>
                <th style={{ textAlign: 'right', padding: '6px 8px', background: '#222' }}>DAC</th>
                <th style={{ textAlign: 'right', padding: '6px 8px', background: '#222' }}>Iterations</th>
                <th style={{ textAlign: 'center', padding: '6px 8px', background: '#222' }}>Converged</th>
              </tr>
            </thead>
            <tbody>
              {elements.map((el, idx) => (
                <tr key={idx}>
                  <td style={{ padding: '4px 8px', borderTop: '1px solid #333' }}>{idx + 1}</td>
                  <td style={{ padding: '4px 8px', borderTop: '1px solid #333' }}>{el.symbol}</td>
                  <td style={{ padding: '4px 8px', borderTop: '1px solid #333', textAlign: 'right' }}>{Number(el.target_voltage_final).toFixed(3)}</td>
                  <td style={{ padding: '4px 8px', borderTop: '1px solid #333', textAlign: 'right' }}>{Number(el.achieved_voltage_final).toFixed(3)}</td>
                  <td style={{ padding: '4px 8px', borderTop: '1px solid #333', textAlign: 'right' }}>{el.dac_value}</td>
                  <td style={{ padding: '4px 8px', borderTop: '1px solid #333', textAlign: 'right' }}>{el.iterations}</td>
                  <td style={{ padding: '4px 8px', borderTop: '1px solid #333', textAlign: 'center' }}>{el.converged ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}