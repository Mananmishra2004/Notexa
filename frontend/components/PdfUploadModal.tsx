import { useRef, useState, type DragEvent } from 'react';
import { FileUp, X, FileText, Trash2 } from 'lucide-react';
import { pdfApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatBytes, getErrorMessage } from '../utils/format';
import type { PdfDocument } from '../types';

interface PdfUploadModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (pdfs: PdfDocument[]) => void;
}

export function PdfUploadModal({ open, onClose, onUploaded }: PdfUploadModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { showToast } = useToast();

  if (!open) return null;

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const valid = Array.from(incoming).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (valid.length < incoming.length) {
      showToast('Only PDF files (.pdf) are supported.', 'error');
    }
    setFiles((prev) => {
      const existingNames = new Set(prev.map((f) => `${f.name}_${f.size}`));
      const unique = valid.filter((f) => !existingNames.has(`${f.name}_${f.size}`));
      return [...prev, ...unique].slice(0, 10);
    });
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const handleUpload = async () => {
    if (files.length === 0) return;
    setUploading(true);
    try {
      const uploaded = await pdfApi.upload(files);
      showToast(
        `Uploaded ${uploaded.length} PDF ${uploaded.length === 1 ? 'document' : 'documents'}.`,
        'success'
      );
      setFiles([]);
      onUploaded(uploaded);
      onClose();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to upload PDF documents.'), 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Upload PDF Documents
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Select up to 10 PDF files (max 25 MB each).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragging
              ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/20'
              : 'border-slate-300 dark:border-slate-700 hover:border-indigo-500 dark:hover:border-indigo-500 bg-slate-50/50 dark:bg-slate-950/40'
          }`}
        >
          <FileUp className="h-8 w-8 text-indigo-600 dark:text-indigo-400" />
          <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
            Drop PDF files here, or click to browse
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Supports multi-file upload · Original PDFs are preserved cleanly
          </p>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
        </div>

        {files.length > 0 && (
          <ul className="mt-4 max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
            {files.map((file, idx) => (
              <li key={`${file.name}_${idx}`} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {file.name}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs text-slate-500 tabular-nums">{formatBytes(file.size)}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFiles((prev) => prev.filter((_, i) => i !== idx));
                    }}
                    aria-label={`Remove ${file.name}`}
                    className="text-slate-400 hover:text-red-600 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleUpload}
            disabled={uploading || files.length === 0}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {uploading ? 'Uploading...' : `Upload ${files.length > 0 ? `(${files.length})` : ''}`}
          </button>
        </div>
      </div>
    </div>
  );
}
