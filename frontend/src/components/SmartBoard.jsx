import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import client from '../api/client';
import { Canvas, PencilBrush, IText, Rect, Circle, Line, Path, FabricImage, util } from 'fabric';
import { EraserBrush } from '@erase2d/fabric';
import * as pdfjsLib from 'pdfjs-dist';
import { jsPDF } from 'jspdf';
import SimplePeer from 'simple-peer/simplepeer.min.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

const TOOLS = ['select', 'pen', 'highlighter', 'eraser', 'line', 'arrow', 'rectangle', 'circle', 'text'];
const SHAPE_TOOLS = ['line', 'arrow', 'rectangle', 'circle'];
const TOOL_ICONS = {
  select: '🖱️',
  pen: '✏️',
  highlighter: '🖍️',
  eraser: '🧽',
  line: '📏',
  arrow: '➡️',
  rectangle: '▭',
  circle: '⚪',
  text: '🔤'
};
const TOOL_LABELS = {
  select: 'Select',
  pen: 'Pen',
  highlighter: 'Highlighter',
  eraser: 'Eraser',
  line: 'Line',
  arrow: 'Arrow',
  rectangle: 'Rectangle',
  circle: 'Circle',
  text: 'Text'
};
const COLORS = [
  { name: 'Black', value: '#111827' },
  { name: 'Blue', value: '#2563eb' },
  { name: 'Red', value: '#dc2626' },
  { name: 'Green', value: '#16a34a' },
  { name: 'Yellow', value: '#f59e0b' }
];
const THICKNESSES = [1, 3, 5, 8];
const CANVAS_W = 1000;
const CANVAS_H = 600;
const AUTOSAVE_DELAY = 5000;
const PDF_RENDER_SCALE = 1.5;
const PDF_ZOOM_MIN = 0.5;
const PDF_ZOOM_MAX = 3;
const PDF_ZOOM_STEP = 0.25;

const pdfPageKey = (docId, index) => `pdf:${docId}:${index}`;
const isPdfPageKey = (key) => typeof key === 'string' && key.startsWith('pdf:');
const parsePdfPageKey = (key) => {
  const m = /^pdf:([^:]+):(\d+)$/.exec(key);
  return m ? { docId: m[1], index: Number(m[2]) } : null;
};

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random()}`);

function emptySceneJson() {
  return JSON.stringify({ objects: [] });
}

function applyOpToPageJson(pageJson, op) {
  const scene = pageJson ? JSON.parse(pageJson) : { objects: [] };
  const objects = scene.objects || [];

  if (op.op === 'add') {
    if (!objects.some((o) => o.id === op.objectId)) objects.push(op.data);
  } else if (op.op === 'modify') {
    const idx = objects.findIndex((o) => o.id === op.objectId);
    if (idx !== -1) objects[idx] = { ...objects[idx], ...op.data };
  } else if (op.op === 'remove') {
    scene.objects = objects.filter((o) => o.id !== op.objectId);
    return JSON.stringify(scene);
  } else if (op.op === 'clear') {
    scene.objects = [];
    return JSON.stringify(scene);
  }

  scene.objects = objects;
  return JSON.stringify(scene);
}

function arrowPath() {
  // A line with an arrowhead, as one SVG path so it serializes/resizes as a single object.
  return 'M 0 0 L 100 0 M 85 -8 L 100 0 L 85 8';
}

export default function SmartBoard({ sessionId, roomId, userId, anonymousTeaching }) {
  const canvasElRef = useRef(null);
  const fabricRef = useRef(null);
  const socketRef = useRef(null);

  const isApplyingRemoteRef = useRef(false);
  const isUndoRedoRef = useRef(false);
  const pendingOpsRef = useRef([]);
  const fullStateAppliedRef = useRef(false);

  const pagesDataRef = useRef(new Map());
  const activePageIdRef = useRef(null);

  const pdfCanvasElRef = useRef(null);
  const pdfFabricRef = useRef(null);
  const pdfPagesDataRef = useRef(new Map());
  const activePdfPageKeyRef = useRef(null);
  const pdfDocsRef = useRef([]);

  const historyRef = useRef([]);
  const historyIndexRef = useRef(-1);
  const preModifyRef = useRef(null);
  const shapeDraftRef = useRef(null);
  const spacePressedRef = useRef(false);
  const panningRef = useRef(false);
  const lastPanPointRef = useRef(null);
  const autosaveTimerRef = useRef(null);
  const permissionsRef = useRef({ teacherId: null, locked: false, studentCanDraw: false });
  const textDebounceRef = useRef(null);

  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const videoRef = useRef(null);

  const voicePeerRef = useRef(null);
  const localAudioStreamRef = useRef(null);
  const remoteAudioElRef = useRef(null);
  const peerInCallRef = useRef(false);
  const remoteUserIdRef = useRef(null);
  const inCallRef = useRef(false);

  const toolRef = useRef('select');
  const colorRef = useRef(COLORS[0].value);
  const thicknessRef = useRef(3);
  const eraserModeRef = useRef('pixel');
  const fillEnabledRef = useRef(false);
  const fillColorRef = useRef(COLORS[0].value);
  const fontSizeRef = useRef(20);
  const boldRef = useRef(false);
  const isTeacherRef = useRef(false);

  const [tool, setTool] = useState('select');
  const [color, setColor] = useState(COLORS[0].value);
  const [thickness, setThickness] = useState(3);
  const [eraserMode, setEraserMode] = useState('pixel');
  const [fillEnabled, setFillEnabled] = useState(false);
  const [fillColor, setFillColor] = useState(COLORS[0].value);
  const [fontSize, setFontSize] = useState(20);
  const [bold, setBold] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);

  const [pages, setPages] = useState([{ id: 'page-1', name: 'Page 1' }]);
  const [activePageId, setActivePageId] = useState('page-1');

  const [permissions, setPermissionsState] = useState({ teacherId: null, locked: false, studentCanDraw: false });
  const [pointerActive, setPointerActive] = useState(false);

  const [showBrowser, setShowBrowser] = useState(false);
  const [browserUrl, setBrowserUrl] = useState('');
  const [sharedUrl, setSharedUrl] = useState('');
  const [sharing, setSharing] = useState(false);
  const [remoteSharing, setRemoteSharing] = useState(false);

  const [inCall, setInCall] = useState(false);
  const [remoteInCall, setRemoteInCall] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [voiceConnected, setVoiceConnected] = useState(false);

  const [pdfDocs, setPdfDocs] = useState([]); // [{ docId, name, pageCount }]
  const [activePdfDocId, setActivePdfDocId] = useState(null);
  const [pdfPageIndex, setPdfPageIndex] = useState(0);
  const [showPdfPanel, setShowPdfPanel] = useState(false);
  const [pdfZoom, setPdfZoom] = useState(1);
  const [pdfUploading, setPdfUploading] = useState(false);

  useEffect(() => { toolRef.current = tool; }, [tool]);
  useEffect(() => { colorRef.current = color; }, [color]);
  useEffect(() => { thicknessRef.current = thickness; }, [thickness]);
  useEffect(() => { eraserModeRef.current = eraserMode; }, [eraserMode]);
  useEffect(() => { fillEnabledRef.current = fillEnabled; }, [fillEnabled]);
  useEffect(() => { fillColorRef.current = fillColor; }, [fillColor]);
  useEffect(() => { fontSizeRef.current = fontSize; }, [fontSize]);
  useEffect(() => { boldRef.current = bold; }, [bold]);
  useEffect(() => { activePageIdRef.current = activePageId; }, [activePageId]);
  useEffect(() => { pdfDocsRef.current = pdfDocs; }, [pdfDocs]);
  useEffect(() => {
    permissionsRef.current = permissions;
    isTeacherRef.current = !!permissions.teacherId && permissions.teacherId === userId;
  }, [permissions, userId]);

  const isLockedForMe = () => {
    const p = permissionsRef.current;
    if (!p.locked) return false;
    if (isTeacherRef.current) return false;
    return !p.studentCanDraw;
  };

  // ---- Brush / tool application ----
  const applyToolToCanvas = (canvas) => {
    if (!canvas) return;
    const t = toolRef.current;

    canvas.isDrawingMode = false;
    canvas.selection = t === 'select';
    canvas.forEachObject((o) => { o.selectable = t === 'select'; o.evented = t === 'select'; });

    if (t === 'pen') {
      canvas.isDrawingMode = true;
      canvas.freeDrawingBrush = new PencilBrush(canvas);
      canvas.freeDrawingBrush.width = thicknessRef.current;
      canvas.freeDrawingBrush.color = colorRef.current;
    } else if (t === 'highlighter') {
      canvas.isDrawingMode = true;
      canvas.freeDrawingBrush = new PencilBrush(canvas);
      canvas.freeDrawingBrush.width = Math.max(thicknessRef.current * 4, 14);
      canvas.freeDrawingBrush.color = hexToRgba(colorRef.current, 0.3);
    } else if (t === 'eraser' && eraserModeRef.current === 'pixel') {
      canvas.isDrawingMode = true;
      const eraser = new EraserBrush(canvas);
      eraser.width = Math.max(thicknessRef.current * 3, 12);
      canvas.freeDrawingBrush = eraser;
      wireEraserBrush(eraser, canvas === pdfFabricRef.current ? activePdfPageKeyRef.current : activePageIdRef.current);
    }

    canvas.requestRenderAll();
  };

  function hexToRgba(hex, alpha) {
    const n = parseInt(hex.replace('#', ''), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r},${g},${b},${alpha})`;
  }

  const wireEraserBrush = (eraser, pageId) => {
    eraser.on('end', (e) => {
      setTimeout(() => {
        const targets = e.detail?.targets || [];
        targets.forEach((t) => emitLocalOp('modify', t, undefined, pageId));
      }, 0);
    });
  };

  // ---- id/author tagging + local op emission ----
  const tagObject = (obj) => {
    if (!obj.id) obj.id = uid();
    if (!obj.authorId) obj.authorId = userId;
    return obj;
  };

  const emitLocalOp = (opType, obj, extra, pageId) => {
    if (isApplyingRemoteRef.current || isUndoRedoRef.current) return;
    if (!obj.id) return;
    const payload = {
      pageId: pageId || activePageIdRef.current,
      op: opType,
      objectId: obj.id,
      authorId: obj.authorId || userId,
      data: opType === 'remove' ? undefined : obj.toObject(['id', 'authorId'])
    };
    socketRef.current?.emit('board:op', payload);

    historyRef.current = historyRef.current.slice(0, historyIndexRef.current + 1);
    historyRef.current.push({
      op: opType,
      objectId: obj.id,
      before: extra?.before,
      after: opType === 'remove' ? undefined : obj.toObject(['id', 'authorId'])
    });
    historyIndexRef.current = historyRef.current.length - 1;
  };

  // ---- Applying remote/incoming ops to the live canvas ----
  const applyOpToCanvas = async (canvas, op) => {
    if (op.op === 'add') {
      if (canvas.getObjects().some((o) => o.id === op.objectId)) return;
      const [obj] = await util.enlivenObjects([op.data]);
      obj.id = op.objectId;
      obj.authorId = op.authorId;
      canvas.add(obj);
    } else if (op.op === 'modify') {
      const target = canvas.getObjects().find((o) => o.id === op.objectId);
      if (target) {
        target.set(op.data);
        target.setCoords();
      }
    } else if (op.op === 'remove') {
      const target = canvas.getObjects().find((o) => o.id === op.objectId);
      if (target) canvas.remove(target);
    } else if (op.op === 'clear') {
      canvas.clear();
      canvas.backgroundColor = '#ffffff';
    }
    canvas.requestRenderAll();
  };

  const handleIncomingOp = async (op) => {
    const isPdf = isPdfPageKey(op.pageId);
    const targetCanvas = isPdf ? pdfFabricRef.current : fabricRef.current;
    const activeKey = isPdf ? activePdfPageKeyRef.current : activePageIdRef.current;
    const dataMap = isPdf ? pdfPagesDataRef.current : pagesDataRef.current;

    if (op.pageId !== activeKey) {
      dataMap.set(op.pageId, applyOpToPageJson(dataMap.get(op.pageId), op));
      return;
    }
    if (!fullStateAppliedRef.current) {
      pendingOpsRef.current.push(op);
      return;
    }
    if (!targetCanvas) return;
    isApplyingRemoteRef.current = true;
    try {
      await applyOpToCanvas(targetCanvas, op);
    } finally {
      isApplyingRemoteRef.current = false;
    }
  };

  // ---- Page management ----
  const serializeActivePage = () => {
    const canvas = fabricRef.current;
    if (!canvas || !activePageIdRef.current) return;
    pagesDataRef.current.set(activePageIdRef.current, JSON.stringify(canvas.toObject(['id', 'authorId'])));
  };

  const loadPageIntoCanvas = async (pageId) => {
    const canvas = fabricRef.current;
    isApplyingRemoteRef.current = true;
    try {
      canvas.clear();
      canvas.backgroundColor = '#ffffff';
      canvas.setZoom(1);
      canvas.viewportTransform = [1, 0, 0, 1, 0, 0];
      const stored = pagesDataRef.current.get(pageId);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.objects?.length) await canvas.loadFromJSON(parsed);
      }
    } finally {
      isApplyingRemoteRef.current = false;
    }
    canvas.requestRenderAll();
  };

  const switchPage = async (newId, { broadcast = true } = {}) => {
    if (newId === activePageIdRef.current) return;
    serializeActivePage();
    activePageIdRef.current = newId;
    await loadPageIntoCanvas(newId);
    setActivePageId(newId);
    if (broadcast) socketRef.current?.emit('board:follow-page', { pageId: newId });
  };

  const addPage = () => {
    const id = uid();
    const name = `Page ${pages.length + 1}`;
    pagesDataRef.current.set(id, emptySceneJson());
    setPages((p) => [...p, { id, name }]);
    switchPage(id);
  };

  const deletePage = (id) => {
    if (pages.length <= 1) return;
    const remaining = pages.filter((p) => p.id !== id);
    pagesDataRef.current.delete(id);
    setPages(remaining);
    if (id === activePageId) switchPage(remaining[0].id);
  };

  const renamePage = (id, name) => {
    setPages((p) => p.map((pg) => (pg.id === id ? { ...pg, name } : pg)));
  };

  // ---- Undo / redo (own actions only) ----
  const undo = async () => {
    if (historyIndexRef.current < 0) return;
    const entry = historyRef.current[historyIndexRef.current];
    historyIndexRef.current -= 1;
    isUndoRedoRef.current = true;
    try {
      await invertHistoryEntry(entry, 'undo');
    } finally {
      isUndoRedoRef.current = false;
    }
  };

  const redo = async () => {
    if (historyIndexRef.current + 1 >= historyRef.current.length) return;
    historyIndexRef.current += 1;
    const entry = historyRef.current[historyIndexRef.current];
    isUndoRedoRef.current = true;
    try {
      await invertHistoryEntry(entry, 'redo');
    } finally {
      isUndoRedoRef.current = false;
    }
  };

  const invertHistoryEntry = async (entry, direction) => {
    const canvas = fabricRef.current;
    const existing = canvas.getObjects().find((o) => o.id === entry.objectId);
    const goingBack = direction === 'undo';

    if (entry.op === 'add') {
      if (goingBack) {
        if (existing) canvas.remove(existing);
        socketRef.current?.emit('board:op', { pageId: activePageIdRef.current, op: 'remove', objectId: entry.objectId, authorId: userId });
      } else {
        if (!existing) {
          const [obj] = await util.enlivenObjects([entry.after]);
          obj.id = entry.objectId;
          obj.authorId = userId;
          canvas.add(obj);
          socketRef.current?.emit('board:op', { pageId: activePageIdRef.current, op: 'add', objectId: entry.objectId, authorId: userId, data: entry.after });
        }
      }
    } else if (entry.op === 'remove') {
      if (goingBack) {
        if (!existing && entry.before) {
          const [obj] = await util.enlivenObjects([entry.before]);
          obj.id = entry.objectId;
          obj.authorId = userId;
          canvas.add(obj);
          socketRef.current?.emit('board:op', { pageId: activePageIdRef.current, op: 'add', objectId: entry.objectId, authorId: userId, data: entry.before });
        }
      } else {
        if (existing) canvas.remove(existing);
        socketRef.current?.emit('board:op', { pageId: activePageIdRef.current, op: 'remove', objectId: entry.objectId, authorId: userId });
      }
    } else if (entry.op === 'modify') {
      if (!existing) return; // peer already removed this object - don't resurrect state onto nothing
      const target = goingBack ? entry.before : entry.after;
      if (target) {
        existing.set(target);
        existing.setCoords();
        socketRef.current?.emit('board:op', { pageId: activePageIdRef.current, op: 'modify', objectId: entry.objectId, authorId: userId, data: target });
      }
    }
    canvas.requestRenderAll();
  };

  // ---- Image / PDF upload ----
  const backendOrigin = (process.env.REACT_APP_SOCKET_URL || 'http://localhost:5000').replace(/\/$/, '');

  const uploadFile = async (file) => {
    const form = new FormData();
    form.append('file', file);
    const { data } = await client.post('/board/upload', form);
    return `${backendOrigin}${data.url}`;
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const url = await uploadFile(file);
    const canvas = fabricRef.current;
    const img = await FabricImage.fromURL(url, { crossOrigin: 'anonymous' });
    img.set({ left: 100, top: 100, originX: 'left', originY: 'top' });
    tagObject(img);
    canvas.add(img);
    canvas.setActiveObject(img);
    emitLocalOp('add', img);
  };

  // ---- PDF side panel ----
  const loadPdfPageIntoCanvas = async (pageKeyToLoad) => {
    const canvas = pdfFabricRef.current;
    if (!canvas) return;
    isApplyingRemoteRef.current = true;
    try {
      canvas.clear();
      canvas.backgroundColor = '#ffffff';
      const stored = pdfPagesDataRef.current.get(pageKeyToLoad);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.width && parsed.height) canvas.setDimensions({ width: parsed.width, height: parsed.height });
        if (parsed.objects?.length) await canvas.loadFromJSON(parsed);
      }
    } finally {
      isApplyingRemoteRef.current = false;
    }
    canvas.requestRenderAll();
  };

  const goToPdfPage = async (docId, index) => {
    const canvas = pdfFabricRef.current;
    if (canvas && activePdfPageKeyRef.current) {
      pdfPagesDataRef.current.set(activePdfPageKeyRef.current, JSON.stringify(canvas.toObject(['id', 'authorId'])));
    }
    const newKey = pdfPageKey(docId, index);
    activePdfPageKeyRef.current = newKey;
    setActivePdfDocId(docId);
    setPdfPageIndex(index);
    setPdfZoom(1);
    await loadPdfPageIntoCanvas(newKey);
  };

  const pdfPrevPage = () => {
    if (pdfPageIndex > 0) goToPdfPage(activePdfDocId, pdfPageIndex - 1);
  };
  const pdfNextPage = () => {
    const doc = pdfDocs.find((d) => d.docId === activePdfDocId);
    if (doc && pdfPageIndex + 1 < doc.pageCount) goToPdfPage(activePdfDocId, pdfPageIndex + 1);
  };
  const pdfZoomIn = () => setPdfZoom((z) => Math.min(PDF_ZOOM_MAX, +(z + PDF_ZOOM_STEP).toFixed(2)));
  const pdfZoomOut = () => setPdfZoom((z) => Math.max(PDF_ZOOM_MIN, +(z - PDF_ZOOM_STEP).toFixed(2)));

  const buildPdfPageScene = async (rasterUrl) => {
    const bg = await FabricImage.fromURL(rasterUrl, { crossOrigin: 'anonymous' });
    bg.set({ left: 0, top: 0, originX: 'left', originY: 'top', selectable: false, evented: false, id: uid(), authorId: userId });
    return { width: bg.width, height: bg.height, objects: [bg.toObject(['id', 'authorId'])] };
  };

  const handlePdfUpload = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;

    setPdfUploading(true);
    try {
      const buf = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
      const docId = uid();
      const name = file.name.replace(/\.pdf$/i, '');

      for (let i = 0; i < pdf.numPages; i++) {
        const page = await pdf.getPage(i + 1);
        const viewport = page.getViewport({ scale: PDF_RENDER_SCALE });
        const offscreen = document.createElement('canvas');
        offscreen.width = viewport.width;
        offscreen.height = viewport.height;
        await page.render({ canvasContext: offscreen.getContext('2d'), viewport }).promise;

        const blob = await new Promise((resolve) => offscreen.toBlob(resolve, 'image/png'));
        const url = await uploadFile(new File([blob], `pdf-page-${i + 1}.png`, { type: 'image/png' }));
        const scene = await buildPdfPageScene(url);
        pdfPagesDataRef.current.set(pdfPageKey(docId, i), JSON.stringify(scene));
      }

      const newDoc = { docId, name, pageCount: pdf.numPages };
      pdfDocsRef.current = [...pdfDocsRef.current, newDoc];
      setPdfDocs(pdfDocsRef.current);
      setShowPdfPanel(true);
      await goToPdfPage(docId, 0);
      await saveBoardState();
      socketRef.current?.emit('pdf:doc-added');
    } finally {
      setPdfUploading(false);
    }
  };

  // ---- Save / export ----
  const serializeActivePdfPage = () => {
    const canvas = pdfFabricRef.current;
    if (!canvas || !activePdfPageKeyRef.current) return;
    pdfPagesDataRef.current.set(activePdfPageKeyRef.current, JSON.stringify(canvas.toObject(['id', 'authorId'])));
  };

  const saveBoardState = async () => {
    serializeActivePage();
    serializeActivePdfPage();
    const pagesPayload = pages.map((p) => ({ id: p.id, name: p.name, json: pagesDataRef.current.get(p.id) || emptySceneJson() }));
    const pdfPagesPayload = pdfDocsRef.current.flatMap((d) =>
      Array.from({ length: d.pageCount }, (_, i) => {
        const id = pdfPageKey(d.docId, i);
        return { id, name: `${d.name} p${i + 1}`, json: pdfPagesDataRef.current.get(id) || emptySceneJson() };
      })
    );
    await client.patch(`/sessions/${sessionId}/board-state`, {
      pages: [...pagesPayload, ...pdfPagesPayload],
      activePageId: activePageIdRef.current
    });
  };

  const scheduleAutosave = () => {
    clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(saveBoardState, AUTOSAVE_DELAY);
  };

  const exportPng = () => {
    const canvas = fabricRef.current;
    const dataUrl = canvas.toDataURL({ format: 'png', multiplier: 1 });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'smartboard-page.png';
    a.click();
  };

  const exportPdf = async () => {
    serializeActivePage();
    const doc = new jsPDF({ orientation: 'landscape', unit: 'px', format: [CANVAS_W, CANVAS_H] });
    const offscreen = new Canvas(document.createElement('canvas'), { width: CANVAS_W, height: CANVAS_H, backgroundColor: '#ffffff' });

    for (let i = 0; i < pages.length; i++) {
      const json = pagesDataRef.current.get(pages[i].id);
      offscreen.clear();
      offscreen.backgroundColor = '#ffffff';
      if (json) {
        const parsed = JSON.parse(json);
        if (parsed.objects?.length) await offscreen.loadFromJSON(parsed);
      }
      offscreen.renderAll();
      const dataUrl = offscreen.toDataURL({ format: 'png' });
      if (i > 0) doc.addPage([CANVAS_W, CANVAS_H], 'landscape');
      doc.addImage(dataUrl, 'PNG', 0, 0, CANVAS_W, CANVAS_H);
    }
    offscreen.dispose();
    doc.save('smartboard.pdf');
  };

  // ---- Clear board ----
  const clearCurrentPage = () => {
    const canvas = fabricRef.current;
    canvas.clear();
    canvas.backgroundColor = '#ffffff';
    socketRef.current?.emit('board:op', { pageId: activePageIdRef.current, op: 'clear', objectId: null, authorId: userId });
    canvas.requestRenderAll();
  };

  const clearAllPages = () => {
    clearCurrentPage();
    pages.forEach((p) => {
      if (p.id !== activePageId) {
        pagesDataRef.current.set(p.id, emptySceneJson());
        socketRef.current?.emit('board:op', { pageId: p.id, op: 'clear', objectId: null, authorId: userId });
      }
    });
  };

  // ---- Teacher controls ----
  const patchTeacher = async (body) => {
    try {
      const { data: session } = await client.patch(`/sessions/${sessionId}/teacher`, body);
      setPermissionsState({ teacherId: session.teacherId, locked: session.locked, studentCanDraw: session.studentCanDraw });
    } catch (err) {
      console.error('Failed to update teacher state', err);
    }
  };

  // ---- Screen sharing (unchanged from before) ----
  const destroyPeer = () => {
    if (peerRef.current) {
      peerRef.current.destroy();
      peerRef.current = null;
    }
  };
  const stopReceiving = () => {
    destroyPeer();
    if (videoRef.current) videoRef.current.srcObject = null;
    setRemoteSharing(false);
  };
  const stopSharingLocalStream = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
  };
  const startShare = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      localStreamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      destroyPeer();
      const peer = new SimplePeer({ initiator: true, trickle: true, stream });
      peerRef.current = peer;
      peer.on('signal', (data) => socketRef.current.emit('screenshare:signal', { data }));
      peer.on('close', () => stopShare());
      peer.on('error', () => stopShare());
      stream.getVideoTracks()[0].addEventListener('ended', () => stopShare());
      socketRef.current.emit('screenshare:start');
      setSharing(true);
    } catch {
      // user cancelled the share picker or denied permission
    }
  };
  const stopShare = () => {
    stopSharingLocalStream();
    destroyPeer();
    if (videoRef.current) videoRef.current.srcObject = null;
    socketRef.current && socketRef.current.emit('screenshare:stop');
    setSharing(false);
  };

  // ---- Voice call: manual join, bidirectional audio. Since either side can click
  // "Join call" first, the peer connection is only actually established once BOTH
  // sides have joined (tracked via peerInCallRef); a deterministic tie-break (lower
  // userId initiates) avoids both sides racing to create competing offers.
  const destroyVoicePeer = () => {
    if (voicePeerRef.current) {
      voicePeerRef.current.destroy();
      voicePeerRef.current = null;
    }
  };
  const stopLocalAudioStream = () => {
    if (localAudioStreamRef.current) {
      localAudioStreamRef.current.getTracks().forEach((t) => t.stop());
      localAudioStreamRef.current = null;
    }
  };
  const teardownVoiceConnection = () => {
    destroyVoicePeer();
    if (remoteAudioElRef.current) remoteAudioElRef.current.srcObject = null;
    setVoiceConnected(false);
  };

  const maybeEstablishVoiceCall = () => {
    if (!inCallRef.current || !peerInCallRef.current || voicePeerRef.current || !localAudioStreamRef.current) return;
    const isInitiator = userId < remoteUserIdRef.current;
    const peer = new SimplePeer({ initiator: isInitiator, trickle: true, stream: localAudioStreamRef.current });
    voicePeerRef.current = peer;
    peer.on('signal', (data) => socketRef.current.emit('voice:signal', { data }));
    peer.on('stream', (stream) => {
      if (remoteAudioElRef.current) remoteAudioElRef.current.srcObject = stream;
      setVoiceConnected(true);
    });
    peer.on('close', () => teardownVoiceConnection());
    peer.on('error', () => teardownVoiceConnection());
  };

  const joinCall = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localAudioStreamRef.current = stream;
      inCallRef.current = true;
      setInCall(true);
      setMicMuted(false);
      socketRef.current.emit('voice:join', { userId });
      maybeEstablishVoiceCall();
    } catch {
      // user denied microphone permission
    }
  };

  const leaveCall = () => {
    teardownVoiceConnection();
    stopLocalAudioStream();
    socketRef.current && socketRef.current.emit('voice:leave');
    inCallRef.current = false;
    setInCall(false);
  };

  const toggleMute = () => {
    const track = localAudioStreamRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMicMuted(!track.enabled);
  };

  // ---- Mount: create canvas + socket ----
  useEffect(() => {
    const canvas = new Canvas(canvasElRef.current, { width: CANVAS_W, height: CANVAS_H, backgroundColor: '#ffffff' });
    fabricRef.current = canvas;
    window.__debugCanvas = canvas;
    pagesDataRef.current.set('page-1', emptySceneJson());
    activePageIdRef.current = 'page-1';

    // Separate Fabric instance for the PDF side panel: pen/highlighter/eraser only
    // (no shapes/text/multi-page chrome), synced via the same board:op relay under
    // "pdf:<docId>:<pageIndex>" pageIds so no backend changes were needed.
    const pdfCanvas = new Canvas(pdfCanvasElRef.current, { width: CANVAS_W, height: CANVAS_H, backgroundColor: '#ffffff' });
    pdfFabricRef.current = pdfCanvas;

    pdfCanvas.on('object:added', (e) => {
      if (isApplyingRemoteRef.current || isUndoRedoRef.current) return;
      const obj = e.target;
      if (obj.__drafting) return;
      tagObject(obj);
      emitLocalOp('add', obj, undefined, activePdfPageKeyRef.current);
    });
    pdfCanvas.on('object:removed', (e) => {
      if (isApplyingRemoteRef.current || isUndoRedoRef.current) return;
      emitLocalOp('remove', e.target, { before: e.target.toObject(['id', 'authorId']) }, activePdfPageKeyRef.current);
    });
    pdfCanvas.on('object:modified', (e) => {
      if (isApplyingRemoteRef.current || isUndoRedoRef.current) return;
      const obj = e.target;
      if (!obj.id) return;
      emitLocalOp('modify', obj, undefined, activePdfPageKeyRef.current);
    });
    pdfCanvas.on('mouse:down', (opt) => {
      if (isLockedForMe()) return;
      if (toolRef.current === 'eraser' && eraserModeRef.current === 'stroke') {
        const target = pdfCanvas.findTarget(opt.e);
        if (target && target.selectable && (isTeacherRef.current || !target.authorId || target.authorId === userId)) {
          pdfCanvas.remove(target);
        }
      }
    });

    canvas.on('object:added', (e) => {
      if (isApplyingRemoteRef.current || isUndoRedoRef.current) return;
      const obj = e.target;
      if (obj.__drafting) return;
      tagObject(obj);
      emitLocalOp('add', obj);
    });

    canvas.on('object:removed', (e) => {
      if (isApplyingRemoteRef.current || isUndoRedoRef.current) return;
      emitLocalOp('remove', e.target, { before: e.target.toObject(['id', 'authorId']) });
    });

    canvas.on('object:modified', (e) => {
      if (isApplyingRemoteRef.current || isUndoRedoRef.current) return;
      const obj = e.target;
      if (!obj.id) return;
      emitLocalOp('modify', obj, { before: preModifyRef.current });
      preModifyRef.current = null;
    });

    canvas.on('text:changed', (e) => {
      const obj = e.target;
      clearTimeout(textDebounceRef.current);
      textDebounceRef.current = setTimeout(() => {
        if (obj.id) emitLocalOp('modify', obj);
      }, 400);
    });

    canvas.on('mouse:down', (opt) => {
      if (isLockedForMe()) return;
      if (spacePressedRef.current) {
        panningRef.current = true;
        lastPanPointRef.current = { x: opt.e.clientX, y: opt.e.clientY };
        return;
      }
      if (opt.target) preModifyRef.current = opt.target.toObject(['id', 'authorId']);

      const t = toolRef.current;
      if (t === 'eraser' && eraserModeRef.current === 'stroke') {
        const target = canvas.findTarget(opt.e);
        if (target && (isTeacherRef.current || !target.authorId || target.authorId === userId)) {
          canvas.remove(target);
        }
        return;
      }
      if (SHAPE_TOOLS.includes(t)) {
        const p = canvas.getScenePoint(opt.e);
        let obj;
        const common = { left: p.x, top: p.y, stroke: colorRef.current, strokeWidth: thicknessRef.current, fill: fillEnabledRef.current ? fillColorRef.current : 'transparent' };
        if (t === 'rectangle') obj = new Rect({ ...common, width: 1, height: 1 });
        else if (t === 'circle') obj = new Circle({ ...common, radius: 1 });
        else if (t === 'line') obj = new Line([p.x, p.y, p.x + 1, p.y + 1], { stroke: colorRef.current, strokeWidth: thicknessRef.current });
        else if (t === 'arrow') obj = new Path(arrowPath(), { left: p.x, top: p.y, stroke: colorRef.current, strokeWidth: thicknessRef.current, fill: 'transparent', scaleX: 0.01, scaleY: 0.01 });
        obj.__drafting = true;
        obj.selectable = false;
        obj.evented = false;
        shapeDraftRef.current = { obj, startX: p.x, startY: p.y, tool: t };
        canvas.add(obj);
      } else if (t === 'text') {
        const p = canvas.getScenePoint(opt.e);
        const textObj = new IText('Text', { left: p.x, top: p.y, fontSize: fontSizeRef.current, fontWeight: boldRef.current ? 'bold' : 'normal', fill: colorRef.current });
        tagObject(textObj);
        canvas.add(textObj);
        canvas.setActiveObject(textObj);
        textObj.enterEditing();
        setTool('select');
      }
    });

    canvas.on('mouse:move', (opt) => {
      if (panningRef.current) {
        const last = lastPanPointRef.current;
        const dx = opt.e.clientX - last.x;
        const dy = opt.e.clientY - last.y;
        const vpt = canvas.viewportTransform;
        vpt[4] += dx;
        vpt[5] += dy;
        canvas.requestRenderAll();
        lastPanPointRef.current = { x: opt.e.clientX, y: opt.e.clientY };
        return;
      }
      const draft = shapeDraftRef.current;
      if (!draft) return;
      const p = canvas.getScenePoint(opt.e);
      const { obj, startX, startY, tool: dt } = draft;
      if (dt === 'rectangle') {
        obj.set({ width: Math.abs(p.x - startX), height: Math.abs(p.y - startY), left: Math.min(p.x, startX), top: Math.min(p.y, startY) });
      } else if (dt === 'circle') {
        obj.set({ radius: Math.max(Math.abs(p.x - startX), Math.abs(p.y - startY)) / 2, left: Math.min(p.x, startX), top: Math.min(p.y, startY) });
      } else if (dt === 'line') {
        obj.set({ x2: p.x, y2: p.y });
      } else if (dt === 'arrow') {
        const dx = p.x - startX;
        const dy = p.y - startY;
        const len = Math.hypot(dx, dy) || 1;
        obj.set({ scaleX: len / 100, angle: (Math.atan2(dy, dx) * 180) / Math.PI });
      }
      canvas.requestRenderAll();
    });

    canvas.on('mouse:up', () => {
      if (panningRef.current) {
        panningRef.current = false;
        return;
      }
      const draft = shapeDraftRef.current;
      if (!draft) return;
      const { obj } = draft;
      obj.selectable = true;
      obj.evented = true;
      delete obj.__drafting;
      obj.setCoords();
      tagObject(obj);
      emitLocalOp('add', obj);
      shapeDraftRef.current = null;
      canvas.requestRenderAll();
    });

    canvas.on('mouse:wheel', (opt) => {
      const delta = opt.e.deltaY;
      let zoom = canvas.getZoom();
      zoom *= 0.999 ** delta;
      zoom = Math.min(Math.max(zoom, 0.2), 5);
      canvas.zoomToPoint({ x: opt.e.offsetX, y: opt.e.offsetY }, zoom);
      opt.e.preventDefault();
      opt.e.stopPropagation();
    });

    canvas.on('selection:created', () => setHasSelection(true));
    canvas.on('selection:updated', () => setHasSelection(true));
    canvas.on('selection:cleared', () => setHasSelection(false));

    const onKeyDown = (e) => {
      if (e.code === 'Space') spacePressedRef.current = true;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); redo(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && document.activeElement === document.body) {
        const active = canvas.getActiveObject();
        if (active) canvas.remove(active);
      }
    };
    const onKeyUp = (e) => { if (e.code === 'Space') spacePressedRef.current = false; };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // ---- socket wiring ----
    const socket = io(process.env.REACT_APP_SOCKET_URL || 'http://localhost:5000');
    socketRef.current = socket;
    socket.emit('whiteboard:join', { roomId, userId, anonymousTeaching });

    socket.on('board:full-state', async ({ pages: savedPages, activePageId: savedActiveId }) => {
      if (savedPages?.length) {
        const whiteboardPages = savedPages.filter((p) => !isPdfPageKey(p.id));
        const pdfSavedPages = savedPages.filter((p) => isPdfPageKey(p.id));

        if (whiteboardPages.length) {
          pagesDataRef.current = new Map(whiteboardPages.map((p) => [p.id, p.json]));
          setPages(whiteboardPages.map((p) => ({ id: p.id, name: p.name })));
          const startId = whiteboardPages.some((p) => p.id === savedActiveId) ? savedActiveId : whiteboardPages[0].id;
          activePageIdRef.current = startId;
          setActivePageId(startId);
          await loadPageIntoCanvas(startId);
        }

        if (pdfSavedPages.length) {
          pdfPagesDataRef.current = new Map(pdfSavedPages.map((p) => [p.id, p.json]));
          const docsByDocId = new Map();
          pdfSavedPages.forEach((p) => {
            const parsed = parsePdfPageKey(p.id);
            if (!parsed) return;
            const baseName = p.name.replace(/ p\d+$/, '');
            const pageCount = Math.max(docsByDocId.get(parsed.docId)?.pageCount || 0, parsed.index + 1);
            docsByDocId.set(parsed.docId, { docId: parsed.docId, name: baseName, pageCount });
          });
          const docs = Array.from(docsByDocId.values());
          setPdfDocs(docs);
          if (docs.length) await goToPdfPage(docs[0].docId, 0);
        }
      }
      fullStateAppliedRef.current = true;
      const queued = pendingOpsRef.current;
      pendingOpsRef.current = [];
      for (const op of queued) await handleIncomingOp(op);
    });

    socket.on('board:op', (op) => handleIncomingOp(op));
    socket.on('board:follow-page', ({ pageId }) => switchPage(pageId, { broadcast: false }));
    socket.on('board:permissions-changed', (perms) => setPermissionsState(perms));

    // A peer uploaded a PDF: pull the now-persisted pages from the DB rather than
    // streaming the whole raster set over the socket, and merge in any doc(s) we
    // don't already know about.
    socket.on('pdf:doc-added', async () => {
      try {
        const { data: session } = await client.get(`/sessions/${sessionId}`);
        const pdfSavedPages = (session.boardState?.pages || []).filter((p) => isPdfPageKey(p.id));
        if (!pdfSavedPages.length) return;

        pdfSavedPages.forEach((p) => {
          if (!pdfPagesDataRef.current.has(p.id)) pdfPagesDataRef.current.set(p.id, p.json);
        });

        const docsByDocId = new Map(pdfDocsRef.current.map((d) => [d.docId, d]));
        pdfSavedPages.forEach((p) => {
          const parsed = parsePdfPageKey(p.id);
          if (!parsed) return;
          const baseName = p.name.replace(/ p\d+$/, '');
          const pageCount = Math.max(docsByDocId.get(parsed.docId)?.pageCount || 0, parsed.index + 1);
          docsByDocId.set(parsed.docId, { docId: parsed.docId, name: baseName, pageCount });
        });
        pdfDocsRef.current = Array.from(docsByDocId.values());
        setPdfDocs(pdfDocsRef.current);
        if (!activePdfPageKeyRef.current && pdfDocsRef.current.length) {
          await goToPdfPage(pdfDocsRef.current[0].docId, 0);
        }
      } catch (err) {
        console.error('Failed to sync newly-added PDF', err);
      }
    });

    socket.on('whiteboard:browser-nav', ({ url }) => {
      // Popup blockers only allow window.open() in direct response to a click, so the
      // peer just gets the link surfaced with a button they click themselves.
      setSharedUrl(url);
    });

    socket.on('screenshare:start', () => {
      destroyPeer();
      const peer = new SimplePeer({ initiator: false, trickle: true });
      peerRef.current = peer;
      peer.on('signal', (data) => socket.emit('screenshare:signal', { data }));
      peer.on('stream', (stream) => {
        if (videoRef.current) videoRef.current.srcObject = stream;
        setRemoteSharing(true);
      });
      peer.on('close', () => stopReceiving());
      peer.on('error', () => stopReceiving());
    });
    socket.on('screenshare:signal', ({ data }) => { peerRef.current && peerRef.current.signal(data); });
    socket.on('screenshare:stop', () => stopReceiving());

    socket.on('voice:join', ({ userId: remoteId }) => {
      remoteUserIdRef.current = remoteId;
      peerInCallRef.current = true;
      setRemoteInCall(true);
      maybeEstablishVoiceCall();
    });
    socket.on('voice:signal', ({ data }) => { voicePeerRef.current && voicePeerRef.current.signal(data); });
    socket.on('voice:leave', () => {
      peerInCallRef.current = false;
      setRemoteInCall(false);
      teardownVoiceConnection();
    });

    fullStateAppliedRef.current = false;

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      clearTimeout(autosaveTimerRef.current);
      clearTimeout(textDebounceRef.current);
      socket.disconnect();
      destroyPeer();
      stopSharingLocalStream();
      destroyVoicePeer();
      stopLocalAudioStream();
      canvas.dispose();
      pdfCanvas.dispose();
    };
  }, [roomId]);

  useEffect(() => {
    applyToolToCanvas(fabricRef.current);
    applyToolToCanvas(pdfFabricRef.current);
  }, [tool, color, thickness, eraserMode]);

  useEffect(() => {
    pdfFabricRef.current?.setZoom(pdfZoom);
    pdfFabricRef.current?.requestRenderAll();
  }, [pdfZoom]);

  useEffect(() => {
    scheduleAutosave();
  }, [tool]);

  const togglePointer = () => {
    setPointerActive((v) => {
      const next = !v;
      if (next) setTool('select');
      return next;
    });
  };

  const duplicateSelection = async () => {
    const canvas = fabricRef.current;
    const active = canvas.getActiveObject();
    if (!active) return;
    const clone = await active.clone();
    clone.set({ left: (active.left || 0) + 10, top: (active.top || 0) + 10 });
    tagObject(clone);
    canvas.add(clone);
    canvas.setActiveObject(clone);
    emitLocalOp('add', clone);
  };

  const deleteSelection = () => {
    const canvas = fabricRef.current;
    const active = canvas.getActiveObject();
    if (active) canvas.remove(active);
  };

  const navigateBrowser = (e) => {
    e.preventDefault();
    if (!browserUrl) return;
    const url = /^https?:\/\//i.test(browserUrl) ? browserUrl : `https://${browserUrl}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setSharedUrl(url);
    socketRef.current.emit('whiteboard:browser-nav', { url });
  };

  const openSharedUrl = () => window.open(sharedUrl, '_blank', 'noopener,noreferrer');

  const isTeacher = !!permissions.teacherId && permissions.teacherId === userId;
  const locked = isLockedForMe();
  const currentPdfDoc = pdfDocs.find((d) => d.docId === activePdfDocId) || null;

  return (
    <div className="smart-board">
      <div className="call-bar">
        <span>
          {inCall
            ? voiceConnected ? '🟢 Connected on call' : remoteInCall ? '🟡 Connecting...' : '⏳ Waiting for the other participant to join...'
            : remoteInCall ? '📞 The other participant is on a call - join to talk' : '⚪ Not on a call'}
        </span>
        <button className={inCall ? 'active' : ''} onClick={inCall ? leaveCall : joinCall}>
          {inCall ? '📴 Leave call' : '📞 Join call'}
        </button>
        {inCall && (
          <button className={micMuted ? 'active' : ''} onClick={toggleMute}>
            {micMuted ? '🔇 Unmute' : '🎙️ Mute'}
          </button>
        )}
        <audio ref={remoteAudioElRef} autoPlay />
      </div>

      <div className="board-layout">
        <aside className="board-sidebar">
          <div className="teacher-bar">
            <span className="teacher-bar-status">
              {permissions.teacherId
                ? isTeacher ? '🎓 You are the teacher' : '🔒 Teacher has claimed board control'
                : '🤝 No teacher claimed - both can draw freely'}
            </span>
            <label className={`teacher-toggle${isTeacher ? ' active' : ''}`}>
              <input
                type="checkbox"
                checked={isTeacher}
                disabled={!!permissions.teacherId && !isTeacher}
                onChange={() => patchTeacher({ action: isTeacher ? 'release' : 'claim' })}
              />
              <span className="teacher-toggle-track"><span className="teacher-toggle-thumb" /></span>
              Teacher mode
            </label>
            {isTeacher && (
              <div className="teacher-bar-actions">
                <button onClick={() => patchTeacher({ locked: !permissions.locked })}>
                  {permissions.locked ? '🔓 Unlock board' : '🔐 Lock board'}
                </button>
                <button onClick={() => patchTeacher({ studentCanDraw: !permissions.studentCanDraw })}>
                  {permissions.studentCanDraw ? '🚫 Revoke drawing' : '✅ Allow drawing'}
                </button>
              </div>
            )}
            <button className={`pointer-btn${pointerActive ? ' active' : ''}`} onClick={togglePointer}>👉 Pointer</button>
          </div>

          <div className="toolbar">
            <div className="toolbar-group">
              {TOOLS.map((t) => (
                <button
                  key={t}
                  className={`tool-btn${tool === t ? ' active' : ''}`}
                  disabled={locked}
                  title={TOOL_LABELS[t]}
                  onClick={() => setTool(t)}
                >
                  <span className="tool-icon">{TOOL_ICONS[t]}</span>
                  <span className="tool-label">{TOOL_LABELS[t]}</span>
                </button>
              ))}
            </div>

            {hasSelection && (
              <div className="toolbar-group">
                <button className="tool-btn" onClick={duplicateSelection}><span className="tool-icon">📋</span><span className="tool-label">Duplicate</span></button>
                <button className="tool-btn" onClick={deleteSelection}><span className="tool-icon">🗑️</span><span className="tool-label">Delete</span></button>
              </div>
            )}

            <div className="toolbar-group">
              <button className="tool-btn" onClick={undo}><span className="tool-icon">↩️</span><span className="tool-label">Undo</span></button>
              <button className="tool-btn" onClick={redo}><span className="tool-icon">↪️</span><span className="tool-label">Redo</span></button>
            </div>

            <div className="toolbar-group">
              <button className="tool-btn" onClick={addPage}><span className="tool-icon">➕</span><span className="tool-label">New page</span></button>
              <button className="tool-btn" onClick={clearCurrentPage} disabled={!!permissions.teacherId && !isTeacher}>
                <span className="tool-icon">🧹</span><span className="tool-label">Clear page</span>
              </button>
              <button className="tool-btn" onClick={clearAllPages} disabled={!!permissions.teacherId && !isTeacher}>
                <span className="tool-icon">🗑️</span><span className="tool-label">Clear all</span>
              </button>
            </div>

            <div className="toolbar-group">
              <button className="tool-btn" onClick={saveBoardState}><span className="tool-icon">💾</span><span className="tool-label">Save</span></button>
              <button className="tool-btn" onClick={exportPng}><span className="tool-icon">🖼️</span><span className="tool-label">Export PNG</span></button>
              <button className="tool-btn" onClick={exportPdf}><span className="tool-icon">📄</span><span className="tool-label">Export PDF</span></button>
            </div>

            <div className="toolbar-group">
              <label className="tool-btn file-btn">
                <span className="tool-icon">🖼️</span><span className="tool-label">Image</span>
                <input type="file" accept="image/png,image/jpeg" onChange={handleImageUpload} hidden />
              </label>
              <label className="tool-btn file-btn">
                <span className="tool-icon">📑</span>
                <span className="tool-label">{pdfUploading ? 'Uploading...' : 'PDF'}</span>
                <input type="file" accept="application/pdf" onChange={handlePdfUpload} hidden disabled={pdfUploading} />
              </label>
              {pdfDocs.length > 0 && (
                <button className="tool-btn" onClick={() => setShowPdfPanel((v) => !v)}>
                  <span className="tool-icon">👁️</span>
                  <span className="tool-label">{showPdfPanel ? 'Hide PDF' : 'Show PDF'}</span>
                </button>
              )}
            </div>

            <div className="toolbar-group">
              <button className={`tool-btn${showBrowser ? ' active' : ''}`} onClick={() => setShowBrowser((v) => !v)}>
                <span className="tool-icon">🌐</span><span className="tool-label">{showBrowser ? 'Hide browser' : 'Browse web'}</span>
              </button>
              <button className={`tool-btn${sharing ? ' active' : ''}`} onClick={sharing ? stopShare : startShare}>
                <span className="tool-icon">🖥️</span><span className="tool-label">{sharing ? 'Stop sharing' : 'Share screen'}</span>
              </button>
            </div>
          </div>

          {(tool === 'pen' || tool === 'highlighter' || tool === 'eraser' || tool === 'text' || SHAPE_TOOLS.includes(tool)) && (
          <div className="property-panel">
            {(tool === 'pen' || tool === 'highlighter' || tool === 'eraser' || SHAPE_TOOLS.includes(tool)) && (
              <>
                <div className="property-row">
                  {COLORS.map((c) => (
                    <button
                      key={c.value}
                      className="color-swatch"
                      title={c.name}
                      style={{ background: c.value, outline: color === c.value ? '2px solid #000' : 'none' }}
                      onClick={() => setColor(c.value)}
                    />
                  ))}
                </div>
                <div className="property-row">
                  {THICKNESSES.map((w) => (
                    <button key={w} className={thickness === w ? 'active' : ''} onClick={() => setThickness(w)}>
                      {w}px
                    </button>
                  ))}
                </div>
              </>
            )}
            {tool === 'eraser' && (
              <div className="property-row">
                <button className={eraserMode === 'pixel' ? 'active' : ''} onClick={() => setEraserMode('pixel')}>🧽 Pixel</button>
                <button className={eraserMode === 'stroke' ? 'active' : ''} onClick={() => setEraserMode('stroke')}>🩹 Stroke</button>
              </div>
            )}
            {SHAPE_TOOLS.includes(tool) && (
              <>
                <label className="property-row">
                  <input type="checkbox" checked={fillEnabled} onChange={(e) => setFillEnabled(e.target.checked)} /> Fill
                </label>
                {fillEnabled && (
                  <div className="property-row">
                    {COLORS.map((c) => (
                      <button
                        key={`fill-${c.value}`}
                        className="color-swatch"
                        style={{ background: c.value, outline: fillColor === c.value ? '2px solid #000' : 'none' }}
                        onClick={() => setFillColor(c.value)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
            {tool === 'text' && (
              <>
                <div className="property-row">
                  <input
                    type="range"
                    min={14}
                    max={48}
                    value={fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value))}
                  />
                  <span>{fontSize}px</span>
                  <button className={bold ? 'active' : ''} onClick={() => setBold((b) => !b)}>𝐁 Bold</button>
                </div>
                <div className="property-row">
                  {COLORS.map((c) => (
                    <button
                      key={c.value}
                      className="color-swatch"
                      style={{ background: c.value, outline: color === c.value ? '2px solid #000' : 'none' }}
                      onClick={() => setColor(c.value)}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
          )}

          <div className="page-tabs">
            {pages.map((p) => (
              <div key={p.id} className={`page-tab${p.id === activePageId ? ' active' : ''}`}>
                <span onClick={() => switchPage(p.id)}>📄 {p.name}</span>
                <button onClick={() => { const name = prompt('Rename page', p.name); if (name) renamePage(p.id, name); }}>✎</button>
                {pages.length > 1 && <button onClick={() => deletePage(p.id)}>✕</button>}
              </div>
            ))}
          </div>
        </aside>

        <div className="board-body">
          <div className={`board-stage${sharing || remoteSharing ? ' has-stream' : ''}`}>
            <video ref={videoRef} autoPlay playsInline muted={sharing} />
            <canvas ref={canvasElRef} />
          </div>

          {showBrowser && (
            <div className="browser-panel">
              <form onSubmit={navigateBrowser}>
                <input
                  placeholder="https://example.com"
                  value={browserUrl}
                  onChange={(e) => setBrowserUrl(e.target.value)}
                />
                <button type="submit">🌐 Go (opens a new tab)</button>
              </form>
              {sharedUrl && (
                <div className="shared-link">
                  <span>{sharedUrl}</span>
                  <button onClick={openSharedUrl}>↗ Open in new tab</button>
                </div>
              )}
            </div>
          )}

          <div className={`pdf-panel${showPdfPanel ? '' : ' hidden'}`}>
            {currentPdfDoc && (
              <div className="pdf-panel-header">
                <strong>📑 {currentPdfDoc.name}</strong>
                <button onClick={pdfPrevPage} disabled={pdfPageIndex === 0}>◀ Prev</button>
                <span>Page {pdfPageIndex + 1} / {currentPdfDoc.pageCount}</span>
                <button onClick={pdfNextPage} disabled={pdfPageIndex + 1 >= currentPdfDoc.pageCount}>Next ▶</button>
                <button onClick={pdfZoomOut}>➖</button>
                <span>{Math.round(pdfZoom * 100)}%</span>
                <button onClick={pdfZoomIn}>➕</button>
                {pdfDocs.length > 1 && (
                  <select value={activePdfDocId || ''} onChange={(e) => goToPdfPage(e.target.value, 0)}>
                    {pdfDocs.map((d) => (
                      <option key={d.docId} value={d.docId}>{d.name}</option>
                    ))}
                  </select>
                )}
              </div>
            )}
            <div className="pdf-canvas-scroll">
              <canvas ref={pdfCanvasElRef} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
