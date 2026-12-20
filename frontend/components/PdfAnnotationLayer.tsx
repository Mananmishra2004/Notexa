import { useEffect, useRef, useState } from 'react';
import Konva from 'konva';
import type { AnnotationItem, AnnotationType } from '../types';

export type PdfTool = AnnotationType | 'select' | 'move' | 'eraser';

interface PdfAnnotationLayerProps {
  pageNumber: number;
  width: number;
  height: number;
  activeTool: PdfTool;
  color: string;
  thickness: number;
  opacity: number;
  fontSize: number;
  annotations: AnnotationItem[];
  onAddAnnotation: (ann: AnnotationItem) => void;
  onUpdateAnnotation: (ann: AnnotationItem) => void;
  onDeleteAnnotation: (id: string) => void;
}

interface TextEditDraft {
  id?: string;
  xNorm: number;
  yNorm: number;
  value: string;
  color: string;
  fontSize: number;
}

const STAMP_PRESETS = ['APPROVED', 'DRAFT', 'REVIEWED', 'CONFIDENTIAL'];

export function PdfAnnotationLayer({
  pageNumber,
  width,
  height,
  activeTool,
  color,
  thickness,
  opacity,
  fontSize,
  annotations,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
}: PdfAnnotationLayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const layerRef = useRef<Konva.Layer | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [textDraft, setTextDraft] = useState<TextEditDraft | null>(null);
  const [stampDraft, setStampDraft] = useState<TextEditDraft | null>(null);

  // Latest props ref for Konva event handlers
  const propsRef = useRef({
    pageNumber,
    width,
    height,
    activeTool,
    color,
    thickness,
    opacity,
    fontSize,
    annotations,
    onAddAnnotation,
    onUpdateAnnotation,
    onDeleteAnnotation,
  });
  propsRef.current = {
    pageNumber,
    width,
    height,
    activeTool,
    color,
    thickness,
    opacity,
    fontSize,
    annotations,
    onAddAnnotation,
    onUpdateAnnotation,
    onDeleteAnnotation,
  };

  // Initialize Konva Stage once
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

    let isDrawing = false;
    let isErasing = false;
    let isMultiTouch = false;
    let draftNode: Konva.Shape | null = null;
    let startPos: { x: number; y: number } | null = null;
    let rawPoints: number[] = [];

    const cancelActiveGesture = () => {
      isDrawing = false;
      isErasing = false;
      startPos = null;
      rawPoints = [];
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

    const resolveAnnNode = (target: Konva.Node | null): Konva.Node | null => {
      if (!target) return null;
      if (target.name() === 'ann-node') return target;
      const parent = target.getParent();
      if (parent && parent.name() === 'ann-node') return parent;
      return null;
    };

    const hitErase = (pos: { x: number; y: number }) => {
      const target = resolveAnnNode(stage.getIntersection(pos));
      if (target) {
        const annId = target.id();
        if (annId) {
          propsRef.current.onDeleteAnnotation(annId);
        }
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
      const pos = stage.getPointerPosition();
      if (!pos || p.width <= 0 || p.height <= 0) return;

      if (p.activeTool === 'select') {
        return;
      }

      if (p.activeTool === 'move') {
        if (e.target === stage) {
          setSelectedId(null);
        } else {
          const node = resolveAnnNode(e.target);
          if (node) setSelectedId(node.id());
        }
        return;
      }

      if (p.activeTool === 'eraser') {
        isErasing = true;
        hitErase(pos);
        return;
      }

      if (p.activeTool === 'text') {
        setStampDraft(null);
        const node = e.target !== stage ? resolveAnnNode(e.target) : null;
        if (node) {
          const existing = p.annotations.find((a) => a.id === node.id());
          if (existing && existing.annotationType === 'text') {
            setTextDraft({
              id: existing.id,
              xNorm: existing.coordinates.x ?? 0.1,
              yNorm: existing.coordinates.y ?? 0.1,
              value: existing.textContent || '',
              color: existing.color,
              fontSize: existing.fontSize || 16,
            });
            return;
          }
        }
        setTextDraft({
          xNorm: Math.max(0.01, Math.min(0.92, pos.x / p.width)),
          yNorm: Math.max(0.01, Math.min(0.94, pos.y / p.height)),
          value: '',
          color: p.color,
          fontSize: p.fontSize,
        });
        return;
      }

      if (p.activeTool === 'stamp') {
        setTextDraft(null);
        const node = e.target !== stage ? resolveAnnNode(e.target) : null;
        if (node) {
          const existing = p.annotations.find((a) => a.id === node.id());
          if (existing && existing.annotationType === 'stamp') {
            setStampDraft({
              id: existing.id,
              xNorm: existing.coordinates.x ?? 0.1,
              yNorm: existing.coordinates.y ?? 0.1,
              value: existing.textContent || 'APPROVED',
              color: existing.color,
              fontSize: existing.fontSize || 16,
            });
            return;
          }
        }
        setStampDraft({
          xNorm: Math.max(0.01, Math.min(0.84, pos.x / p.width)),
          yNorm: Math.max(0.01, Math.min(0.92, pos.y / p.height)),
          value: 'APPROVED',
          color: p.color,
          fontSize: Math.max(14, p.fontSize),
        });
        return;
      }

      isDrawing = true;
      startPos = pos;

      if (p.activeTool === 'pen' || p.activeTool === 'highlighter') {
        rawPoints = [pos.x, pos.y];
        draftNode = new Konva.Line({
          points: rawPoints,
          stroke: p.color,
          strokeWidth: p.activeTool === 'highlighter' ? Math.max(10, p.thickness * 3) : p.thickness,
          opacity: p.activeTool === 'highlighter' ? Math.min(0.45, p.opacity) : p.opacity,
          tension: 0.4,
          lineCap: 'round',
          lineJoin: 'round',
          globalCompositeOperation: p.activeTool === 'highlighter' ? 'multiply' : 'source-over',
        });
      } else if (p.activeTool === 'rectangle') {
        draftNode = new Konva.Rect({
          x: pos.x,
          y: pos.y,
          width: 0,
          height: 0,
          stroke: p.color,
          strokeWidth: p.thickness,
          opacity: p.opacity,
        });
      } else if (p.activeTool === 'circle') {
        draftNode = new Konva.Ellipse({
          x: pos.x,
          y: pos.y,
          radiusX: 0,
          radiusY: 0,
          stroke: p.color,
          strokeWidth: p.thickness,
          opacity: p.opacity,
        });
      } else if (p.activeTool === 'arrow') {
        draftNode = new Konva.Arrow({
          points: [pos.x, pos.y, pos.x, pos.y],
          stroke: p.color,
          fill: p.color,
          strokeWidth: p.thickness,
          pointerLength: Math.max(8, p.thickness * 3),
          pointerWidth: Math.max(8, p.thickness * 3),
          opacity: p.opacity,
        });
      } else if (p.activeTool === 'underline' || p.activeTool === 'strikethrough') {
        draftNode = new Konva.Line({
          points: [pos.x, pos.y, pos.x, pos.y],
          stroke: p.color,
          strokeWidth: Math.max(2, p.thickness),
          opacity: p.opacity,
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
      const pos = stage.getPointerPosition();
      if (!pos) return;

      if (isErasing && p.activeTool === 'eraser') {
        hitErase(pos);
        return;
      }

      if (!isDrawing || !draftNode || !startPos) return;

      if ((p.activeTool === 'pen' || p.activeTool === 'highlighter') && draftNode instanceof Konva.Line) {
        const lastX = rawPoints[rawPoints.length - 2];
        const lastY = rawPoints[rawPoints.length - 1];
        if (Math.hypot(pos.x - lastX, pos.y - lastY) >= 2) {
          rawPoints = [...rawPoints, pos.x, pos.y];
          draftNode.points(rawPoints);
          layer.batchDraw();
        }
      } else if (p.activeTool === 'rectangle' && draftNode instanceof Konva.Rect) {
        draftNode.setAttrs({
          x: Math.min(startPos.x, pos.x),
          y: Math.min(startPos.y, pos.y),
          width: Math.abs(pos.x - startPos.x),
          height: Math.abs(pos.y - startPos.y),
        });
        layer.batchDraw();
      } else if (p.activeTool === 'circle' && draftNode instanceof Konva.Ellipse) {
        draftNode.setAttrs({
          x: (startPos.x + pos.x) / 2,
          y: (startPos.y + pos.y) / 2,
          radiusX: Math.abs(pos.x - startPos.x) / 2,
          radiusY: Math.abs(pos.y - startPos.y) / 2,
        });
        layer.batchDraw();
      } else if (p.activeTool === 'arrow' && draftNode instanceof Konva.Arrow) {
        draftNode.points([startPos.x, startPos.y, pos.x, pos.y]);
        layer.batchDraw();
      } else if (
        (p.activeTool === 'underline' || p.activeTool === 'strikethrough') &&
        draftNode instanceof Konva.Line
      ) {
        // Keep horizontal lines clean for underline/strikethrough
        draftNode.points([startPos.x, startPos.y, pos.x, startPos.y]);
        layer.batchDraw();
      }
    });

    const finishDrawing = () => {
      if (isErasing) {
        isErasing = false;
      }
      if (!isDrawing) return;
      isDrawing = false;

      const p = propsRef.current;
      const pos = stage.getPointerPosition() || startPos;
      if (draftNode) {
        draftNode.destroy();
        draftNode = null;
        layer.batchDraw();
      }
      if (!startPos || !pos || p.width <= 0 || p.height <= 0) {
        startPos = null;
        rawPoints = [];
        return;
      }

      const newId = `ann_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      if (p.activeTool === 'pen' || p.activeTool === 'highlighter') {
        if (rawPoints.length >= 2) {
          const pts = rawPoints.length === 2 ? [...rawPoints, rawPoints[0] + 1, rawPoints[1] + 1] : rawPoints;
          const normPts = pts.map((val, idx) => (idx % 2 === 0 ? val / p.width : val / p.height));
          p.onAddAnnotation({
            id: newId,
            pageNumber: p.pageNumber,
            annotationType: p.activeTool,
            coordinates: { points: normPts },
            color: p.color,
            thickness: p.activeTool === 'highlighter' ? Math.max(10, p.thickness * 3) : p.thickness,
            opacity: p.activeTool === 'highlighter' ? Math.min(0.45, p.opacity) : p.opacity,
            textContent: '',
            fontSize: p.fontSize,
          });
        }
      } else if (p.activeTool === 'rectangle' || p.activeTool === 'circle') {
        const w = Math.abs(pos.x - startPos.x);
        const h = Math.abs(pos.y - startPos.y);
        if (w >= 4 && h >= 4) {
          p.onAddAnnotation({
            id: newId,
            pageNumber: p.pageNumber,
            annotationType: p.activeTool,
            coordinates: {
              x: Math.min(startPos.x, pos.x) / p.width,
              y: Math.min(startPos.y, pos.y) / p.height,
              width: w / p.width,
              height: h / p.height,
            },
            color: p.color,
            thickness: p.thickness,
            opacity: p.opacity,
            textContent: '',
            fontSize: p.fontSize,
          });
        }
      } else if (p.activeTool === 'arrow') {
        if (Math.hypot(pos.x - startPos.x, pos.y - startPos.y) >= 6) {
          p.onAddAnnotation({
            id: newId,
            pageNumber: p.pageNumber,
            annotationType: 'arrow',
            coordinates: {
              x: startPos.x / p.width,
              y: startPos.y / p.height,
              endX: pos.x / p.width,
              endY: pos.y / p.height,
            },
            color: p.color,
            thickness: p.thickness,
            opacity: p.opacity,
            textContent: '',
            fontSize: p.fontSize,
          });
        }
      } else if (p.activeTool === 'underline' || p.activeTool === 'strikethrough') {
        if (Math.abs(pos.x - startPos.x) >= 6) {
          p.onAddAnnotation({
            id: newId,
            pageNumber: p.pageNumber,
            annotationType: p.activeTool,
            coordinates: {
              x: Math.min(startPos.x, pos.x) / p.width,
              y: startPos.y / p.height,
              endX: Math.max(startPos.x, pos.x) / p.width,
              endY: startPos.y / p.height,
            },
            color: p.color,
            thickness: Math.max(2, p.thickness),
            opacity: p.opacity,
            textContent: '',
            fontSize: p.fontSize,
          });
        }
      }

      startPos = null;
      rawPoints = [];
    };

    stage.on('pointerup', finishDrawing);
    stage.on('pointerleave', finishDrawing);

    return () => {
      stageContent.removeEventListener('touchstart', onContainerTouchStart, true);
      stageContent.removeEventListener('touchend', onContainerTouchEnd, true);
      stageContent.removeEventListener('touchcancel', onContainerTouchEnd, true);
      stage.destroy();
      stageRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Resize Konva Stage when zoom/page changes
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || width <= 0 || height <= 0) return;
    stage.size({ width, height });
  }, [width, height]);

  // Render annotations onto Konva Layer
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer || width <= 0 || height <= 0) return;

    layer.destroyChildren();
    const scaleFactor = width / 800; // scale strokes proportionally with zoom

    for (const ann of annotations) {
      if (ann.pageNumber !== pageNumber) continue;
      const isSelected = selectedId === ann.id;
      const draggable = activeTool === 'move';

      if (
        (ann.annotationType === 'pen' || ann.annotationType === 'highlighter') &&
        Array.isArray(ann.coordinates.points)
      ) {
        const pxPoints = ann.coordinates.points.map((v, i) => (i % 2 === 0 ? v * width : v * height));
        const line = new Konva.Line({
          id: ann.id,
          name: 'ann-node',
          points: pxPoints,
          stroke: ann.color,
          strokeWidth: Math.max(1.5, ann.thickness * scaleFactor),
          opacity: ann.opacity,
          tension: 0.4,
          lineCap: 'round',
          lineJoin: 'round',
          hitStrokeWidth: 16,
          draggable,
          shadowEnabled: isSelected,
          shadowColor: '#774D78',
          shadowBlur: 6,
          globalCompositeOperation: ann.annotationType === 'highlighter' ? 'multiply' : 'source-over',
        });

        line.on('dragend', () => {
          const dx = line.x() / width;
          const dy = line.y() / height;
          line.position({ x: 0, y: 0 });
          const movedPoints = (ann.coordinates.points || []).map((v, i) =>
            i % 2 === 0 ? v + dx : v + dy
          );
          onUpdateAnnotation({ ...ann, coordinates: { points: movedPoints } });
        });
        layer.add(line);
      } else if (ann.annotationType === 'rectangle') {
        const rect = new Konva.Rect({
          id: ann.id,
          name: 'ann-node',
          x: (ann.coordinates.x ?? 0) * width,
          y: (ann.coordinates.y ?? 0) * height,
          width: (ann.coordinates.width ?? 0) * width,
          height: (ann.coordinates.height ?? 0) * height,
          stroke: ann.color,
          strokeWidth: Math.max(1.5, ann.thickness * scaleFactor),
          opacity: ann.opacity,
          hitStrokeWidth: 14,
          draggable,
          shadowEnabled: isSelected,
          shadowColor: '#774D78',
          shadowBlur: 6,
        });
        rect.on('dragend', () => {
          onUpdateAnnotation({
            ...ann,
            coordinates: {
              ...ann.coordinates,
              x: rect.x() / width,
              y: rect.y() / height,
            },
          });
        });
        layer.add(rect);
      } else if (ann.annotationType === 'circle') {
        const w = (ann.coordinates.width ?? 0) * width;
        const h = (ann.coordinates.height ?? 0) * height;
        const ellipse = new Konva.Ellipse({
          id: ann.id,
          name: 'ann-node',
          x: (ann.coordinates.x ?? 0) * width + w / 2,
          y: (ann.coordinates.y ?? 0) * height + h / 2,
          radiusX: Math.abs(w / 2),
          radiusY: Math.abs(h / 2),
          stroke: ann.color,
          strokeWidth: Math.max(1.5, ann.thickness * scaleFactor),
          opacity: ann.opacity,
          hitStrokeWidth: 14,
          draggable,
          shadowEnabled: isSelected,
          shadowColor: '#774D78',
          shadowBlur: 6,
        });
        ellipse.on('dragend', () => {
          onUpdateAnnotation({
            ...ann,
            coordinates: {
              ...ann.coordinates,
              x: (ellipse.x() - w / 2) / width,
              y: (ellipse.y() - h / 2) / height,
            },
          });
        });
        layer.add(ellipse);
      } else if (ann.annotationType === 'arrow') {
        const arrow = new Konva.Arrow({
          id: ann.id,
          name: 'ann-node',
          points: [
            (ann.coordinates.x ?? 0) * width,
            (ann.coordinates.y ?? 0) * height,
            (ann.coordinates.endX ?? 0) * width,
            (ann.coordinates.endY ?? 0) * height,
          ],
          stroke: ann.color,
          fill: ann.color,
          strokeWidth: Math.max(1.5, ann.thickness * scaleFactor),
          pointerLength: Math.max(8, ann.thickness * 3 * scaleFactor),
          pointerWidth: Math.max(8, ann.thickness * 3 * scaleFactor),
          opacity: ann.opacity,
          hitStrokeWidth: 16,
          draggable,
          shadowEnabled: isSelected,
          shadowColor: '#774D78',
          shadowBlur: 6,
        });
        arrow.on('dragend', () => {
          const dx = arrow.x() / width;
          const dy = arrow.y() / height;
          arrow.position({ x: 0, y: 0 });
          onUpdateAnnotation({
            ...ann,
            coordinates: {
              x: (ann.coordinates.x ?? 0) + dx,
              y: (ann.coordinates.y ?? 0) + dy,
              endX: (ann.coordinates.endX ?? 0) + dx,
              endY: (ann.coordinates.endY ?? 0) + dy,
            },
          });
        });
        layer.add(arrow);
      } else if (ann.annotationType === 'underline' || ann.annotationType === 'strikethrough') {
        const line = new Konva.Line({
          id: ann.id,
          name: 'ann-node',
          points: [
            (ann.coordinates.x ?? 0) * width,
            (ann.coordinates.y ?? 0) * height,
            (ann.coordinates.endX ?? 0) * width,
            (ann.coordinates.endY ?? 0) * height,
          ],
          stroke: ann.color,
          strokeWidth: Math.max(2, ann.thickness * scaleFactor),
          opacity: ann.opacity,
          lineCap: 'round',
          hitStrokeWidth: 14,
          draggable,
          shadowEnabled: isSelected,
          shadowColor: '#774D78',
          shadowBlur: 6,
        });
        line.on('dragend', () => {
          const dx = line.x() / width;
          const dy = line.y() / height;
          line.position({ x: 0, y: 0 });
          onUpdateAnnotation({
            ...ann,
            coordinates: {
              x: (ann.coordinates.x ?? 0) + dx,
              y: (ann.coordinates.y ?? 0) + dy,
              endX: (ann.coordinates.endX ?? 0) + dx,
              endY: (ann.coordinates.endY ?? 0) + dy,
            },
          });
        });
        layer.add(line);
      } else if (ann.annotationType === 'text') {
        const textNode = new Konva.Text({
          id: ann.id,
          name: 'ann-node',
          x: (ann.coordinates.x ?? 0) * width,
          y: (ann.coordinates.y ?? 0) * height,
          text: ann.textContent || 'Text',
          fontSize: Math.max(10, (ann.fontSize || 16) * scaleFactor),
          fontFamily: 'DM Sans, sans-serif',
          fill: ann.color,
          opacity: ann.opacity,
          padding: 4,
          draggable,
          shadowEnabled: isSelected,
          shadowColor: '#774D78',
          shadowBlur: 6,
        });
        textNode.on('dblclick dbltap', () => {
          setTextDraft({
            id: ann.id,
            xNorm: ann.coordinates.x ?? 0.1,
            yNorm: ann.coordinates.y ?? 0.1,
            value: ann.textContent || '',
            color: ann.color,
            fontSize: ann.fontSize || 16,
          });
        });
        textNode.on('dragend', () => {
          onUpdateAnnotation({
            ...ann,
            coordinates: {
              ...ann.coordinates,
              x: textNode.x() / width,
              y: textNode.y() / height,
            },
          });
        });
        layer.add(textNode);
      } else if (ann.annotationType === 'stamp') {
        const stampLabel = (ann.textContent || 'APPROVED').toUpperCase();
        const scaledSize = Math.max(10, (ann.fontSize || 16) * scaleFactor);
        const boxW = Math.max(88 * scaleFactor, stampLabel.length * scaledSize * 0.68 + 22 * scaleFactor);
        const boxH = scaledSize + 16 * scaleFactor;
        const group = new Konva.Group({
          id: ann.id,
          name: 'ann-node',
          x: (ann.coordinates.x ?? 0) * width,
          y: (ann.coordinates.y ?? 0) * height,
          opacity: ann.opacity,
          draggable,
        });
        const fillRect = new Konva.Rect({
          x: 0,
          y: 0,
          width: boxW,
          height: boxH,
          cornerRadius: 4 * scaleFactor,
          fill: ann.color,
          opacity: 0.1,
          strokeEnabled: false,
        });
        const borderRect = new Konva.Rect({
          x: 0,
          y: 0,
          width: boxW,
          height: boxH,
          cornerRadius: 4 * scaleFactor,
          stroke: ann.color,
          strokeWidth: Math.max(1.5, 2 * scaleFactor),
          shadowEnabled: isSelected,
          shadowColor: '#774D78',
          shadowBlur: 6,
        });
        const stampText = new Konva.Text({
          x: 0,
          y: 0,
          width: boxW,
          height: boxH,
          text: stampLabel,
          fontSize: scaledSize,
          fontStyle: 'bold',
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fill: ann.color,
          align: 'center',
          verticalAlign: 'middle',
          letterSpacing: 1,
        });
        group.add(fillRect, borderRect, stampText);
        group.on('dblclick dbltap', () => {
          setStampDraft({
            id: ann.id,
            xNorm: ann.coordinates.x ?? 0.1,
            yNorm: ann.coordinates.y ?? 0.1,
            value: ann.textContent || 'APPROVED',
            color: ann.color,
            fontSize: ann.fontSize || 16,
          });
        });
        group.on('dragend', () => {
          onUpdateAnnotation({
            ...ann,
            coordinates: {
              ...ann.coordinates,
              x: group.x() / width,
              y: group.y() / height,
            },
          });
        });
        layer.add(group);
      }
    }

    layer.batchDraw();
  }, [annotations, pageNumber, width, height, activeTool, selectedId, onUpdateAnnotation]);

  const commitTextDraft = () => {
    if (!textDraft) return;
    const trimmed = textDraft.value.trim();
    if (!trimmed) {
      if (textDraft.id) onDeleteAnnotation(textDraft.id);
      setTextDraft(null);
      return;
    }

    if (textDraft.id) {
      const existing = annotations.find((a) => a.id === textDraft.id);
      if (existing) {
        onUpdateAnnotation({
          ...existing,
          textContent: trimmed,
          color: textDraft.color,
          fontSize: textDraft.fontSize,
        });
      }
    } else {
      onAddAnnotation({
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        pageNumber,
        annotationType: 'text',
        coordinates: { x: textDraft.xNorm, y: textDraft.yNorm },
        color: textDraft.color,
        thickness: 2,
        opacity: 1,
        textContent: trimmed,
        fontSize: textDraft.fontSize,
      });
    }
    setTextDraft(null);
  };

  const commitStampDraft = () => {
    if (!stampDraft) return;
    const trimmed = stampDraft.value.trim().toUpperCase();
    if (!trimmed) {
      if (stampDraft.id) onDeleteAnnotation(stampDraft.id);
      setStampDraft(null);
      return;
    }

    if (stampDraft.id) {
      const existing = annotations.find((a) => a.id === stampDraft.id);
      if (existing) {
        onUpdateAnnotation({
          ...existing,
          textContent: trimmed,
          color: stampDraft.color,
          fontSize: stampDraft.fontSize,
        });
      }
    } else {
      onAddAnnotation({
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        pageNumber,
        annotationType: 'stamp',
        coordinates: { x: stampDraft.xNorm, y: stampDraft.yNorm },
        color: stampDraft.color,
        thickness: 2,
        opacity,
        textContent: trimmed,
        fontSize: stampDraft.fontSize,
      });
    }
    setStampDraft(null);
  };

  const selectedAnnotation = annotations.find((a) => a.id === selectedId);

  return (
    <div
      className={`absolute inset-0 z-10 ${activeTool === 'select' ? 'pointer-events-none' : 'pointer-events-auto'}`}
      style={{
        touchAction: activeTool === 'select' ? 'auto' : 'none',
        cursor:
          activeTool === 'select'
            ? 'default'
            : activeTool === 'move'
            ? 'grab'
            : activeTool === 'text'
            ? 'text'
            : activeTool === 'eraser'
            ? 'cell'
            : 'crosshair',
      }}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Selected item quick delete bar */}
      {selectedAnnotation && activeTool === 'move' && (
        <div className="absolute top-3 right-3 z-20 flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm px-3 py-1.5 text-xs shadow-lg">
          <span className="text-slate-600 dark:text-slate-300 capitalize">
            {selectedAnnotation.annotationType} selected
          </span>
          {(selectedAnnotation.annotationType === 'text' || selectedAnnotation.annotationType === 'stamp') && (
            <button
              type="button"
              onClick={() => {
                const draftPayload: TextEditDraft = {
                  id: selectedAnnotation.id,
                  xNorm: selectedAnnotation.coordinates.x ?? 0.1,
                  yNorm: selectedAnnotation.coordinates.y ?? 0.1,
                  value: selectedAnnotation.textContent,
                  color: selectedAnnotation.color,
                  fontSize: selectedAnnotation.fontSize,
                };
                if (selectedAnnotation.annotationType === 'stamp') {
                  setStampDraft(draftPayload);
                } else {
                  setTextDraft(draftPayload);
                }
              }}
              className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Edit
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onDeleteAnnotation(selectedAnnotation.id);
              setSelectedId(null);
            }}
            className="font-medium text-red-600 dark:text-red-400 hover:underline"
          >
            Delete
          </button>
        </div>
      )}

      {/* Inline text editor popover */}
      {textDraft && (
        <div
          className="absolute z-30 rounded-xl border border-indigo-500 bg-white dark:bg-slate-900 p-3 shadow-xl min-w-[230px]"
          style={{
            left: `${Math.min(72, textDraft.xNorm * 100)}%`,
            top: `${Math.min(82, textDraft.yNorm * 100)}%`,
          }}
        >
          <textarea
            autoFocus
            rows={2}
            value={textDraft.value}
            onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
            placeholder="Type annotation text..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-600 focus:outline-none"
            style={{ color: textDraft.color }}
          />
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={textDraft.color}
                onChange={(e) => setTextDraft({ ...textDraft, color: e.target.value })}
                aria-label="Text color"
                className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <select
                value={textDraft.fontSize}
                onChange={(e) => setTextDraft({ ...textDraft, fontSize: Number(e.target.value) })}
                aria-label="Font size"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5 text-xs"
              >
                <option value={12}>12px</option>
                <option value={16}>16px</option>
                <option value={20}>20px</option>
                <option value={26}>26px</option>
                <option value={32}>32px</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTextDraft(null)}
                className="rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={commitTextDraft}
                className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline stamp editor popover */}
      {stampDraft && (
        <div
          className="absolute z-30 rounded-xl border border-indigo-500 bg-white dark:bg-slate-900 p-3 shadow-xl w-64"
          style={{
            left: `${Math.min(68, stampDraft.xNorm * 100)}%`,
            top: `${Math.min(76, stampDraft.yNorm * 100)}%`,
          }}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Document Stamp
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {STAMP_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setStampDraft({ ...stampDraft, value: preset })}
                className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold tracking-wide transition-colors ${
                  stampDraft.value.toUpperCase() === preset
                    ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <input
            type="text"
            autoFocus
            value={stampDraft.value}
            maxLength={32}
            onChange={(e) => setStampDraft({ ...stampDraft, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitStampDraft();
            }}
            placeholder="Custom stamp label..."
            className="mt-2.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-bold uppercase tracking-wider focus:border-indigo-600 focus:outline-none"
            style={{ color: stampDraft.color }}
          />
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={stampDraft.color}
                onChange={(e) => setStampDraft({ ...stampDraft, color: e.target.value })}
                aria-label="Stamp color"
                className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <select
                value={stampDraft.fontSize}
                onChange={(e) => setStampDraft({ ...stampDraft, fontSize: Number(e.target.value) })}
                aria-label="Stamp size"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5 text-xs"
              >
                <option value={14}>Small</option>
                <option value={18}>Medium</option>
                <option value={24}>Large</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStampDraft(null)}
                className="rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={commitStampDraft}
                className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Place
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
