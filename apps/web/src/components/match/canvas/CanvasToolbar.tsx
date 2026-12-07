"use client";

import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Loader2,
  Maximize,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Redo2,
  Rows3,
  Undo2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SaveStatus } from "./use-match-board";
import { MAX_ZOOM, MIN_ZOOM } from "./use-canvas-viewport";

interface CanvasToolbarProps {
  holidayName: string;
  backHref: string;
  exitHref: string;
  trayOpen: boolean;
  onToggleTray: () => void;
  saveStatus: SaveStatus;
  onRetrySave: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFit: () => void;
  canAddSection: boolean;
  onAddSection: () => void;
}

function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  if (status === "idle") return null;
  if (status === "error") {
    return (
      <button
        type="button"
        onClick={onRetry}
        className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-red-700 outline-none hover:bg-red-500/10 focus-visible:ring-2 focus-visible:ring-ring dark:text-red-400"
      >
        <AlertCircle aria-hidden className="size-4" />
        Not saved. Try again
      </button>
    );
  }
  return (
    <span role="status" className="flex items-center gap-1.5 px-2 text-sm text-muted-foreground">
      {status === "saving" ? (
        <Loader2 aria-hidden className="size-4 animate-spin" />
      ) : (
        <Check aria-hidden className="size-4" />
      )}
      <span className="hidden sm:inline">{status === "saving" ? "Saving" : "Saved"}</span>
    </span>
  );
}

const divider = <span aria-hidden className="mx-1 hidden h-5 w-px bg-border sm:block" />;

export function CanvasToolbar({
  holidayName,
  backHref,
  exitHref,
  trayOpen,
  onToggleTray,
  saveStatus,
  onRetrySave,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoom,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFit,
  canAddSection,
  onAddSection,
}: CanvasToolbarProps) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border bg-card px-2">
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onToggleTray}
        aria-pressed={trayOpen}
        aria-label={trayOpen ? "Hide the gift tray" : "Show the gift tray"}
        title={trayOpen ? "Hide the gift tray" : "Show the gift tray"}
      >
        {trayOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
      </Button>
      <Link
        href={backHref}
        className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden className="size-4 shrink-0" />
        <span className="truncate">{holidayName}</span>
      </Link>
      <h1 className="hidden truncate text-sm! font-semibold text-foreground md:block">Matching canvas</h1>

      <div className="flex-1" />

      <SaveIndicator status={saveStatus} onRetry={onRetrySave} />
      {divider}
      <Button variant="ghost" size="icon-sm" onClick={onUndo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl/⌘ Z)">
        <Undo2 />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onRedo}
        disabled={!canRedo}
        aria-label="Redo"
        title="Redo (Ctrl/⌘ Shift Z)"
      >
        <Redo2 />
      </Button>
      {divider}
      <div className="hidden items-center sm:flex" role="group" aria-label="Zoom">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onZoomOut}
          disabled={zoom <= MIN_ZOOM}
          aria-label="Zoom out"
          title="Zoom out"
        >
          <Minus />
        </Button>
        <button
          type="button"
          onClick={onResetZoom}
          aria-label={`Zoom ${Math.round(zoom * 100)}%. Reset to 100%`}
          title="Reset to 100%"
          className="w-12 rounded-md py-1 text-center text-sm tabular-nums text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          {Math.round(zoom * 100)}%
        </button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onZoomIn}
          disabled={zoom >= MAX_ZOOM}
          aria-label="Zoom in"
          title="Zoom in"
        >
          <Plus />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={onFit} aria-label="Fit the board on screen" title="Fit the board on screen">
          <Maximize />
        </Button>
      </div>
      {divider}
      <Button
        variant="ghost"
        size="sm"
        onClick={onAddSection}
        disabled={!canAddSection}
        title="Add a titled divider under the last gift, like From Nana"
      >
        <Rows3 />
        <span className="hidden lg:inline">Add section</span>
      </Button>
      <Button variant="outline" size="sm" asChild>
        <Link href={exitHref}>
          <X />
          <span className="hidden sm:inline">Exit canvas</span>
        </Link>
      </Button>
    </header>
  );
}
