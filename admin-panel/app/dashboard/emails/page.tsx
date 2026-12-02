"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiClientError } from "@/lib/api";
import { useDebounce } from "@/hooks/use-debounce";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ErrorState } from "@/components/ui/error-state";
import { StatCard } from "@/components/stat-card";
import { Drawer } from "@/components/drawer";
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
  Eye,
  Loader2,
  Mail,
  MailCheck,
  MailX,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  UserPlus,
} from "lucide-react";
import type {
  EmailListResponse,
  EmailLogDetails,
  EmailLogEntry,
  EmailProviderStatus,
  EmailRecipient,
  EmailSendResult,
} from "@/lib/types";

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PAGE_SIZE = 20;

const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleString() : "—";

export default function EmailsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<"all" | "sent" | "failed">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounce(search, 350);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [recipientQuery, setRecipientQuery] = useState("");
  const [form, setForm] = useState({ to: "", subject: "", message: "", asHtml: false });
  const debouncedRecipientQuery = useDebounce(recipientQuery, 350);

  const { data, isLoading, isError, error } = useQuery<EmailListResponse>({
    queryKey: ["emails", statusFilter, debouncedSearch, page],
    queryFn: () =>
      api.post<EmailListResponse>("/api/admin/email/list", {
        status: statusFilter,
        search: debouncedSearch,
        page,
        limit: PAGE_SIZE,
      }),
    staleTime: 15_000,
  });

  const { data: providerStatus } = useQuery<EmailProviderStatus>({
    queryKey: ["email-provider-status"],
    queryFn: () => api.get<EmailProviderStatus>("/api/admin/email/status"),
    staleTime: 5 * 60_000,
  });

  const { data: details, isLoading: detailsLoading } = useQuery<EmailLogDetails>({
    queryKey: ["email-details", selectedId],
    queryFn: () => api.post<EmailLogDetails>("/api/admin/email/details", { id: selectedId }),
    enabled: Boolean(selectedId),
    staleTime: 0,
  });

  const { data: recipientMatches = [] } = useQuery<EmailRecipient[]>({
    queryKey: ["email-recipients", debouncedRecipientQuery],
    queryFn: () =>
      api.post<EmailRecipient[]>("/api/admin/email/recipients", {
        search: debouncedRecipientQuery,
      }),
    enabled: composeOpen,
    staleTime: 30_000,
  });

  const items = data?.items ?? [];
  const stats = data?.stats ?? { total: 0, sent: 0, failed: 0, failedLast24h: 0 };
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  const invalidateMailbox = () => {
    queryClient.invalidateQueries({ queryKey: ["emails"] });
    queryClient.invalidateQueries({ queryKey: ["email-details"] });
  };

  const retryMutation = useMutation({
    mutationFn: (id: string) =>
      api.post<EmailSendResult>("/api/admin/email/retry", { ids: [id] }),
    onSuccess: (result) => {
      invalidateMailbox();
      if (result.failed > 0) {
        toast({
          title: "Resend failed",
          description: result.results[0]?.error ?? "The email could not be resent.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Email resent successfully" });
    },
    onError: (err: Error) =>
      toast({
        title: err instanceof ApiClientError ? err.message : "Failed to resend email",
        variant: "destructive",
      }),
  });

  const sendMutation = useMutation({
    mutationFn: () => {
      const recipients = [
        ...new Set(
          form.to
            .split(/[,;\s]+/)
            .map((value) => value.trim())
            .filter(Boolean),
        ),
      ];
      return api.post<EmailSendResult>("/api/admin/email/send", {
        to: recipients,
        subject: form.subject.trim(),
        ...(form.asHtml ? { html: form.message } : { message: form.message }),
      });
    },
    onSuccess: (result) => {
      invalidateMailbox();
      if (result.failed === 0) {
        setComposeOpen(false);
        setForm({ to: "", subject: "", message: "", asHtml: false });
        setRecipientQuery("");
      }
      toast({
        title:
          result.failed > 0
            ? `${result.sent} of ${result.sent + result.failed} emails sent`
            : `Email sent to ${result.sent} recipient${result.sent === 1 ? "" : "s"}`,
        description:
          result.failed > 0
            ? "Failed recipients are listed in the Failed tab and can be resent."
            : undefined,
        variant: result.failed > 0 ? "destructive" : "default",
      });
    },
    onError: (err: Error) =>
      toast({
        title: err instanceof ApiClientError ? err.message : "Failed to send email",
        variant: "destructive",
      }),
  });

  const recipientCount = useMemo(
    () =>
      [
        ...new Set(
          form.to
            .split(/[,;\s]+/)
            .map((value) => value.trim())
            .filter(Boolean),
        ),
      ].length,
    [form.to],
  );

  const handleSend = () => {
    const recipients = form.to
      .split(/[,;\s]+/)
      .map((value) => value.trim())
      .filter(Boolean);

    if (recipients.length === 0) {
      toast({ title: "Add at least one recipient", variant: "destructive" });
      return;
    }
    const invalid = recipients.filter((email) => !EMAIL_PATTERN.test(email));
    if (invalid.length > 0) {
      toast({ title: `Invalid email address: ${invalid.join(", ")}`, variant: "destructive" });
      return;
    }
    if (!form.subject.trim()) {
      toast({ title: "Subject is required", variant: "destructive" });
      return;
    }
    if (!form.message.trim()) {
      toast({ title: "Email body is required", variant: "destructive" });
      return;
    }
    sendMutation.mutate();
  };

  const addRecipient = (email: string) => {
    const existing = form.to
      .split(/[,;\s]+/)
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
    if (existing.includes(email.toLowerCase())) return;
    setForm((prev) => ({
      ...prev,
      to: prev.to.trim() ? `${prev.to.replace(/[,\s]+$/, "")}, ${email}` : email,
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top duration-300">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Emails</h1>
          <p className="text-muted-foreground">
            Review delivered mail, resend failures and write to customers
          </p>
        </div>
        <Button
          onClick={() => setComposeOpen(true)}
          className="transition-all duration-200 hover:scale-105"
        >
          <Plus className="h-4 w-4 mr-2" />
          Compose
        </Button>
      </div>

      {providerStatus && !providerStatus.resendConfigured && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Resend is not configured</AlertTitle>
          <AlertDescription>
            Production delivery requires Resend. Configure <code className="font-mono text-xs">RESEND_API_KEY</code> and
            verify the Ratnavya sender domain and inboxes before sending.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Total Emails" value={stats.total} change={0} icon={Mail} />
        <StatCard title="Sent" value={stats.sent} change={0} icon={MailCheck} />
        <StatCard title="Failed" value={stats.failed} change={0} icon={MailX} />
        <StatCard title="Failed (24h)" value={stats.failedLast24h} change={0} icon={AlertTriangle} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={statusFilter}
          onValueChange={(value) => {
            setStatusFilter(value as "all" | "sent" | "failed");
            setPage(1);
          }}
        >
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="sent">Sent</TabsTrigger>
            <TabsTrigger value="failed">Failed</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search recipient, subject or error..."
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              className="pl-10"
            />
          </div>
          <Button
            variant="outline"
            size="icon"
            onClick={() => invalidateMailbox()}
            aria-label="Refresh mailbox"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {isError ? (
        <div className="p-6">
          <ErrorState
            title="Failed to load emails"
            message={
              error instanceof Error ? error.message : "Could not fetch the mailbox from the server."
            }
            onRetry={() => invalidateMailbox()}
          />
        </div>
      ) : isLoading ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-96 bg-muted rounded-lg" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border p-12 text-center">
          <Mail className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
          <p className="text-lg font-medium">No emails found</p>
          <p className="text-sm text-muted-foreground">
            {search
              ? "Try a different search term."
              : "Emails sent by the store and by admins appear here."}
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-border overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-500">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="font-semibold">Recipient</TableHead>
                <TableHead className="font-semibold">Subject</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">Provider</TableHead>
                <TableHead className="font-semibold">Attempts</TableHead>
                <TableHead className="font-semibold">Date</TableHead>
                <TableHead className="text-right font-semibold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((email: EmailLogEntry) => (
                <TableRow key={email._id}>
                  <TableCell className="font-medium">{email.to}</TableCell>
                  <TableCell className="max-w-[280px]">
                    <span className="block truncate">{email.subject}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {email.template ?? "custom"}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <Badge variant={email.status === "sent" ? "default" : "destructive"}>
                        {email.status}
                      </Badge>
                      {email.deliveryStatus && email.deliveryStatus !== "sent" && (
                        <span className="text-[11px] capitalize text-muted-foreground">
                          {email.deliveryStatus}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {email.provider ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{email.attempts}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                    {formatDate(email.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedId(email._id)}
                      >
                        <Eye className="h-3 w-3 mr-1" />
                        View
                      </Button>
                      {email.status === "failed" && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={retryMutation.isPending}
                          onClick={() => retryMutation.mutate(email._id)}
                        >
                          {retryMutation.isPending && retryMutation.variables === email._id ? (
                            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3 w-3 mr-1" />
                          )}
                          Resend
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t border-border p-3 text-sm text-muted-foreground">
            <span>
              Showing {items.length} of {data?.total ?? 0} emails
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

      <Drawer
        isOpen={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title="Email details"
        className="h-screen max-w-2xl"
      >
        {detailsLoading || !details ? (
          <div className="p-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : (
          <div className="flex h-full flex-col overflow-y-auto p-6">
            <div className="space-y-1">
              <p className="text-lg font-semibold">{details.subject}</p>
              <p className="text-sm text-muted-foreground">
                To {details.to} · {formatDate(details.createdAt)}
              </p>
              {details.fromEmail && (
                <p className="text-sm text-muted-foreground">From {details.fromEmail}</p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant={details.status === "sent" ? "default" : "destructive"}>
                {details.status}
              </Badge>
              <span className="rounded border border-border px-2 py-0.5 font-mono">
                {details.template ?? "custom"}
              </span>
              {details.provider && (
                <span className="rounded border border-border px-2 py-0.5">
                  via {details.provider}
                </span>
              )}
              <span>
                {details.attempts} attempt{details.attempts === 1 ? "" : "s"}
              </span>
              {details.sentAt && <span>sent {formatDate(details.sentAt)}</span>}
              {details.deliveryStatus && (
                <span className="rounded border border-border px-2 py-0.5 capitalize">
                  delivery: {details.deliveryStatus}
                </span>
              )}
              {details.adminEmail && <span>by {details.adminEmail}</span>}
            </div>

            {details.error && (
              <Alert className="mt-4" variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Last error</AlertTitle>
                <AlertDescription className="break-words">{details.error}</AlertDescription>
              </Alert>
            )}

            <div className="mt-4 flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={retryMutation.isPending}
                onClick={() => retryMutation.mutate(details._id)}
              >
                {retryMutation.isPending ? (
                  <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                ) : (
                  <RotateCcw className="h-3 w-3 mr-1" />
                )}
                {details.status === "failed" ? "Resend email" : "Send again"}
              </Button>
            </div>

            <div className="mt-4 flex-1 overflow-hidden rounded-lg border border-border bg-white">
              {details.html ? (
                <iframe
                  title="Email preview"
                  srcDoc={details.html}
                  sandbox=""
                  className="h-[420px] w-full"
                />
              ) : (
                <p className="p-6 text-sm text-muted-foreground">
                  No stored body for this email.
                </p>
              )}
            </div>
          </div>
        )}
      </Drawer>

      <Drawer
        isOpen={composeOpen}
        onClose={() => setComposeOpen(false)}
        title="Compose email"
        className="h-screen"
      >
        <form
          className="-m-6 h-full space-y-4 overflow-y-auto p-4 pb-6"
          onSubmit={(event) => {
            event.preventDefault();
            handleSend();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="email-to">Recipients</Label>
            <Textarea
              id="email-to"
              placeholder="customer@example.com, another@example.com"
              value={form.to}
              onChange={(event) => setForm({ ...form, to: event.target.value })}
              rows={2}
            />
            <p className="text-xs text-muted-foreground">
              {recipientCount > 0
                ? `${recipientCount} recipient${recipientCount === 1 ? "" : "s"} · comma separated`
                : "Separate multiple addresses with commas"}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="email-recipient-search" className="flex items-center gap-1.5">
              <UserPlus className="h-3.5 w-3.5" />
              Pick from users
            </Label>
            <Input
              id="email-recipient-search"
              placeholder="Search name or email..."
              value={recipientQuery}
              onChange={(event) => setRecipientQuery(event.target.value)}
            />
            {recipientMatches.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-border">
                {recipientMatches.map((user) => (
                  <button
                    key={user._id}
                    type="button"
                    onClick={() => addRecipient(user.email)}
                    className="flex w-full items-center justify-between gap-2 border-b border-border px-3 py-2 text-left text-sm last:border-0 hover:bg-muted"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{user.name ?? user.email}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {user.email}
                      </span>
                    </span>
                    <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="email-subject">Subject</Label>
            <Input
              id="email-subject"
              value={form.subject}
              onChange={(event) => setForm({ ...form, subject: event.target.value })}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email-body">Message</Label>
            <Textarea
              id="email-body"
              value={form.message}
              onChange={(event) => setForm({ ...form, message: event.target.value })}
              rows={10}
              placeholder={form.asHtml ? "<p>Your HTML here</p>" : "Write your message..."}
            />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="email-as-html"
              checked={form.asHtml}
              onCheckedChange={(checked) => setForm({ ...form, asHtml: checked === true })}
            />
            <Label htmlFor="email-as-html" className="text-sm font-normal">
              Treat message as HTML
            </Label>
          </div>

          {providerStatus && (
            <p className="text-xs text-muted-foreground">
              Admin email: {providerStatus.appName} &lt;{providerStatus.fromEmail}&gt; via{" "}
              {providerStatus.resendConfigured ? "Resend" : "development SMTP"}
              <br />Account: {providerStatus.accountsFromEmail} · Orders: {providerStatus.orderFromEmail}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={sendMutation.isPending}>
            {sendMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Send className="h-4 w-4 mr-2" />
                Send email
              </>
            )}
          </Button>
        </form>
      </Drawer>
    </div>
  );
}
