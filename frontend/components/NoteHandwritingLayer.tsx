import { useEffect, useRef, useState } from 'react';
import Konva from 'konva';
import type { NoteShape, NoteStroke } from '../types';

export type NoteDrawTool =
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'rectangle'
  | 'circle'
  | 'arrow'
  | 'line'
  | 'sticky'
  | 'eraser';

interface NoteHandwritingLayerProps {
  active: boolean;
  tool: NoteDrawTool;
  color: string;
  fillColor: string;
  thickness: number;
  strokes: NoteStroke[];
  shapes: NoteShape[];
  width: number;
  height: number;
  onAddStroke: (stroke: NoteStroke) => void;
  onDeleteStroke: (id: string) => void;
  onAddShape: (shape: NoteShape) => void;
  onUpdateShape: (shape: NoteShape) => void;
  onDeleteShape: (id: string) => void;
}

interface StickyDraft {
  id?: string;
  x: number;
  y: number;
  text: string;
  fillColor: string;
  color: string;
}

export function NoteHandwritingLayer({
  active,
  tool,
  color,
  fillColor,
  thickness,
  strokes,
  shapes,
  width,
  height,
  onAddStroke,
  onDeleteStroke,
  onAddShape,
  onUpdateShape,
  onDeleteShape,
}: NoteHandwritingLayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const layerRef = useRef<Konva.Layer | null>(null);
  const [stickyDraft, setStickyDraft] = useState<StickyDraft | null>(null);

  const propsRef = useRef({
    active,
    tool,
    color,
    fillColor,
    thickness,
    shapes,
    onAddStroke,
    onDeleteStroke,
    onAddShape,
    onUpdateShape,
    onDeleteShape,
  });
  propsRef.current = {
    active,
    tool,
    color,
    fillColor,
    thickness,
    shapes,
    onAddStroke,
    onDeleteStroke,
    onAddShape,
    onUpdateShape,
    onDeleteShape,
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const stage = new Konva.Stage({
      container,
      width: Math.max(1, width),
      height: Math.max(1, height),
    });
    const layer = new Konva.Layer();
    stage.add(layer);
    stageRef.current = stage;
    layerRef.current = layer;

    let drawing = false;
    let erasing = false;
    let isMultiTouch = false;
    let draftNode: Konva.Shape | null = null;
    let startPos: { x: number; y: number } | null = null;
    let points: number[] = [];

    const cancelActiveGesture = () => {
      drawing = false;
      erasing = false;
      startPos = null;
      points = [];
      if (draftNode) {
        draftNode.destroy();
        draftNode = null;
        layer.batchDraw();
      }
    };

    const onContainerTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length >= 2) {
        isMultiTouch = true;
        cancelActiveGesture();
      } else {
        isMultiTouch = false;
      }
    };
    const onContainerTouchEnd = (ev: TouchEvent) => {
      if (ev.touches.length === 0) {
        isMultiTouch = false;
      }
    };
    const stageContent = stage.content;
    stageContent.addEventListener('touchstart', onContainerTouchStart, { passive: true, capture: true });
    stageContent.addEventListener('touchend', onContainerTouchEnd, { passive: true, capture: true });
    stageContent.addEventListener('touchcancel', onContainerTouchEnd, { passive: true, capture: true });

    const eraseAt = (pos: { x: number; y: number }) => {
      const hit = stage.getIntersection(pos);
      if (!hit) return;
      const target = hit.getParent()?.name() === 'note-shape-group' ? hit.getParent()! : hit;
      if (target.name() === 'note-stroke') {
        const id = target.id();
        if (id) propsRef.current.onDeleteStroke(id);
      } else if (target.name() === 'note-shape' || target.name() === 'note-shape-group') {
        const id = target.id();
        if (id) propsRef.current.onDeleteShape(id);
      }
    };

    stage.on('pointerdown', (e) => {
      if (isMultiTouch) return;
      if (e.evt instanceof TouchEvent && e.evt.touches.length >= 2) {
        isMultiTouch = true;
        cancelActiveGesture();
        return;
      }
      const p = propsRef.current;
      if (!p.active) return;
      const pos = stage.getPointerPosition();
      if (!pos) return;

      if (p.tool === 'select') {
        return;
      }

      if (p.tool === 'eraser') {
        erasing = true;
        eraseAt(pos);
        return;
      }

      if (p.tool === 'sticky') {
        if (e.target !== stage) {
          const group = e.target.getParent()?.name() === 'note-shape-group' ? e.target.getParent() : null;
          const shapeId = group?.id() || e.target.id();
          const existing = p.shapes.find((s) => s.id === shapeId && s.kind === 'sticky');
          if (existing) {
            setStickyDraft({
              id: existing.id,
              x: existing.x,
              y: existing.y,
              text: existing.text || '',
              fillColor: existing.fillColor || '#fef08a',
              color: existing.color,
            });
            return;
          }
        }
        setStickyDraft({
          x: Math.max(12, pos.x),
          y: Math.max(12, pos.y),
          text: '',
          fillColor: p.fillColor && p.fillColor !== 'transparent' ? p.fillColor : '#fef08a',
          color: '#0f172a',
        });
        return;
      }

      drawing = true;
      startPos = pos;

      if (p.tool === 'pen' || p.tool === 'highlighter') {
        points = [pos.x, pos.y];
        draftNode = new Konva.Line({
          points,
          stroke: p.color,
          strokeWidth: p.tool === 'highlighter' ? Math.max(14, p.thickness * 3.5) : p.thickness,
          opacity: p.tool === 'highlighter' ? 0.38 : 1,
          tension: 0.45,
          lineCap: 'round',
          lineJoin: 'round',
        });
      } else if (p.tool === 'rectangle') {
        draftNode = new Konva.Rect({
          x: pos.x,
          y: pos.y,
          width: 0,
          height: 0,
          stroke: p.color,
          fill: p.fillColor !== 'transparent' ? p.fillColor : undefined,
          strokeWidth: p.thickness,
          cornerRadius: 6,
        });
      } else if (p.tool === 'circle') {
        draftNode = new Konva.Ellipse({
          x: pos.x,
          y: pos.y,
          radiusX: 0,
          radiusY: 0,
          stroke: p.color,
          fill: p.fillColor !== 'transparent' ? p.fillColor : undefined,
          strokeWidth: p.thickness,
        });
      } else if (p.tool === 'arrow') {
        draftNode = new Konva.Arrow({
          points: [pos.x, pos.y, pos.x, pos.y],
          stroke: p.color,
          fill: p.color,
          strokeWidth: p.thickness,
          pointerLength: Math.max(9, p.thickness * 3),
          pointerWidth: Math.max(9, p.thickness * 3),
        });
      } else if (p.tool === 'line') {
        draftNode = new Konva.Line({
          points: [pos.x, pos.y, pos.x, pos.y],
          stroke: p.color,
          strokeWidth: p.thickness,
          lineCap: 'round',
        });
      }

      if (draftNode) {
        layer.add(draftNode);
        layer.batchDraw();
      }
    });

    stage.on('pointermove', () => {
      if (isMultiTouch) return;
      const p = propsRef.current;
      if (!p.active) return;
      const pos = stage.getPointerPosition();
      if (!pos) return;

      if (erasing && p.tool === 'eraser') {
        eraseAt(pos);
        return;
      }

      if (!drawing || !draftNode || !startPos) return;

      if ((p.tool === 'pen' || p.tool === 'highlighter') && draftNode instanceof Konva.Line) {
        const lx = points[points.length - 2];
        const ly = points[points.length - 1];
        if (Math.hypot(pos.x - lx, pos.y - ly) >= 2) {
          points = [...points, pos.x, pos.y];
          draftNode.points(points);
          layer.batchDraw();
        }
      } else if (p.tool === 'rectangle' && draftNode instanceof Konva.Rect) {
        draftNode.setAttrs({
          x: Math.min(startPos.x, pos.x),
          y: Math.min(startPos.y, pos.y),
          width: Math.abs(pos.x - startPos.x),
          height: Math.abs(pos.y - startPos.y),
        });
        layer.batchDraw();
      } else if (p.tool === 'circle' && draftNode instanceof Konva.Ellipse) {
        draftNode.setAttrs({
          x: (startPos.x + pos.x) / 2,
          y: (startPos.y + pos.y) / 2,
          radiusX: Math.abs(pos.x - startPos.x) / 2,
          radiusY: Math.abs(pos.y - startPos.y) / 2,
        });
        layer.batchDraw();
      } else if (p.tool === 'arrow' && draftNode instanceof Konva.Arrow) {
        draftNode.points([startPos.x, startPos.y, pos.x, pos.y]);
        layer.batchDraw();
      } else if (p.tool === 'line' && draftNode instanceof Konva.Line) {
        draftNode.points([startPos.x, startPos.y, pos.x, pos.y]);
        layer.batchDraw();
      }
    });

    const finish = () => {
      if (erasing) erasing = false;
      if (!drawing) return;
      drawing = false;

      const p = propsRef.current;
      const pos = stage.getPointerPosition() || startPos;
      if (draftNode) {
        draftNode.destroy();
        draftNode = null;
        layer.batchDraw();
      }

      if (!startPos || !pos) {
        startPos = null;
        points = [];
        return;
      }

      if (p.tool === 'pen' || p.tool === 'highlighter') {
        if (points.length >= 2) {
          const finalPts = points.length === 2 ? [...points, points[0] + 1, points[1] + 1] : points;
          p.onAddStroke({
            id: `stroke_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            tool: p.tool === 'highlighter' ? 'highlighter' : 'pen',
            points: finalPts,
            color: p.color,
            thickness: p.tool === 'highlighter' ? Math.max(14, p.thickness * 3.5) : p.thickness,
            opacity: p.tool === 'highlighter' ? 0.38 : 1,
          });
        }
      } else if (p.tool === 'rectangle' || p.tool === 'circle') {
        const w = Math.abs(pos.x - startPos.x);
        const h = Math.abs(pos.y - startPos.y);
        if (w >= 6 && h >= 6) {
          p.onAddShape({
            id: `shape_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            kind: p.tool,
            x: Math.min(startPos.x, pos.x),
            y: Math.min(startPos.y, pos.y),
            width: w,
            height: h,
            color: p.color,
            fillColor: p.fillColor !== 'transparent' ? p.fillColor : undefined,
            thickness: p.thickness,
            opacity: 1,
          });
        }
      } else if (p.tool === 'arrow' || p.tool === 'line') {
        if (Math.hypot(pos.x - startPos.x, pos.y - startPos.y) >= 8) {
          p.onAddShape({
            id: `shape_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            kind: p.tool,
            x: startPos.x,
            y: startPos.y,
            endX: pos.x,
            endY: pos.y,
            color: p.color,
            thickness: p.thickness,
            opacity: 1,
          });
        }
      }

      startPos = null;
      points = [];
    };

    stage.on('pointerup', finish);
    stage.on('pointerleave', finish);

    return () => {
      stageContent.removeEventListener('touchstart', onContainerTouchStart, true);
      stageContent.removeEventListener('touchend', onContainerTouchEnd, true);
      stageContent.removeEventListener('touchcancel', onContainerTouchEnd, true);
      stage.destroy();
      stageRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.size({ width: Math.max(1, width), height: Math.max(1, height) });
  }, [width, height]);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    layer.destroyChildren();

    const draggable = active && tool === 'select';

    for (const s of strokes) {
      const line = new Konva.Line({
        id: s.id,
        name: 'note-stroke',
        points: s.points,
        stroke: s.color,
        strokeWidth: s.thickness,
        opacity: s.opacity,
        tension: 0.45,
        lineCap: 'round',
        lineJoin: 'round',
        hitStrokeWidth: 16,
      });
      layer.add(line);
    }

    for (const sh of shapes) {
      if (sh.kind === 'rectangle') {
        const rect = new Konva.Rect({
          id: sh.id,
          name: 'note-shape',
          x: sh.x,
          y: sh.y,
          width: sh.width || 80,
          height: sh.height || 60,
          stroke: sh.color,
          fill: sh.fillColor,
          strokeWidth: sh.thickness,
          opacity: sh.opacity,
          cornerRadius: 6,
          hitStrokeWidth: 14,
          draggable,
        });
        rect.on('dragend', () => {
          onUpdateShape({ ...sh, x: rect.x(), y: rect.y() });
        });
        layer.add(rect);
      } else if (sh.kind === 'circle') {
        const w = sh.width || 80;
        const h = sh.height || 80;
        const ellipse = new Konva.Ellipse({
          id: sh.id,
          name: 'note-shape',
          x: sh.x + w / 2,
          y: sh.y + h / 2,
          radiusX: w / 2,
          radiusY: h / 2,
          stroke: sh.color,
          fill: sh.fillColor,
          strokeWidth: sh.thickness,
          opacity: sh.opacity,
          hitStrokeWidth: 14,
          draggable,
        });
        ellipse.on('dragend', () => {
          onUpdateShape({ ...sh, x: ellipse.x() - w / 2, y: ellipse.y() - h / 2 });
        });
        layer.add(ellipse);
      } else if (sh.kind === 'arrow') {
        const arrow = new Konva.Arrow({
          id: sh.id,
          name: 'note-shape',
          points: [sh.x, sh.y, sh.endX ?? sh.x + 60, sh.endY ?? sh.y],
          stroke: sh.color,
          fill: sh.color,
          strokeWidth: sh.thickness,
          pointerLength: Math.max(9, sh.thickness * 3),
          pointerWidth: Math.max(9, sh.thickness * 3),
          opacity: sh.opacity,
          hitStrokeWidth: 16,
          draggable,
        });
        arrow.on('dragend', () => {
          const dx = arrow.x();
          const dy = arrow.y();
          arrow.position({ x: 0, y: 0 });
          onUpdateShape({
            ...sh,
            x: sh.x + dx,
            y: sh.y + dy,
            endX: (sh.endX ?? sh.x) + dx,
            endY: (sh.endY ?? sh.y) + dy,
          });
        });
        layer.add(arrow);
      } else if (sh.kind === 'line') {
        const line = new Konva.Line({
          id: sh.id,
          name: 'note-shape',
          points: [sh.x, sh.y, sh.endX ?? sh.x + 60, sh.endY ?? sh.y],
          stroke: sh.color,
          strokeWidth: sh.thickness,
          lineCap: 'round',
          opacity: sh.opacity,
          hitStrokeWidth: 16,
          draggable,
        });
        line.on('dragend', () => {
          const dx = line.x();
          const dy = line.y();
          line.position({ x: 0, y: 0 });
          onUpdateShape({
            ...sh,
            x: sh.x + dx,
            y: sh.y + dy,
            endX: (sh.endX ?? sh.x) + dx,
            endY: (sh.endY ?? sh.y) + dy,
          });
        });
        layer.add(line);
      } else if (sh.kind === 'sticky') {
        const labelText = sh.text || 'Label';
        const boxW = Math.max(110, Math.min(260, labelText.length * 8.5 + 24));
        const boxH = 40;
        const group = new Konva.Group({
          id: sh.id,
          name: 'note-shape-group',
          x: sh.x,
          y: sh.y,
          draggable,
        });
        const bg = new Konva.Rect({
          width: boxW,
          height: boxH,
          fill: sh.fillColor || '#fef08a',
          stroke: '#00000018',
          strokeWidth: 1,
          cornerRadius: 6,
          shadowColor: '#000000',
          shadowOpacity: 0.08,
          shadowBlur: 6,
          shadowOffsetY: 2,
        });
        const txt = new Konva.Text({
          x: 10,
          y: 11,
          width: boxW - 20,
          text: labelText,
          fontSize: 14,
          fontFamily: 'DM Sans, sans-serif',
          fontStyle: '600',
          fill: sh.color || '#0f172a',
          ellipsis: true,
        });
        group.add(bg);
        group.add(txt);
        group.on('dragend', () => {
          onUpdateShape({ ...sh, x: group.x(), y: group.y() });
        });
        group.on('dblclick dbltap', () => {
          setStickyDraft({
            id: sh.id,
            x: sh.x,
            y: sh.y,
            text: sh.text || '',
            fillColor: sh.fillColor || '#fef08a',
            color: sh.color || '#0f172a',
          });
        });
        layer.add(group);
      }
    }

    layer.batchDraw();
  }, [strokes, shapes, active, tool, onUpdateShape]);

  const commitSticky = () => {
    if (!stickyDraft) return;
    const text = stickyDraft.text.trim();
    if (!text) {
      if (stickyDraft.id) onDeleteShape(stickyDraft.id);
      setStickyDraft(null);
      return;
    }
    if (stickyDraft.id) {
      const existing = shapes.find((s) => s.id === stickyDraft.id);
      if (existing) {
        onUpdateShape({
          ...existing,
          text,
          fillColor: stickyDraft.fillColor,
          color: stickyDraft.color,
        });
      }
    } else {
      onAddShape({
        id: `shape_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        kind: 'sticky',
        x: stickyDraft.x,
        y: stickyDraft.y,
        color: stickyDraft.color,
        fillColor: stickyDraft.fillColor,
        thickness: 1,
        opacity: 1,
        text,
      });
    }
    setStickyDraft(null);
  };

  return (
    <div
      className={`absolute inset-0 z-10 ${active ? 'pointer-events-auto' : 'pointer-events-none'}`}
      style={{
        touchAction: active && tool !== 'select' ? 'none' : 'auto',
        cursor: !active
          ? 'default'
          : tool === 'select'
            ? 'grab'
            : tool === 'eraser'
              ? 'cell'
              : tool === 'sticky'
                ? 'text'
                : 'crosshair',
      }}
    >
      <div ref={containerRef} className="w-full h-full" />

      {stickyDraft && (
        <div
          className="absolute z-30 rounded-xl border border-indigo-500 bg-white dark:bg-slate-900 p-3 shadow-xl min-w-[220px]"
          style={{
            left: Math.min(Math.max(12, stickyDraft.x), Math.max(12, width - 240)),
            top: Math.min(Math.max(12, stickyDraft.y), Math.max(12, height - 140)),
          }}
        >
          <input
            type="text"
            autoFocus
            value={stickyDraft.text}
            onChange={(e) => setStickyDraft({ ...stickyDraft, text: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && commitSticky()}
            placeholder="Sticky label text..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-sm text-slate-900 focus:outline-none"
            style={{ backgroundColor: stickyDraft.fillColor }}
          />
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {['#fef08a', '#dcfce7', '#dbeafe', '#fce7f3', '#ede9fe'].map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => setStickyDraft({ ...stickyDraft, fillColor: bg })}
                  aria-label={`Sticky color ${bg}`}
                  className={`h-4 w-4 rounded-full border ${
                    stickyDraft.fillColor === bg ? 'ring-2 ring-indigo-500 border-white' : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: bg }}
                />
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStickyDraft(null)}
                className="rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={commitSticky}
                className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
