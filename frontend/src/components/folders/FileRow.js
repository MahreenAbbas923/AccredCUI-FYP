"use client";

import { useState } from "react";
import { apiRequest } from "../../lib/api";
import { formatDateTime } from "../../lib/format";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { formatSize } from "./FolderParts";

async function fileUrl(fileId, disposition) {
  const { url } = await apiRequest(`/files/${fileId}/url?disposition=${disposition}`);
  return url;
}

export function FileRow({ label, detail, file, canEdit, onUpload, onDelete, onError }) {
  const [busy, setBusy] = useState(false);

  async function preview() {
    const tab = window.open("about:blank", "_blank");
    setBusy(true);
    try {
      const url = await fileUrl(file.id, "inline");
      if (tab) tab.location.href = url;
      else window.location.assign(url);
    } catch (error) {
      tab?.close();
      onError(error);
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setBusy(true);
    try {
      window.location.assign(await fileUrl(file.id, "attachment"));
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2 sm:flex-nowrap">
      <div className="flex min-w-48 flex-1 items-center sm:min-w-0 gap-2.5">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${file ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-400"}`}>
          <Icon name={file ? "check" : "file"} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium leading-[18px] text-slate-800">
            {label}
            {detail && <span className="ml-2 text-xs font-normal text-slate-500">{detail}</span>}
          </p>
          <p className="break-words text-[11px] leading-[14px] text-slate-500">
            {file ? `${file.name} · ${formatSize(file.sizeBytes)} · ${formatDateTime(file.uploadedAt)}` : "Not uploaded"}
          </p>
        </div>
      </div>
      <div className={`flex flex-wrap gap-1 sm:shrink-0 ${file ? "max-sm:[&_button]:px-2 max-2xl:[&_svg]:hidden" : ""}`}>
        {file && (
          <>
            <Button size="sm" variant="secondary" icon="eye" disabled={busy} onClick={preview}>
              Preview
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={download}>
              Download
            </Button>
          </>
        )}
        {canEdit && onUpload && (
          <Button size="sm" variant={file ? "secondary" : "primary"} icon={file ? "swap" : "plus"} onClick={onUpload}>
            {file ? "Replace" : "Upload"}
          </Button>
        )}
        {canEdit && file && onDelete && (
          <Button size="sm" variant="dangerOutline" onClick={onDelete}>
            Delete
          </Button>
        )}
      </div>
    </div>
  );
}
