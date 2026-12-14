"use client"

import { useState, useEffect, useRef } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { api, ApiClientError } from "@/lib/api"
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
  SheetClose,
} from "@/components/ui/sheet"
import { Plus, Save, Loader2, Monitor, LayoutGrid } from "lucide-react"

import type { HomeSection, SectionConfig } from "./types"
import { SECTION_TYPES, getTypeMeta } from "./constants"
import { UnsavedIndicator } from "./components/SortableSection"
import SortableSection from "./components/SortableSection"
import SectionConfigForm from "./components/SectionConfigForm"
import { PreviewDialog } from "./components/Preview"
import { ErrorState } from "@/components/ui/error-state"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { invalidateCache } from "@/lib/invalidate-cache"
import { normalizeHomeSection } from "@homepage"

const STORAGE_KEY = "home-page-draft"

interface HomePageData {
  _id: string
  sections: HomeSection[]
  version: number
  revisions?: { version: number; savedAt: string; sections: HomeSection[] }[]
}

interface Draft {
  sections: HomeSection[]
  pageId?: string
  baseVersion?: number
  savedAt?: string
}

function saveDraft(draft: Draft): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
  } catch { /* Keep editing when local storage is full. */ }
}

function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw)
    const draft: Draft = Array.isArray(value) ? { sections: value } : value
    return Array.isArray(draft?.sections) && draft.sections.every((section) => section && typeof section.type === "string") ? draft : null
  } catch {
    return null
  }
}

function editableSections(sections: HomeSection[]): HomeSection[] {
  return [...sections].sort((a, b) => a.order - b.order).map((section, order) => ({
    ...section, ...normalizeHomeSection(section.type, section.config), order,
  }))
}

function clearDraft(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch { /* ignore */ }
}

function generateObjectId(): string {
  return `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function fetchSections(): Promise<HomePageData> {
  return api.get<HomePageData>("/api/admin/home-page")
}

function saveSections(input: { sections: HomeSection[]; version: number }) {
  return api.put<HomePageData>("/api/admin/home-page", input)
}

export default function HomePagePage() {
  const [sections, setSections] = useState<HomeSection[]>([])
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [addDialogOpen, setAddDialogOpen] = useState(false)
  const [editingSection, setEditingSection] = useState<HomeSection | null>(null)
  const [editType, setEditType] = useState<string>("banner-section")
  const [editConfig, setEditConfig] = useState<SectionConfig>({})
  const [addType, setAddType] = useState<string>("category-section")
  const [addConfig, setAddConfig] = useState<SectionConfig>({})
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "tablet" | "mobile">("desktop")
  const [hasUnsaved, setHasUnsaved] = useState(false)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const [showAutoSaved, setShowAutoSaved] = useState(false)
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const initialized = useRef(false)
  const [baseVersion, setBaseVersion] = useState(0)
  const pageId = useRef("")
  const [recoveryDraft, setRecoveryDraft] = useState<Draft | null>(null)
  const [revisionToRestore, setRevisionToRestore] = useState("")
  const [conflict, setConflict] = useState(false)

  // ── React Query ──
  const { data: pageData, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["home-page-sections"],
    queryFn: fetchSections,
    refetchOnWindowFocus: false,
    staleTime: 0,
  })

  useEffect(() => {
    if (!pageData || isFetching || initialized.current) return
    initialized.current = true
    setBaseVersion(pageData.version)
    pageId.current = pageData._id
    setSections(editableSections(pageData.sections))
    setRecoveryDraft(loadDraft())
  }, [pageData, isFetching])

  const saveMutation = useMutation({
    mutationFn: saveSections,
    onSuccess: (saved) => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      clearDraft()
      setRecoveryDraft(null)
      setBaseVersion(saved.version)
      pageId.current = saved._id
      setSections(editableSections(saved.sections))
      setHasUnsaved(false)
      setConflict(false)
      queryClient.setQueryData(["home-page-sections"], saved)
      void invalidateCache(["homepage"])
      toast({ title: "Home page saved successfully!" })
      void queryClient.invalidateQueries({ queryKey: ["home-page-sections"] })
    },
    onError: (error: Error) => {
      if (error instanceof ApiClientError && error.status === 409) setConflict(true)
      toast({ title: error instanceof ApiClientError ? error.message : "Request failed", variant: "destructive" })
    },
    onSettled: () => setSaving(false),
  })

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!hasUnsaved) return
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      saveDraft({ sections, pageId: pageId.current, baseVersion: baseVersion, savedAt: new Date().toISOString() })
      // Flash auto-saved indicator
      setShowAutoSaved(true)
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
      autoSaveTimerRef.current = setTimeout(() => setShowAutoSaved(false), 1500)
    }, 500)
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
    }
  }, [sections, hasUnsaved, baseVersion])

  // ── Warn on page leave when there are unsaved changes ──
  useEffect(() => {
    if (!hasUnsaved) return
    const handler = (e: BeforeUnloadEvent) => {
      saveDraft({ sections, pageId: pageId.current, baseVersion: baseVersion, savedAt: new Date().toISOString() })
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", handler)
    return () => window.removeEventListener("beforeunload", handler)
  }, [hasUnsaved, sections, baseVersion])

  // Select menus, popovers and item pickers render in a portal outside the
  // sheet. Radix treats those clicks and focus moves as "outside", which used
  // to close the side panel while the admin picked an option. Keep the panel
  // open for anything that comes from a popper layer.
  const keepSheetForPoppers = (event: { target: EventTarget | null; preventDefault: () => void }) => {
    const node = event.target as HTMLElement | null
    const insidePopper = node?.closest?.(
      "[data-radix-popper-content-wrapper], [role=listbox], [data-radix-select-content], [data-radix-menu-content]",
    )
    if (insidePopper) event.preventDefault()
  };

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const withDraft = (fn: (prev: HomeSection[]) => HomeSection[]) => {
    setSections((prev) => fn(prev).map((section, order) => ({ ...section, order })))
    setHasUnsaved(true)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    withDraft((prev) => {
      const oldIdx = prev.findIndex((s) => s._id === active.id);
      const newIdx = prev.findIndex((s) => s._id === over.id);
      if (oldIdx === -1 || newIdx === -1) return prev;
      return arrayMove(prev, oldIdx, newIdx);
    })
  };

  const handleToggle = (section: HomeSection) => {
    withDraft((prev) => prev.map((s) =>
      s._id === section._id ? { ...s, config: { ...(s.config || ({} as SectionConfig)), hidden: !(s.config?.hidden ?? false) } } : s
    ))
  };

  const handleEdit = (section: HomeSection) => {
    setEditingSection(section);
    setEditType(section.type);
    setEditConfig({ ...section.config });
    setEditDialogOpen(true);
  };

  const handleSaveEdit = () => {
    withDraft((prev) => prev.map((s) =>
      s._id === editingSection!._id ? { ...s, type: editType, config: editConfig } : s
    ))
    setEditDialogOpen(false);
    setEditingSection(null);
    toast({ title: "Section updated locally. Don't forget to save all changes." });
  };

  const handleAddSection = () => {
    const meta = getTypeMeta(addType);
    const maxOrder = sections.length > 0 ? Math.max(...sections.map((s) => s.order)) : -1
    const newSection: HomeSection = { _id: generateObjectId(), type: addType, config: { ...meta.defaults.config, ...addConfig }, order: maxOrder + 1 };
    withDraft((prev) => [...prev, newSection])
    setAddDialogOpen(false);
    setAddType("category-section");
    setAddConfig({});
  };

  const handleDelete = (id: string) => {
    setDeleteConfirmId(null)
    withDraft((prev) => prev.filter((s) => s._id !== id))
  };

  const handleSaveAll = async () => {
    const cfg = (s: HomeSection) => (s.config ?? {}) as SectionConfig

    const emptyBanners = sections.filter((s) => s.type === "banner-section" && cfg(s).mode === "single" && !cfg(s).selectedBannerIds?.length && !cfg(s).image)
    const emptyCategoryGrids = sections.filter((s) => s.type === "category-section" && cfg(s).source === "custom" && !cfg(s).categoryItems?.length)
    const emptyProductSources = sections.filter((s) => s.type === "product-section" && (
      ((cfg(s).source === "category" || cfg(s).source === "subcategory") && !cfg(s).categorySlug?.trim()) ||
      (cfg(s).source === "search" && !cfg(s).searchTerms?.trim())
    ))
    const emptyPromoBanners = sections.filter((s) => s.type === "promo-banner" && !cfg(s).selectedBannerId && !cfg(s).bannerImage)
    const emptyVideos = sections.filter((s) => s.type === "video" && !cfg(s).videoUrl)
    const emptyBentoGrids = sections.filter(
      (s) => s.type === "bento-grid" && (!cfg(s).cells?.length || (cfg(s).cells ?? []).some((c) => !c.image)),
    )
    const emptyShopByPrice = sections.filter(
      (s) => s.type === "shop-by-price" && (!Array.isArray(cfg(s).ranges) || (cfg(s).ranges as unknown[]).length === 0 || (cfg(s).ranges as { label?: string }[]).some((r) => !r.label?.trim())),
    )

    const issues: { type: string; count: number; label: string }[] = []
    if (emptyBanners.length) issues.push({ type: "banner", count: emptyBanners.length, label: "banner" })
    if (emptyCategoryGrids.length) issues.push({ type: "category-grid", count: emptyCategoryGrids.length, label: "category cards" })
    if (emptyProductSources.length) issues.push({ type: "product-section", count: emptyProductSources.length, label: "product source" })
    if (emptyPromoBanners.length) issues.push({ type: "promo-banner", count: emptyPromoBanners.length, label: "promo banner" })
    if (emptyVideos.length) issues.push({ type: "video", count: emptyVideos.length, label: "video" })
    if (emptyBentoGrids.length) issues.push({ type: "bento-grid", count: emptyBentoGrids.length, label: "bento grid" })
    if (emptyShopByPrice.length) issues.push({ type: "shop-by-price", count: emptyShopByPrice.length, label: "shop by price" })

    if (issues.length > 0) {
      const details = issues.map((i) => `${i.count} ${i.label}(s)`).join(", ")
      toast({
        title: "Cannot save — incomplete sections",
        description: `${issues.length} section type(s) missing required fields: ${details}. Edit them to fill in the missing data.`,
        variant: "destructive",
      })
      return
    }

    setSaving(true)
    const ordered = sections.map((s, i) => ({ ...s, order: i }))
    saveMutation.mutate({ sections: ordered, version: baseVersion })
  };

  if (isLoading) {
    return (
      <div className="p-6 space-y-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-48 bg-muted rounded" />
          <div className="space-y-2">{[1, 2, 3].map((i) => (<div key={i} className="h-16 bg-muted rounded-lg" />))}</div>
        </div>
      </div>
    );
  }

  if (isError && !pageData) {
    return (
      <div className="p-6 space-y-6">
        <ErrorState
          title="Failed to load home page sections"
          message={error instanceof Error ? error.message : "Could not fetch sections from the server. Check your connection and try again."}
          onRetry={() => refetch()}
        />
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6" inert={saving || undefined}>
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Home Page Sections</h1>
          <p className="text-muted-foreground mt-1">Drag to reorder sections. Click Save All to persist changes.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => { setAddConfig(structuredClone(getTypeMeta(addType).defaults.config)); setAddDialogOpen(true) }} variant="outline"><Plus className="h-4 w-4 mr-2" />Add Section</Button>
          <Button variant="secondary" onClick={() => setPreviewOpen(true)}><Monitor className="h-4 w-4 mr-2" />Preview</Button>
          <Button variant="outline" disabled={refreshing} onClick={async () => {
            setRefreshing(true)
            try {
              const result = await invalidateCache(["homepage"])
              if (result.success) toast({ title: "Storefront refreshed" })
            } finally { setRefreshing(false) }
          }}>{refreshing ? "Refreshing…" : "Refresh storefront"}</Button>
          <Button onClick={handleSaveAll} disabled={saving || saveMutation.isPending || !baseVersion || conflict}>
            {saving || saveMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
            Save All
          </Button>
        </div>
      </div>

      {recoveryDraft && (
        <div className="rounded-lg border p-4 space-y-2" role="status">
          <p className="text-sm">An unpublished draft is available on this device{recoveryDraft.savedAt ? ` from ${new Date(recoveryDraft.savedAt).toLocaleString()}` : ""}.
            {recoveryDraft.baseVersion !== baseVersion ? " It was based on an older or unknown saved layout." : ""}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => {
              withDraft(() => editableSections(recoveryDraft.sections))
              setRecoveryDraft(null)
            }}>Restore draft for review</Button>
            <Button variant="ghost" onClick={() => { clearDraft(); setRecoveryDraft(null) }}>Discard draft</Button>
          </div>
        </div>
      )}

      {conflict && (
        <div className="rounded-lg border border-destructive p-4 space-y-2" role="alert">
          <p className="text-sm">A newer layout is published. Your edits are saved on this device. Load the latest version before making more changes.</p>
          <Button variant="outline" onClick={async () => {
            const latest = await refetch()
            if (!latest.data || latest.isError) return
            saveDraft({ sections, pageId: pageId.current, baseVersion: baseVersion, savedAt: new Date().toISOString() })
            setRecoveryDraft(loadDraft())
            setBaseVersion(latest.data.version)
            setSections(editableSections(latest.data.sections))
            setHasUnsaved(false)
            setConflict(false)
          }}>Load latest saved layout</Button>
        </div>
      )}

      {!!pageData?.revisions?.length && (
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="saved-home-layout">Previous saved layouts</Label>
          <select id="saved-home-layout" className="rounded-md border bg-background p-2 text-sm" value={revisionToRestore} onChange={(event) => setRevisionToRestore(event.target.value)}>
            <option value="">Choose a saved version</option>
            {[...pageData.revisions].reverse().map((revision) => (
              <option key={revision.version} value={revision.version}>Version {revision.version} / {new Date(revision.savedAt).toLocaleString()}</option>
            ))}
          </select>
          <Button variant="outline" disabled={!revisionToRestore || conflict} onClick={() => {
            const revision = pageData.revisions?.find((item) => String(item.version) === revisionToRestore)
            if (!revision) return
            withDraft(() => editableSections(revision.sections))
            toast({ title: "Previous layout loaded for review. Save All to publish it." })
          }}>Load for review</Button>
        </div>
      )}

      <div className="flex items-center gap-3 flex-wrap">
        <UnsavedIndicator hasUnsaved={hasUnsaved} />
        {showAutoSaved && (
          <div className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-full px-3 py-1.5 inline-flex items-center gap-1.5 animate-in fade-in slide-in-from-top-1 duration-300 shadow-sm">
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            Draft saved on this device
          </div>
        )}
      </div>

      {sections.length > 0 ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={sections.map((s) => s._id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
              {sections.map((section) => (
                <SortableSection key={section._id} section={section} index={sections.findIndex((s) => s._id === section._id)} onEdit={handleEdit} onToggle={handleToggle} onDelete={(id) => setDeleteConfirmId(id)} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      ) : (
        <div className="text-center py-16 text-muted-foreground">
          <LayoutGrid className="h-12 w-12 mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium">No sections yet</p>
          <p className="text-sm mt-1">Click Add Section to start building your home page.</p>
        </div>
      )}

      {/* Edit Sheet */}
      <Sheet open={editDialogOpen && !!editingSection} onOpenChange={(open) => { if (!open) { setEditDialogOpen(false); setEditingSection(null); } }} modal={false}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-lg md:max-w-xl lg:max-w-2xl"
          onPointerDownOutside={keepSheetForPoppers}
          onFocusOutside={keepSheetForPoppers}
          onInteractOutside={keepSheetForPoppers}
        >
          <SheetHeader><SheetTitle>Edit Section</SheetTitle></SheetHeader>
          <div className="flex-1 overflow-y-auto px-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Section Type</Label>
                <Select value={editType} onValueChange={(type) => {
                  setEditType(type)
                  setEditConfig(structuredClone(getTypeMeta(type).defaults.config))
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{SECTION_TYPES.map((t) => (<SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>))}</SelectContent>
                </Select>
              </div>
              <div className="border-t pt-4">
                <Label className="mb-3 block">Configuration</Label>
                <SectionConfigForm type={editType} config={editConfig} onChange={setEditConfig} />
              </div>
            </div>
          </div>
          <SheetFooter className="flex-row justify-end gap-2">
            <SheetClose asChild><Button variant="outline">Cancel</Button></SheetClose>
            <Button onClick={handleSaveEdit}>Save Changes</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <PreviewDialog open={previewOpen} onClose={() => setPreviewOpen(false)} sections={sections} device={previewDevice} onDeviceChange={setPreviewDevice} />

      {/* Add Section Sheet */}
      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteConfirmId} onOpenChange={(open) => { if (!open) setDeleteConfirmId(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete section?</AlertDialogTitle>
            <AlertDialogDescription>
              This section will be removed from the home page. You can undo this by closing without saving,
              but once you click <strong>Save All</strong> the deletion is permanent.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => handleDelete(deleteConfirmId!)} className="bg-destructive hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Sheet open={addDialogOpen} onOpenChange={(open) => { if (!open) { setAddDialogOpen(false); setAddType("category-section"); setAddConfig({}); } }} modal={false}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-lg md:max-w-xl lg:max-w-2xl"
          onPointerDownOutside={keepSheetForPoppers}
          onFocusOutside={keepSheetForPoppers}
          onInteractOutside={keepSheetForPoppers}
        >
          <SheetHeader><SheetTitle>Add Section</SheetTitle></SheetHeader>
          <div className="flex-1 overflow-y-auto px-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Section Type</Label>
                <Select value={addType} onValueChange={(type) => {
                  setAddType(type)
                  setAddConfig(structuredClone(getTypeMeta(type).defaults.config))
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{SECTION_TYPES.map((t) => (<SelectItem key={t.value} value={t.value}><span className="flex items-center gap-2"><t.icon className="h-4 w-4" />{t.label}</span></SelectItem>))}</SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">{getTypeMeta(addType).description}</p>
              </div>
              <div className="border-t pt-4">
                <Label className="mb-3 block">Configuration</Label>
                <SectionConfigForm type={addType} config={addConfig} onChange={setAddConfig} />
              </div>
            </div>
          </div>
          <SheetFooter className="flex-row justify-end gap-2">
            <SheetClose asChild><Button variant="outline">Cancel</Button></SheetClose>
            <Button onClick={handleAddSection}>Add Section</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
