'use client';

import React, { useEffect, useState } from 'react';
import { X, Activity, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { Tooltip } from '../ui/Tooltip';

interface DiagnosticsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface DiagnosticsData {
  health: {
    [key: string]: {
      name: string;
      configured: boolean;
      status: string;
    };
  };
  metrics: {
    totalRequests: number;
    fallbacksTriggered: number;
  };
  recentEvents: Array<{
    id: string;
    provider: string;
    model: string;
    status: string;
    statusCode: number | null;
    latencyMs: number;
    fallbackTriggered: boolean;
    errorMessage: string | null;
    createdAt: string;
  }>;
}

export function DiagnosticsModal({ isOpen, onClose }: DiagnosticsModalProps) {
  const [data, setData] = useState<DiagnosticsData | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchDiagnostics = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/diagnostics');
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchDiagnostics();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-6 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-slate-400" />
            <h2 className="text-lg font-semibold text-white">System Diagnostics & Health</h2>
          </div>
          <div className="flex items-center gap-2">
            <Tooltip content="Refresh metrics" side="bottom">
              <button
                onClick={fetchDiagnostics}
                disabled={loading}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </Tooltip>
            <Tooltip content="Close" side="bottom">
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </Tooltip>
          </div>
        </div>

        <div className="py-4 space-y-6 max-h-[70vh] overflow-y-auto pr-1">
          {/* Provider Health Cards */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Provider Failover Status
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {data?.health &&
                Object.entries(data.health).map(([key, item]) => {
                  const isOnline = item.configured;
                  return (
                    <div
                      key={key}
                      className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-semibold text-slate-200">{item.name}</span>
                          {isOnline ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <AlertCircle className="w-4 h-4 text-amber-400" />
                          )}
                        </div>
                        <span
                          className={`text-xs ${
                            isOnline ? 'text-emerald-400' : 'text-amber-400 font-medium'
                          }`}
                        >
                          ● {item.status}
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Metrics Summary */}
          {data?.metrics && (
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-xs text-slate-400 font-medium">Total AI Requests</span>
                <p className="text-xl font-bold text-slate-100 mt-1">{data.metrics.totalRequests}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-xs text-slate-400 font-medium">Failovers Triggered</span>
                <p className="text-xl font-bold text-slate-100 mt-1">
                  {data.metrics.fallbacksTriggered}
                </p>
              </div>
            </div>
          )}

          {/* Recent Event Log Table */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Recent Provider Events
            </h3>
            {data?.recentEvents && data.recentEvents.length > 0 ? (
              <div className="rounded-xl border border-slate-800 overflow-hidden text-xs">
                <table className="min-w-full divide-y divide-slate-800">
                  <thead className="bg-slate-950 text-slate-400 font-medium">
                    <tr>
                      <th className="px-3 py-2 text-left">Provider</th>
                      <th className="px-3 py-2 text-left">Status</th>
                      <th className="px-3 py-2 text-left">Latency</th>
                      <th className="px-3 py-2 text-left">Fallback</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 bg-slate-900/40 font-mono">
                    {data.recentEvents.map((evt) => (
                      <tr key={evt.id} className="hover:bg-slate-800/30">
                        <td className="px-3 py-2 text-slate-200 uppercase">{evt.provider}</td>
                        <td className="px-3 py-2">
                          <span
                            className={
                              evt.status === 'SUCCESS'
                                ? 'text-emerald-400 font-semibold'
                                : 'text-rose-400 font-semibold'
                            }
                          >
                            {evt.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-400">{evt.latencyMs}ms</td>
                        <td className="px-3 py-2">
                          {evt.fallbackTriggered ? (
                            <span className="text-amber-400">Yes</span>
                          ) : (
                            <span className="text-slate-500">No</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-4 text-center text-xs text-slate-500 bg-slate-950 rounded-xl border border-slate-800">
                No recent provider events logged yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
