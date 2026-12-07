"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useDebounce } from "@/hooks/use-debounce";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/ui/error-state";
import { StatCard } from "@/components/stat-card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertTriangle,
  CheckCheck,
  Eye,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
} from "lucide-react";
import type {
  WhatsAppMessageEntry,
  WhatsAppMessageListResponse,
} from "@/lib/types";

const PAGE_SIZE = 20;

const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleString() : "—";

const formatRupees = (value: number) =>
  `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function WhatsAppPage() {
  const [statusFilter, setStatusFilter] = useState<
    "all" | "sent" | "delivered" | "read" | "failed"
  >("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounce(search, 350);

  const { data, isLoading, isError, error, refetch } =
    useQuery<WhatsAppMessageListResponse>({
      queryKey: ["whatsapp-messages", statusFilter, debouncedSearch, page],
      queryFn: () =>
        api.post<WhatsAppMessageListResponse>("/api/admin/whatsapp/list", {
          status: statusFilter,
          search: debouncedSearch,
          page,
          limit: PAGE_SIZE,
        }),
      staleTime: 15_000,
    });

  const items = data?.items ?? [];
  const stats = data?.stats ?? {
    total: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
    estimatedCostInr: 0,
    costLast30dInr: 0,
    costRate: 0,
  };
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top duration-300">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">WhatsApp</h1>
          <p className="text-muted-foreground">
            Every OTP message sent, its delivery state and estimated Meta spend
          </p>
        </div>
        <Button variant="outline" onClick={() => refetch()}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Total Sent" value={stats.total} change={0} icon={Send} />
        <StatCard title="Delivered" value={stats.delivered + stats.read} change={0} icon={CheckCheck} />
        <StatCard title="Read" value={stats.read} change={0} icon={Eye} />
        <StatCard title="Failed" value={stats.failed} change={0} icon={AlertTriangle} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          title="Est. Cost (₹)"
          value={stats.estimatedCostInr}
          change={0}
          icon={MessageCircle}
        />
        <StatCard
          title="Est. Cost Last 30d (₹)"
          value={stats.costLast30dInr}
          change={0}
          icon={MessageCircle}
        />
      </div>

      <p className="text-xs text-muted-foreground">
        Estimated at {formatRupees(stats.costRate)} per message — Meta&apos;s India
        authentication rate. Failed sends are not billed. Meta invoices the app
        directly; this figure is for tracking only.
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={statusFilter}
          onValueChange={(value) => {
            setStatusFilter(
              value as "all" | "sent" | "delivered" | "read" | "failed",
            );
            setPage(1);
          }}
        >
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="sent">Sent</TabsTrigger>
            <TabsTrigger value="delivered">Delivered</TabsTrigger>
            <TabsTrigger value="read">Read</TabsTrigger>
            <TabsTrigger value="failed">Failed</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search phone, template or message id..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            className="pl-10"
          />
        </div>
      </div>

      {isError ? (
        <div className="p-6">
          <ErrorState
            title="Failed to load WhatsApp messages"
            message={
              error instanceof Error
                ? error.message
                : "Could not fetch the message log from the server."
            }
            onRetry={() => refetch()}
          />
        </div>
      ) : isLoading ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-96 rounded-lg bg-muted" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border p-12 text-center">
          <MessageCircle className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
          <p className="text-lg font-medium">No WhatsApp messages found</p>
          <p className="text-sm text-muted-foreground">
            {search
              ? "Try a different search term."
              : "OTP codes sent by the store appear here."}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border animate-in fade-in slide-in-from-bottom-4 duration-500">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="font-semibold">Recipient</TableHead>
                <TableHead className="font-semibold">Message</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">Est. Cost</TableHead>
                <TableHead className="font-semibold">Sent</TableHead>
                <TableHead className="font-semibold">Delivered</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((message: WhatsAppMessageEntry) => (
                <TableRow key={message._id}>
                  <TableCell className="font-medium">{message.phone}</TableCell>
                  <TableCell className="max-w-[240px]">
                    <span className="block truncate">
                      {message.template ?? "custom"}
                    </span>
                    <span className="block truncate text-xs capitalize text-muted-foreground">
                      {message.purpose ?? "login"}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <Badge
                        variant={
                          message.status === "failed"
                            ? "destructive"
                            : message.status === "sent"
                              ? "secondary"
                              : "default"
                        }
                        className="capitalize"
                      >
                        {message.status}
                      </Badge>
                      {message.error && (
                        <span className="max-w-[200px] truncate text-[11px] text-muted-foreground">
                          {message.error}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {formatRupees(message.costInr ?? 0)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                    {formatDate(message.sentAt ?? message.createdAt)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                    {formatDate(message.deliveredAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t border-border p-3 text-sm text-muted-foreground">
            <span>
              Showing {items.length} of {data?.total ?? 0} messages
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              >
                Previous
              </Button>
              <span>
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
