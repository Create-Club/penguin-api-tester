"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardAction,
  CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import * as api from "@/app/lib/api";
import { subscribeToLog, getApiLog, clearApiLog } from "@/app/lib/api";
import type { HealthResponse, ApiLogEntry } from "@/app/lib/types";

// ── API Log helpers ──────────────────────────────────────

function relativeTime(timestamp: number): string {
  const diff = Math.round((Date.now() - timestamp) / 1000);
  if (diff < 1) return "now";
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  return `${Math.floor(diff / 3600)}h`;
}

function statusColor(status?: number): string {
  if (!status) return "bg-muted text-muted-foreground";
  if (status >= 200 && status < 300) return "bg-green-600 text-white";
  if (status >= 300 && status < 400) return "bg-yellow-600/20 text-yellow-400";
  if (status >= 400) return "bg-destructive/20 text-destructive";
  return "bg-muted text-muted-foreground";
}

function methodColor(method: string): string {
  switch (method) {
    case "GET":
      return "bg-blue-600/20 text-blue-400";
    case "POST":
      return "bg-green-600/20 text-green-400";
    case "PUT":
    case "PATCH":
      return "bg-yellow-600/20 text-yellow-400";
    case "DELETE":
      return "bg-destructive/20 text-destructive";
    default:
      return "bg-muted text-muted-foreground";
  }
}

function truncateUrl(url: string, maxLen = 50): string {
  try {
    const u = new URL(url);
    const path = u.pathname + u.search;
    return path.length > maxLen ? path.slice(0, maxLen) + "..." : path;
  } catch {
    return url.length > maxLen ? url.slice(0, maxLen) + "..." : url;
  }
}

function LogEntryRow({ entry }: { entry: ApiLogEntry }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <TableRow
        className={`cursor-pointer ${open ? "bg-muted/30" : ""}`}
        onClick={() => setOpen(!open)}
      >
        <TableCell className="font-mono text-[10px] text-muted-foreground py-1 px-2">
          {relativeTime(entry.timestamp)}
        </TableCell>
        <TableCell className="py-1 px-2">
          <Badge className={`${methodColor(entry.method)} text-[10px] px-1`}>
            {entry.method}
          </Badge>
        </TableCell>
        <TableCell className="font-mono text-[10px] max-w-[200px] truncate py-1 px-2">
          {truncateUrl(entry.url)}
        </TableCell>
        <TableCell className="py-1 px-2">
          {entry.error ? (
            <Badge className="bg-destructive/20 text-destructive text-[10px] px-1">ERR</Badge>
          ) : (
            <Badge className={`${statusColor(entry.status)} text-[10px] px-1`}>
              {entry.status ?? "---"}
            </Badge>
          )}
        </TableCell>
        <TableCell className="font-mono text-[10px] text-right py-1 px-2">
          {entry.durationMs != null ? `${entry.durationMs}ms` : "---"}
        </TableCell>
      </TableRow>

      {open && (
        <TableRow>
          <TableCell colSpan={5} className="p-0">
            <div className="bg-muted/20 border-t border-b p-3 space-y-2">
              {entry.requestBody !== undefined && (
                <div>
                  <p className="text-[10px] font-medium text-muted-foreground mb-1">Request</p>
                  <pre className="rounded bg-muted p-2 text-[10px] overflow-auto max-h-32">
                    {JSON.stringify(entry.requestBody, null, 2)}
                  </pre>
                </div>
              )}
              {entry.responseBody !== undefined && (
                <div>
                  <p className="text-[10px] font-medium text-muted-foreground mb-1">Response</p>
                  <pre className="rounded bg-muted p-2 text-[10px] overflow-auto max-h-32">
                    {typeof entry.responseBody === "string"
                      ? entry.responseBody
                      : JSON.stringify(entry.responseBody, null, 2)}
                  </pre>
                </div>
              )}
              {entry.error && (
                <div>
                  <p className="text-[10px] font-medium text-destructive mb-1">Error</p>
                  <pre className="rounded bg-destructive/10 p-2 text-[10px] text-destructive overflow-auto max-h-32">
                    {entry.error}
                  </pre>
                </div>
              )}
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

// ── Main Component ───────────────────────────────────────

export function HealthPanel() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  // API log state
  const [logEntries, setLogEntries] = useState<ApiLogEntry[]>(() => getApiLog());
  const [logFilter, setLogFilter] = useState("");

  const checkHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.healthCheck();
      setHealth(res.data);
      setDurationMs(res.durationMs);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setHealth(null);
      setDurationMs(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  useEffect(() => {
    return subscribeToLog((entries) => setLogEntries(entries));
  }, []);

  const filteredLog = useMemo(() => {
    if (!logFilter.trim()) return logEntries;
    const q = logFilter.toLowerCase();
    return logEntries.filter(
      (e) =>
        e.url.toLowerCase().includes(q) ||
        e.method.toLowerCase().includes(q) ||
        (e.status != null && String(e.status).includes(q))
    );
  }, [logEntries, logFilter]);

  const logStats = useMemo(() => {
    if (logEntries.length === 0) return { count: 0, avgDuration: 0, errorRate: 0 };
    const withDuration = logEntries.filter((e) => e.durationMs != null);
    const avgDuration = withDuration.length > 0
      ? Math.round(withDuration.reduce((s, e) => s + (e.durationMs ?? 0), 0) / withDuration.length)
      : 0;
    const errors = logEntries.filter((e) => e.error || (e.status != null && e.status >= 400));
    const errorRate = Math.round((errors.length / logEntries.length) * 100);
    return { count: logEntries.length, avgDuration, errorRate };
  }, [logEntries]);

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle>Health & API Log</CardTitle>
        <CardAction>
          <Button
            variant="outline"
            size="sm"
            onClick={checkHealth}
            disabled={loading}
          >
            {loading ? "Checking..." : "Check Health"}
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-4 flex-1 min-h-0">
        {/* Health status */}
        {error && (
          <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {health && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-muted-foreground">Status:</span>
              <Badge
                variant={health.status === "ok" ? "default" : "destructive"}
                className={health.status === "ok" ? "bg-green-600 text-white" : undefined}
              >
                {health.status}
              </Badge>
              {durationMs !== null && (
                <Badge variant="outline">{durationMs}ms</Badge>
              )}
            </div>

            <div className="grid gap-1 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Timestamp</span>
                <span className="font-mono text-xs">{new Date(health.timestamp).toLocaleString()}</span>
              </div>
              {health.accounts && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Active Accounts</span>
                    <Badge variant="secondary">{health.accounts.active}</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Error Accounts</span>
                    <Badge variant={health.accounts.error > 0 ? "destructive" : "secondary"}>
                      {health.accounts.error}
                    </Badge>
                  </div>
                </>
              )}
              {health.idleConnections !== undefined && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Idle Connections</span>
                  <Badge variant="secondary">{health.idleConnections}</Badge>
                </div>
              )}
            </div>

            <Collapsible open={showRaw} onOpenChange={setShowRaw}>
              <CollapsibleTrigger className="text-xs text-muted-foreground underline-offset-2 hover:underline cursor-pointer">
                {showRaw ? "Hide" : "Show"} raw JSON
              </CollapsibleTrigger>
              <CollapsibleContent>
                <pre className="mt-2 max-h-40 overflow-auto rounded-md bg-muted p-3 text-xs">
                  {JSON.stringify(health, null, 2)}
                </pre>
              </CollapsibleContent>
            </Collapsible>
          </div>
        )}

        <Separator />

        {/* API Log inline */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">API Log</span>
            <Badge variant="outline" className="text-[10px]">{logStats.count} reqs</Badge>
            {logStats.count > 0 && (
              <>
                <Badge variant="outline" className="text-[10px]">avg {logStats.avgDuration}ms</Badge>
                <Badge
                  className={`text-[10px] ${logStats.errorRate > 0 ? "bg-destructive/20 text-destructive" : "bg-green-600/20 text-green-400"}`}
                >
                  {logStats.errorRate}% err
                </Badge>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Input
              placeholder="Filter..."
              value={logFilter}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLogFilter(e.target.value)}
              className="h-7 w-40 text-xs"
            />
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => { clearApiLog(); setLogFilter(""); }}
              disabled={logEntries.length === 0}
            >
              Clear
            </Button>
          </div>
        </div>

        <ScrollArea className="flex-1 max-h-[400px] rounded-md border">
          {filteredLog.length === 0 ? (
            <div className="flex items-center justify-center h-20 text-xs text-muted-foreground">
              {logEntries.length === 0 ? "No API calls yet." : "No matching entries."}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[40px] px-2 text-[10px]">Time</TableHead>
                  <TableHead className="w-[50px] px-2 text-[10px]">Method</TableHead>
                  <TableHead className="px-2 text-[10px]">URL</TableHead>
                  <TableHead className="w-[50px] px-2 text-[10px]">Status</TableHead>
                  <TableHead className="w-[55px] px-2 text-right text-[10px]">Duration</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLog.map((entry) => (
                  <LogEntryRow key={entry.id} entry={entry} />
                ))}
              </TableBody>
            </Table>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
