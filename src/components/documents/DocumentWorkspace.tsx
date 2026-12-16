import * as React from "react";
import {
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Pencil,
  Search,
  SlidersHorizontal,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useDocumentMutations, useDocuments } from "@/hooks/useDocuments";
import { canContribute, canManageProject } from "@/lib/permissions";
import { formatFileSize } from "@/lib/csv-export";
import { formatShortDate } from "@/lib/date-formatting";
import { validateUploadFile } from "@/lib/validators/task";
import { extractErrorMessage } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Alert, Skeleton } from "@/components/ui/feedback";
import type { DocumentCategory, DocumentRecord, Project } from "@/types/database";

const CATEGORIES: DocumentCategory[] = [
  "General",
  "Planning",
  "Event",
  "Finance",
  "Academic",
  "Design",
  "Report",
];

interface DocumentWorkspaceProps {
  projectId?: string;
  projects: Pick<Project, "id" | "name">[];
}

export function DocumentWorkspace({
  projectId,
  projects,
}: DocumentWorkspaceProps) {
  const { activeRole, user } = useAuth();
  const { toast } = useToast();
  const { data: documents = [], isLoading, error, refetch } = useDocuments(projectId);
  const { uploadDocument, getSignedUrl, renameDocument, deleteDocument } =
    useDocumentMutations();

  const [selectedProjectId, setSelectedProjectId] = React.useState(
    projectId ?? projects[0]?.id ?? ""
  );
  const [uploadCategory, setUploadCategory] =
    React.useState<DocumentCategory>("Planning");
  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all");
  const [projectFilter, setProjectFilter] = React.useState<string>("all");
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);
  const [draftCategory, setDraftCategory] = React.useState("all");
  const [draftProject, setDraftProject] = React.useState("all");

  const [previewDoc, setPreviewDoc] = React.useState<{
    doc: DocumentRecord;
    url: string;
  } | null>(null);
  const [renameTarget, setRenameTarget] = React.useState<DocumentRecord | null>(
    null
  );
  const [renameName, setRenameName] = React.useState("");
  const [renameCategory, setRenameCategory] =
    React.useState<DocumentCategory>("General");
  const [deleteTarget, setDeleteTarget] = React.useState<DocumentRecord | null>(
    null
  );

  React.useEffect(() => {
    if (projectId) {
      setSelectedProjectId(projectId);
    } else if (!selectedProjectId && projects[0]?.id) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projectId, projects, selectedProjectId]);

  const canContrib = canContribute(activeRole);

  const filteredDocs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (!projectId && projectFilter !== "all" && d.project_id !== projectFilter) {
        return false;
      }
      if (categoryFilter !== "all" && d.category !== categoryFilter) return false;
      if (
        q &&
        !d.name.toLowerCase().includes(q) &&
        !(d.project?.name ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [documents, search, categoryFilter, projectFilter, projectId]);

  const formatFileType = (mime: string, name: string) => {
    if (mime === "application/pdf") return "PDF";
    if (mime.includes("wordprocessingml")) return "DOCX";
    if (mime.includes("spreadsheetml")) return "XLSX";
    if (mime === "image/png") return "PNG";
    if (mime === "image/jpeg") return "JPG";
    const ext = name.split(".").pop()?.toUpperCase();
    return ext || "FILE";
  };

  const handleFileSelected = async (file?: File) => {
    if (!file) return;
    const targetProject = projectId ?? selectedProjectId;
    if (!targetProject) {
      toast({
        title: "Select a project",
        description: "Documents must be associated with an authorized project.",
        variant: "error",
      });
      return;
    }

    const validationErr = validateUploadFile(file);
    if (validationErr) {
      toast({
        title: "File rejected",
        description: validationErr,
        variant: "error",
      });
      return;
    }

    try {
      await uploadDocument.mutateAsync({
        file,
        projectId: targetProject,
        category: uploadCategory,
      });
      toast({ title: `"${file.name}" uploaded securely`, variant: "success" });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: extractErrorMessage(err, "Permission error."),
        variant: "error",
      });
    }
  };

  const handlePreview = async (doc: DocumentRecord) => {
    try {
      const url = await getSignedUrl(doc);
      setPreviewDoc({ doc, url });
    } catch (err) {
      toast({
        title: "Preview failed",
        description: extractErrorMessage(err, "Could not load signed URL."),
        variant: "error",
      });
    }
  };

  const handleDownload = async (doc: DocumentRecord) => {
    try {
      const url = await getSignedUrl(doc);
      const a = document.createElement("a");
      a.href = url;
      a.download = doc.name;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      toast({
        title: "Download failed",
        description: extractErrorMessage(err, "Could not generate signed URL."),
        variant: "error",
      });
    }
  };

  const fileIcon = (mime: string) => {
    if (mime.startsWith("image/")) {
      return <ImageIcon className="size-4 text-forest" aria-hidden="true" />;
    }
    if (mime.includes("spreadsheet")) {
      return <FileSpreadsheet className="size-4 text-forest-secondary" aria-hidden="true" />;
    }
    return <FileText className="size-4 text-forest" aria-hidden="true" />;
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Private Upload Panel */}
      {canContrib && (
        <div className="rounded-xl border border-line bg-white p-4 shadow-card">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            {!projectId && (
              <div className="flex flex-col gap-1.5 sm:w-64">
                <Label htmlFor="doc-proj-select">Project</Label>
                <Select
                  value={selectedProjectId}
                  onValueChange={setSelectedProjectId}
                >
                  <SelectTrigger id="doc-proj-select">
                    <SelectValue placeholder="Choose project" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex flex-col gap-1.5 sm:w-44">
              <Label htmlFor="doc-cat-select">Category</Label>
              <Select
                value={uploadCategory}
                onValueChange={(v) => setUploadCategory(v as DocumentCategory)}
              >
                <SelectTrigger id="doc-cat-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="flex-1">
              <label className="flex cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-forest/40 bg-ivory-soft/70 px-4 py-2.5 text-sm font-medium text-forest transition-colors hover:bg-ivory-soft">
                <UploadCloud className="size-4" aria-hidden="true" />
                <span>
                  {uploadDocument.isPending
                    ? "Uploading to private storage..."
                    : "Upload PDF, DOCX, XLSX, PNG, or JPG (max 10 MB)"}
                </span>
                <input
                  type="file"
                  accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg"
                  className="sr-only"
                  disabled={uploadDocument.isPending}
                  onChange={(e) => {
                    void handleFileSelected(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Search, Project & Category Filter */}
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-white p-3.5 shadow-card">
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
          <div className="flex items-center gap-2 md:flex-1">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search documents by name or project..."
                aria-label="Search documents"
                className="pl-9"
              />
            </div>

            {(() => {
              const activeCount =
                (!projectId && projectFilter !== "all" ? 1 : 0) +
                (categoryFilter !== "all" ? 1 : 0);
              return (
                <Button
                  type="button"
                  variant={mobileFiltersOpen || activeCount > 0 ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => {
                    setDraftCategory(categoryFilter);
                    setDraftProject(projectFilter);
                    setMobileFiltersOpen((v) => !v);
                  }}
                  aria-expanded={mobileFiltersOpen}
                  className="h-10 shrink-0 gap-1.5 md:hidden"
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  <span>Filter</span>
                  {activeCount > 0 && (
                    <span className="inline-flex size-4 items-center justify-center rounded-full bg-forest text-[10px] font-bold text-ivory">
                      {activeCount}
                    </span>
                  )}
                </Button>
              );
            })()}
          </div>

          <div className="hidden items-center gap-2 md:flex">
            {!projectId && (
              <Select value={projectFilter} onValueChange={setProjectFilter}>
                <SelectTrigger className="w-48" aria-label="Filter documents by project">
                  <SelectValue placeholder="All Projects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All Projects</SelectItem>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-44" aria-label="Filter documents by category">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All Categories</SelectItem>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>

        {mobileFiltersOpen && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-ivory-soft/50 p-3 md:hidden">
            <div className="grid gap-2">
              {!projectId && (
                <Select value={draftProject} onValueChange={setDraftProject}>
                  <SelectTrigger className="w-full" aria-label="Mobile filter documents by project">
                    <SelectValue placeholder="All Projects" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="all">All Projects</SelectItem>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
              <Select value={draftCategory} onValueChange={setDraftCategory}>
                <SelectTrigger className="w-full" aria-label="Mobile filter documents by category">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All Categories</SelectItem>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-line pt-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setDraftProject("all");
                  setDraftCategory("all");
                  setProjectFilter("all");
                  setCategoryFilter("all");
                  setMobileFiltersOpen(false);
                }}
              >
                Clear Filters
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setProjectFilter(draftProject);
                  setCategoryFilter(draftCategory);
                  setMobileFiltersOpen(false);
                }}
              >
                Apply
              </Button>
            </div>
          </div>
        )}
      </div>

      {error && (
        <Alert variant="error" className="justify-between">
          <span>{error instanceof Error ? error.message : "Failed to load documents."}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </Alert>
      )}

      {isLoading && documents.length === 0 ? (
        <Skeleton className="h-56 rounded-xl" />
      ) : filteredDocs.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-5" />}
          title="No documents found"
          description="Upload project files to store them securely for authorized members of your company."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-white shadow-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-ivory-soft/70 text-xs font-semibold text-ink-secondary">
              <tr>
                <th className="px-4 py-3">Document</th>
                {!projectId && <th className="px-4 py-3">Project</th>}
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">Uploaded By</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredDocs.map((doc) => {
                const canModify =
                  (doc.uploaded_by === user?.id && canContrib) ||
                  canManageProject(activeRole, null, user?.id);
                return (
                  <tr key={doc.id} className="hover:bg-ivory-soft/35">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {fileIcon(doc.mime_type)}
                        <span className="font-medium text-ink">{doc.name}</span>
                      </div>
                    </td>
                    {!projectId && (
                      <td className="px-4 py-3 text-xs text-ink-secondary">
                        {doc.project?.name ?? "Project"}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <Badge variant="outline">{formatFileType(doc.mime_type, doc.name)}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="neutral">{doc.category}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-secondary">
                      {formatFileSize(doc.file_size_bytes)}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-secondary">
                      {doc.uploader?.full_name ?? "Member"}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-secondary">
                      {formatShortDate(doc.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Preview ${doc.name}`}
                          onClick={() => void handlePreview(doc)}
                        >
                          <Eye className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Download ${doc.name}`}
                          onClick={() => void handleDownload(doc)}
                        >
                          <Download className="size-4" />
                        </Button>
                        {canModify && (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Rename ${doc.name}`}
                              onClick={() => {
                                setRenameTarget(doc);
                                setRenameName(doc.name);
                                setRenameCategory(doc.category);
                              }}
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Delete ${doc.name}`}
                              className="text-status-overdueInk hover:bg-status-overdueBg"
                              onClick={() => setDeleteTarget(doc)}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Preview Dialog */}
      <Dialog open={Boolean(previewDoc)} onOpenChange={() => setPreviewDoc(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{previewDoc?.doc.name}</DialogTitle>
            <DialogDescription>
              Authorized signed-URL preview • {previewDoc?.doc.category}
            </DialogDescription>
          </DialogHeader>
          {previewDoc && (
            <div className="flex flex-col items-center justify-center rounded-xl border border-line bg-ivory-soft/50 p-4">
              {previewDoc.doc.mime_type.startsWith("image/") ? (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.doc.name}
                  className="max-h-[60vh] rounded-lg object-contain"
                />
              ) : previewDoc.doc.mime_type === "application/pdf" ? (
                <iframe
                  title={previewDoc.doc.name}
                  src={previewDoc.url}
                  className="h-[60vh] w-full rounded-lg bg-white"
                />
              ) : (
                <div className="py-10 text-center text-sm text-ink-secondary">
                  Inline browser preview is available for images and PDFs. Use Download to open this file locally.
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            {previewDoc && (
              <Button
                type="button"
                onClick={() => void handleDownload(previewDoc.doc)}
              >
                <Download className="size-4" />
                Download file
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename Metadata Dialog */}
      <Dialog open={Boolean(renameTarget)} onOpenChange={() => setRenameTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit document metadata</DialogTitle>
            <DialogDescription>
              Rename display title or update document category.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!renameTarget || !renameName.trim()) return;
              try {
                await renameDocument.mutateAsync({
                  id: renameTarget.id,
                  name: renameName.trim(),
                  category: renameCategory,
                });
                toast({ title: "Document updated", variant: "success" });
                setRenameTarget(null);
              } catch (err) {
                toast({
                  title: "Rename failed",
                  description: extractErrorMessage(err, "Could not rename document."),
                  variant: "error",
                });
              }
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rename-doc-name">Document name</Label>
              <Input
                id="rename-doc-name"
                value={renameName}
                onChange={(e) => setRenameName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rename-doc-cat">Category</Label>
              <Select
                value={renameCategory}
                onValueChange={(v) => setRenameCategory(v as DocumentCategory)}
              >
                <SelectTrigger id="rename-doc-cat">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRenameTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={renameDocument.isPending}>
                Save changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete document?"
        description={`This will remove "${deleteTarget?.name ?? ""}" from private storage permanently.`}
        confirmLabel="Delete document"
        destructive
        isLoading={deleteDocument.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteDocument.mutateAsync(deleteTarget);
            toast({ title: "Document deleted", variant: "success" });
            setDeleteTarget(null);
          } catch (err) {
            toast({
              title: "Delete failed",
              description: extractErrorMessage(err, "Unauthorized"),
              variant: "error",
            });
          }
        }}
      />
    </div>
  );
}
