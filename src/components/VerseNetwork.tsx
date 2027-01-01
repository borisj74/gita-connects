import { useCallback, useEffect, useMemo, useRef, useState, forwardRef, useImperativeHandle, type RefObject } from 'react';
import ReactFlow, {
  useNodesState,
  useEdgesState,
  Background,
  MarkerType,
  Panel,
  useReactFlow,
  useStore,
  useStoreApi,
  type Node,
  type Edge,
  type Connection as RFConnection,
  type NodeTypes,
  type EdgeTypes,
} from 'reactflow';
import 'reactflow/dist/style.css';
import { X, MousePointer2, Undo2, Redo2, BookOpen, CircleHelp, Link2, NotebookPen } from 'lucide-react';
import { verses, connections } from '../data/index.js';
import { expandableNeighbors, edgesJoining } from '../neighbors.js';
import { COL_SPACING, freeSpotNear, nextPlacementOrigin, ROW_SPACING } from '../placement.js';
import { cardGhost, type CardGhost } from './cardGhost.js';
import type { Spot, StudyDropZone } from './StudyPanel.js';
import { pickStarterSet } from '../starterSet.js';
import VerseNode from './VerseNode.js';
import ConnectionEdge from './ConnectionEdge.js';
import { captureCanvas, type CanvasImage } from '../exportNetwork.js';
import ConnectionDialog from './ConnectionDialog.js';
import ConnectionLine from './ConnectionLine.js';
import { ConnectTargetContext, type ConnectTarget } from './connectTarget.js';
import SnapBack from './SnapBack.js';
import ZoomControls from './ZoomControls.js';
import type { ConnectionTypeDef } from '../connectionTypes.js';
import type { Verse } from '../types.js';
import type { Concept } from '../concepts.js';
import { getTypeColor, getTypeLabel, isDirectionalType } from '../connectionTypes.js';
import { buildEdge } from '../buildEdge.js';
import { writeAutosave } from '../autosave.js';
import { ourWordsOn, reasonOf, withReason } from '../reasons.js';
import { placeVerses, withoutReason, withoutVerses, type Study } from '../study.js';
import { useMediaQuery } from '../hooks/useMediaQuery.js';
import './VerseNetwork.css';

interface VerseNetworkProps {
  onVerseSelect: (verseId: string) => void;
  selectedVerseId: string | null;
  /** Concept chip acting as a filter (App 23): non-matching cards fade back. */
  conceptFilter?: string | null;
  onConceptSelect?: (concept: string) => void;
  /** Verses with a personal note (App 29) and the way to open one. */
  noteVerseIds?: ReadonlySet<string>;
  onOpenNote?: (verseId: string) => void;
  activeFilters: Set<string>;
  onToggleFilter?: (type: string) => void;
  onNetworkVersesChange: (verses: Set<string>) => void;
  onNetworkEdgesChange?: (edges: Edge[]) => void;
  connectionTypes: ConnectionTypeDef[];
  onAddCustomType: (type: ConnectionTypeDef) => void;
  onHistoryChange?: (canUndo: boolean, canRedo: boolean) => void;
  /** The study on the canvas, or null: it shares the canvas's undo. */
  onStudyChange?: (study: Study | null) => void;
  /** Something a saved network holds has changed: a card, a connection or the study. */
  onContentChange?: () => void;
  /** Something was done or undone, so an offer to undo what came before it is out of date. */
  onHistoryMove?: () => void;
  /** The saved network an open study belongs to, for the autosave. */
  networkId?: string | null;
  /** The study panel, while it is open: cards can be dropped on it. */
  dropZone?: RefObject<StudyDropZone | null>;
  /** Start a study, from the empty canvas. */
  onNewStudy?: () => void;
  /** Autosave lifecycle: 'saving' while a write is pending, 'saved' after. */
  onAutosaveStatus?: (status: 'saving' | 'saved') => void;
  /** Hide the empty-state card (e.g. while a restore prompt is showing). */
  showEmptyState?: boolean;
  /** Hold back one-time tips (e.g. while the guided tour is showing). */
  hideHints?: boolean;
  /** Links the reader just removed (popover or Delete key), for an undo toast. */
  onEdgesRemoved?: (removed: { source: string; target: string; label: string }[]) => void;
  /** Whether the chapters sidebar is open — the empty state's copy depends on it. */
  sidebarOpen?: boolean;
  onOpenChapters?: () => void;
  /** Opens the keyboard shortcuts / help overlay from the ? button. */
  onShowHelp?: () => void;
  /** Open the guide to what each kind of connection means. */
  onShowConnectionGuide?: () => void;
  isMobile?: boolean;
  theme?: 'light' | 'dark';
  /** False while the night sky is open over the canvas: its shortcuts stand down. */
  active?: boolean;
}

export interface VerseNetworkRef {
  handleAutoArrange: () => void;
  handleClearAll: () => void;
  /** `loading` while a network is on its way onto the canvas. */
  getNetworkState: () => { nodes: Node[]; edges: Edge[]; study: Study | null; loading: boolean };
  loadNetwork: (nodes: Node[], edges: Edge[], study?: Study | null) => void;
  /** Make what is on the canvas a study, or stop it being one. Undo starts over. */
  setStudy: (study: Study | null) => void;
  /** Change the study. Typing in one `field` is a single step for undo. */
  editStudy: (edit: (study: Study) => Study, field?: string) => void;
  setLinkReason: (edgeId: string, text: string) => void;
  /** Give a verse a place in the study, and a card on the canvas if it has none. */
  dropVerse: (verseId: string, spot: Spot) => void;
  /** Remove a verse with its reason, its card and its lines. */
  removeFromStudy: (verseId: string) => void;
  removeEdgesByType?: (typeId: string) => void;
  undo: () => void;
  redo: () => void;
  focusNode: (verseId: string) => void;
  /** Focus a card and light it up for a moment. */
  pointOut: (verseId: string) => void;
  /** Render the whole canvas to a PNG data URL, framed to the cards. */
  captureImage: () => Promise<CanvasImage>;
  addVerse: (verseId: string) => void;
  /** Open the New connection dialog for two verses, adding either to the canvas if missing. */
  connectVerses: (fromId: string, toId: string) => void;
  /** Add a random starter set; returns its hub verse, or null if nothing was added. */
  addStarterSet: () => string | null;
  /** Change a connection's type in place (undoable); it redraws in the new colour. */
  retypeConnection: (edgeId: string, typeId: string) => void;
  addConnection: (
    fromId: string,
    toId: string,
    conn: { type: string; description: string; strength: number },
  ) => void;
}

/** Where a drag is, by mouse or by finger. */
function pointOf(event: React.MouseEvent | React.TouchEvent): { x: number; y: number } {
  const p = 'changedTouches' in event ? event.changedTouches[0] : event;
  return { x: p.clientX, y: p.clientY };
}

const nodeTypes: NodeTypes = {
  verseNode: VerseNode,
};

const edgeTypes: EdgeTypes = {
  connectionEdge: ConnectionEdge,
};

function pairKey(a: string, b: string): string {
  return [a, b].sort().join('::');
}

const CONNECT_HINT_KEY = 'gita-connects-connect-hint-dismissed';

// Scholarly links that arrive with a verse draw in this far apart...
const FAN_OUT_STEP_MS = 60;
// ...unless there are so many that the last would start later than this.
const FAN_OUT_MAX_MS = 900;

const VerseNetwork = forwardRef<VerseNetworkRef, VerseNetworkProps>(
  (
    {
      onVerseSelect,
      selectedVerseId,
      conceptFilter = null,
      onConceptSelect,
      noteVerseIds,
      onOpenNote,
      activeFilters,
      onNetworkVersesChange,
      onNetworkEdgesChange,
      connectionTypes,
      onAddCustomType,
      onHistoryChange,
      onStudyChange,
      onContentChange,
      onHistoryMove,
      networkId = null,
      dropZone,
      onNewStudy,
      onAutosaveStatus,
      showEmptyState = true,
      hideHints = false,
      onEdgesRemoved,
      sidebarOpen = true,
      onOpenChapters,
      onShowHelp,
      onShowConnectionGuide,
      isMobile = false,
      theme = 'light',
      active = true,
    },
    ref,
  ) => {
    const [nodes, setNodes, onNodesChange] = useNodesState([]);
    const [edges, setEdges, onEdgesChange] = useEdgesState([]);
    const [allEdges, setAllEdges] = useState<Edge[]>([]);
    const [networkVerses, setNetworkVerses] = useState<Set<string>>(new Set());
    const [study, setStudyState] = useState<Study | null>(null);
    const [pendingConnection, setPendingConnection] = useState<{
      source: string;
      target: string;
    } | null>(null);
    // A connection the reader just made: both verses pulse once in the
    // type's color (its line draws in through drawingIn below). Cleared once
    // the animation is over, so undo, filters and later redraws never replay it.
    const [justConnected, setJustConnected] = useState<{
      source: string;
      target: string;
      color: string;
    } | null>(null);
    useEffect(() => {
      if (!justConnected) return;
      const t = setTimeout(() => setJustConnected(null), 1600);
      return () => clearTimeout(t);
    }, [justConnected]);

    // Lines that draw themselves in, keyed by node pair, with each line's
    // start delay. A verse that arrives with scholarly links fans them out
    // one after another instead of dropping them all at once.
    const [drawingIn, setDrawingIn] = useState<Map<string, number> | null>(null);
    useEffect(() => {
      if (!drawingIn) return;
      const last = Math.max(0, ...drawingIn.values());
      const t = setTimeout(() => setDrawingIn(null), last + 1600);
      return () => clearTimeout(t);
    }, [drawingIn]);
    const drawIn = useCallback((links: { source: string; target: string }[]) => {
      const pairs = [...new Set(links.map((l) => pairKey(l.source, l.target)))];
      if (pairs.length === 0) return;
      // A big batch (starter set) tightens the spacing so the whole fan-out
      // still lands in under a second.
      const step = Math.min(FAN_OUT_STEP_MS, FAN_OUT_MAX_MS / pairs.length);
      setDrawingIn(new Map(pairs.map((p, i) => [p, Math.round(i * step)])));
    }, []);
    const expandRef = useRef<(verseId: string) => void>(() => {});
    const { fitView, setCenter, getViewport, setViewport } = useReactFlow();
    const flowStore = useStoreApi();

    // Mirror live state into refs so history snapshots avoid stale closures.
    const nodesRef = useRef(nodes);
    const allEdgesRef = useRef(allEdges);
    const netRef = useRef(networkVerses);
    const studyRef = useRef(study);
    const networkIdRef = useRef(networkId);
    useEffect(() => {
      studyRef.current = study;
      networkIdRef.current = networkId;
      nodesRef.current = nodes;
      allEdgesRef.current = allEdges;
      netRef.current = networkVerses;
    });

    type Snapshot = { nodes: Node[]; edges: Edge[]; verses: string[]; study: Study | null };
    const historyRef = useRef<{ past: Snapshot[]; future: Snapshot[] }>({
      past: [],
      future: [],
    });
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);

    const snapshot = useCallback(
      (): Snapshot => ({
        nodes: nodesRef.current,
        edges: allEdgesRef.current,
        verses: [...netRef.current],
        study: studyRef.current,
      }),
      [],
    );

    // The text being typed right now. A run of typing in one place is one step
    // to undo; a pause starts the next.
    const typingRef = useRef<{ field: string; at: number } | null>(null);

    // Record current state before a mutation so it can be undone.
    const commit = useCallback(() => {
      typingRef.current = null;
      const h = historyRef.current;
      h.past.push(snapshot());
      if (h.past.length > 100) h.past.shift();
      h.future = [];
      setCanUndo(true);
      setCanRedo(false);
      onHistoryMove?.();
    }, [snapshot, onHistoryMove]);

    const commitTyping = useCallback((field: string) => {
      const t = typingRef.current;
      const now = Date.now();
      if (t?.field !== field || now - t.at > 1500) commit();
      typingRef.current = { field, at: now };
    }, [commit]);

    const forgetHistory = useCallback(() => {
      typingRef.current = null;
      historyRef.current = { past: [], future: [] };
      setCanUndo(false);
      setCanRedo(false);
    }, []);

    const restore = useCallback(
      (snap: Snapshot) => {
        setNodes(snap.nodes);
        setAllEdges(snap.edges);
        setNetworkVerses(new Set(snap.verses));
        setStudyState(snap.study);
        typingRef.current = null;
      },
      [setNodes, setAllEdges],
    );

    const undo = useCallback(() => {
      const h = historyRef.current;
      if (h.past.length === 0) return;
      h.future.push(snapshot());
      restore(h.past.pop()!);
      setCanUndo(h.past.length > 0);
      setCanRedo(true);
      onHistoryMove?.();
    }, [snapshot, restore, onHistoryMove]);

    const redo = useCallback(() => {
      const h = historyRef.current;
      if (h.future.length === 0) return;
      h.past.push(snapshot());
      restore(h.future.pop()!);
      setCanRedo(h.future.length > 0);
      setCanUndo(true);
      onHistoryMove?.();
    }, [snapshot, restore, onHistoryMove]);

    useEffect(() => {
      onNetworkVersesChange(networkVerses);
    }, [networkVerses, onNetworkVersesChange]);

    useEffect(() => {
      onNetworkEdgesChange?.(allEdges);
    }, [allEdges, onNetworkEdgesChange]);

    useEffect(() => {
      onStudyChange?.(study);
    }, [study, onStudyChange]);

    // Cards get new objects whenever something is hovered or selected; only
    // which ones there are, and where, counts as a change.
    const cardsKey = useMemo(
      () => nodes.map((n) => `${n.id}:${Math.round(n.position.x)},${Math.round(n.position.y)}`).join('|'),
      [nodes],
    );
    useEffect(() => {
      onContentChange?.();
    }, [cardsKey, allEdges, study, onContentChange]);

    useEffect(() => {
      onHistoryChange?.(canUndo, canRedo);
    }, [canUndo, canRedo, onHistoryChange]);

    // Autosave: write the canvas shortly after it settles. An empty canvas
    // only clears the store once this session has actually held content —
    // otherwise the initial mount (run twice under StrictMode) would wipe a
    // restore that is still waiting for the user's answer.
    const hadContent = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
      if (nodes.length === 0 && !study && !hadContent.current) return;
      hadContent.current = true;
      onAutosaveStatus?.('saving');
      const t = setTimeout(() => {
        const id = networkIdRef.current;
        writeAutosave(
          nodesRef.current,
          allEdgesRef.current,
          studyRef.current && id ? { study: studyRef.current, networkId: id } : undefined,
        );
        onAutosaveStatus?.('saved');
      }, 800);
      return () => clearTimeout(t);
    }, [nodes, allEdges, study, networkId, onAutosaveStatus]);

    useEffect(() => {
      if (!active) return;
      const onKey = (e: KeyboardEvent) => {
        if (!(e.metaKey || e.ctrlKey)) return;
        if (e.key.toLowerCase() !== 'z') return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [undo, redo, active]);

    // One-time onboarding hint: handle-to-handle dragging is invisible until
    // you know it exists. Shown once there are 2+ verses, gone forever after
    // the first manual connection (or explicit dismiss).
    const [connectHintDismissed, setConnectHintDismissed] = useState(
      () => localStorage.getItem(CONNECT_HINT_KEY) === '1',
    );
    const dismissConnectHint = useCallback(() => {
      setConnectHintDismissed(true);
      try {
        localStorage.setItem(CONNECT_HINT_KEY, '1');
      } catch {
        // Hint just reappears next session — not worth surfacing.
      }
    }, []);

    // While a connection is dragged: which verse it came from, and which
    // card is under the pointer (or whose top dot it has snapped to). Any
    // card is a drop target, not just its dot.
    const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
    // Tap to connect: the card whose Connect button was tapped, waiting for
    // the reader to tap the other verse. No dragging, so it suits a phone.
    const [tapFrom, setTapFrom] = useState<string | null>(null);
    // The phone's Connect button: first tap picks where the link starts.
    const [pickingSource, setPickingSource] = useState(false);
    const tapping = pickingSource || !!tapFrom;
    const cancelTap = useCallback(() => {
      setTapFrom(null);
      setPickingSource(false);
    }, []);
    const toggleTapFrom = useCallback((id: string) => {
      setPickingSource(false);
      setTapFrom((cur) => (cur === id ? null : id));
    }, []);
    // A tapped card is the start (when picking one) or the other end.
    const tapCard = useCallback((id: string) => {
      if (pickingSource) {
        setPickingSource(false);
        setTapFrom(id);
        return;
      }
      if (tapFrom && tapFrom !== id) setPendingConnection({ source: tapFrom, target: id });
      setTapFrom(null);
    }, [pickingSource, tapFrom]);
    useEffect(() => {
      if (!tapping) return;
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          cancelTap();
        }
      };
      window.addEventListener('keydown', onKey, true);
      return () => window.removeEventListener('keydown', onKey, true);
    }, [tapping, cancelTap]);
    const [connectTarget, setConnectTarget] = useState<ConnectTarget>(null);
    const connectTargetRef = useRef<ConnectTarget>(null);
    const madeConnectionRef = useRef(false);
    const snappedNodeId = useStore((s) => s.connectionEndHandle?.nodeId ?? null);
    const pointerNodeIdRef = useRef<string | null>(null);
    // A drag that did not land: its line reels back, and a drop on the
    // verse's own card shakes that card.
    const [snapBack, setSnapBack] = useState<{
      from: string;
      x: number;
      y: number;
      reject: boolean;
      key: number;
    } | null>(null);
    const [shakeId, setShakeId] = useState<string | null>(null);
    useEffect(() => {
      if (!shakeId) return;
      const t = setTimeout(() => setShakeId(null), 450);
      return () => clearTimeout(t);
    }, [shakeId]);
    const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

    const updateConnectTarget = useCallback(() => {
      const from = connectingFrom;
      const id = pointerNodeIdRef.current ?? snappedNodeId;
      const next: ConnectTarget = from && id ? { id, valid: id !== from } : null;
      const prev = connectTargetRef.current;
      if (prev?.id === next?.id && prev?.valid === next?.valid) return;
      connectTargetRef.current = next;
      setConnectTarget(next);
    }, [connectingFrom, snappedNodeId]);

    useEffect(() => {
      updateConnectTarget();
    }, [updateConnectTarget]);

    useEffect(() => {
      if (!connectingFrom) return;
      const onMove = (e: PointerEvent) => {
        const card = document.elementFromPoint(e.clientX, e.clientY)?.closest('.react-flow__node');
        pointerNodeIdRef.current = card?.getAttribute('data-id') ?? null;
        updateConnectTarget();
      };
      window.addEventListener('pointermove', onMove);
      return () => window.removeEventListener('pointermove', onMove);
    }, [connectingFrom, updateConnectTarget]);

    // Either dot starts a link. React Flow reports a link begun on a top
    // (target) dot and dropped on a bottom (source) dot the other way round,
    // so remember which kind of dot the drag began on.
    const startedOnTargetRef = useRef(false);
    const onConnectStart = useCallback(
      (
        _event: React.MouseEvent | React.TouchEvent,
        { nodeId, handleType }: { nodeId: string | null; handleType: string | null },
      ) => {
        madeConnectionRef.current = false;
        pointerNodeIdRef.current = null;
        startedOnTargetRef.current = handleType === 'target';
        setConnectingFrom(nodeId);
      },
      [],
    );

    // The link always runs from the card the drag began on to the card it
    // was dropped on, whichever dots were used.
    const onConnect = useCallback((params: RFConnection) => {
      if (!params.source || !params.target) return;
      if (params.source === params.target) return;
      madeConnectionRef.current = true;
      dismissConnectHint();
      const [source, target] = startedOnTargetRef.current
        ? [params.target, params.source]
        : [params.source, params.target];
      setPendingConnection({ source, target });
    }, [dismissConnectHint]);

    // React Flow only connects when the drop lands on (or snaps to) a dot.
    // Finish the drop ourselves when it lands anywhere on another card, and
    // reel the line back when it lands nowhere useful.
    const onConnectEnd = useCallback((event: MouseEvent | TouchEvent) => {
      const from = connectingFrom;
      const target = connectTargetRef.current;
      setConnectingFrom(null);
      connectTargetRef.current = null;
      setConnectTarget(null);
      pointerNodeIdRef.current = null;
      if (!from || madeConnectionRef.current) return;

      if (target?.valid) {
        dismissConnectHint();
        setPendingConnection({ source: from, target: target.id });
        return;
      }
      if (reduceMotion) return;
      const reject = target?.id === from;
      if (reject) setShakeId(from);
      const point = 'changedTouches' in event ? event.changedTouches[0] : event;
      if (!point) return;
      setSnapBack({ from, x: point.clientX, y: point.clientY, reject, key: Date.now() });
    }, [connectingFrom, dismissConnectHint, reduceMotion]);

    // Types already linking the pair being connected; the dialog greys them
    // out instead of silently ignoring a duplicate.
    const linkedTypeIds = useMemo(() => {
      if (!pendingConnection) return [];
      const key = pairKey(pendingConnection.source, pendingConnection.target);
      return allEdges
        .filter((e) => pairKey(e.source, e.target) === key)
        .map((e) => (e.data?.typeId as string | undefined) ?? (e.label as string));
    }, [pendingConnection, allEdges]);

    const handleConfirmConnection = useCallback(
      ({
        typeId,
        description,
        strength,
        newType,
      }: {
        typeId: string;
        description: string;
        strength: number;
        newType?: ConnectionTypeDef;
      }) => {
        if (!pendingConnection) return;

        // Same pair + same type already connected — adding again would just
        // pile an invisible duplicate under the collapsed chip.
        const exists = allEdgesRef.current.some((e) => {
          const t = (e.data?.typeId as string | undefined) ?? (e.label as string);
          return t === typeId &&
            pairKey(e.source, e.target) === pairKey(pendingConnection.source, pendingConnection.target);
        });
        if (exists) {
          setPendingConnection(null);
          return;
        }
        commit();

        if (newType) {
          onAddCustomType(newType);
        }

        const effectiveTypes = newType
          ? [...connectionTypes, newType]
          : connectionTypes;

        const newEdge = buildEdge(
          {
            from: pendingConnection.source,
            to: pendingConnection.target,
            type: typeId,
            description,
            strength,
          },
          effectiveTypes,
          `user-${Date.now().toString(36)}`,
        );

        setAllEdges((eds) => [...eds, newEdge]);
        drawIn([newEdge]);
        setJustConnected({
          source: newEdge.source,
          target: newEdge.target,
          color: getTypeColor(effectiveTypes, typeId),
        });
        setPendingConnection(null);
      },
      [pendingConnection, connectionTypes, onAddCustomType, commit, drawIn],
    );

  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleRemoveNode = useCallback(
    (verseId: string) => {
      commit();
      setNodes((nds) => nds.filter((node) => node.id !== verseId));
      setAllEdges((eds) => eds.filter((edge) => edge.source !== verseId && edge.target !== verseId));
      setNetworkVerses((prev) => {
        const updated = new Set(prev);
        updated.delete(verseId);
        return updated;
      });
      setStudyState((s) => s && withoutVerses(s, new Set([verseId])));
      if (selectedVerseId === verseId) {
        onVerseSelect('');
      }
    },
    [selectedVerseId, onVerseSelect, setNodes, setAllEdges, commit],
  );

  // Off the canvas a verse keeps its reason, in case it comes back. Removed
  // from the study, it takes the reason with it. One undo brings back both.
  const removeFromStudy = useCallback((verseId: string) => {
    if (!netRef.current.has(verseId)) return;
    handleRemoveNode(verseId);
    setStudyState((s) => s && withoutReason(s, verseId));
  }, [handleRemoveNode]);

  const handleNodesDelete = useCallback(
    (deleted: Node[]) => {
      deleted.forEach((node) => handleRemoveNode(node.id));
    },
    [handleRemoveNode],
  );

  const handleClearAll = useCallback(() => {
    if (nodesRef.current.length === 0) return;
    commit();
    setNodes([]);
    setAllEdges([]);
    const gone = new Set(netRef.current);
    setNetworkVerses(new Set());
    setStudyState((s) => s && withoutVerses(s, gone));
    onVerseSelect('');
  }, [setNodes, setAllEdges, onVerseSelect, commit]);

  const handleAutoArrange = useCallback(async () => {
    // dagre is only needed here — load it on demand to keep it out of the
    // main bundle.
    const dagre = (await import('dagre')).default;
    commit();
    setNodes((nds) => {
      if (nds.length === 0) return nds;

      const NODE_W = 320;
      const NODE_H = 340;
      // Extra breathing room so cards never crowd each other.
      const GAP_X = 90;
      const GAP_Y = 80;

      const g = new dagre.graphlib.Graph();
      g.setGraph({ rankdir: 'TB', nodesep: 100, ranksep: 150, marginx: 120, marginy: 120 });
      g.setDefaultEdgeLabel(() => ({}));

      nds.forEach((node) => {
        // Pad measured size so dagre reserves space for the real card footprint.
        g.setNode(node.id, {
          width: (node.width || NODE_W) + GAP_X,
          height: (node.height || NODE_H) + GAP_Y,
        });
      });

      const ids = new Set(nds.map((n) => n.id));
      allEdgesRef.current.forEach((e) => {
        if (ids.has(e.source) && ids.has(e.target)) {
          g.setEdge(e.source, e.target);
        }
      });

      dagre.layout(g);

      return nds.map((node) => {
        const pos = g.node(node.id);
        const w = node.width || NODE_W;
        const h = node.height || NODE_H;
        return {
          ...node,
          position: { x: pos.x - w / 2, y: pos.y - h / 2 },
        };
      });
    });

    setTimeout(() => {
      fitView({ duration: 400, padding: 0.2, maxZoom: 1 });
    }, 50);
  }, [setNodes, fitView, commit]);

  const handleExpandNetwork = useCallback((verseId: string) => {
    // Authored links when the verse has any; its top suggestions otherwise.
    const links = expandableNeighbors(verseId, networkVerses);
    const connectedVerseIds = links.map((l) => l.id);

    if (connectedVerseIds.length === 0) return;
    commit();

    setNodes((currentNodes) => {
      const origin = nextPlacementOrigin(currentNodes);
      const willBeOnCanvas = new Set([...networkVerses, ...connectedVerseIds]);

      const newNodes: Node[] = connectedVerseIds.map((vId, index) => {
        const verse = verses.find(v => v.id === vId);
        if (!verse) return null;

        return {
          id: vId,
          type: 'verseNode',
          position: {
            x: origin.x + (index % 3) * COL_SPACING,
            y: origin.y + Math.floor(index / 3) * ROW_SPACING,
          },
          data: {
            verse,
            onSelect: () => onVerseSelect(vId),
            onRemove: () => handleRemoveNode(vId),
            onExpand: () => expandRef.current(vId),
            isSelected: selectedVerseId === vId,
            connectedCount: expandableNeighbors(vId, willBeOnCanvas).length,
          },
        };
      }).filter(Boolean) as Node[];

      return [...currentNodes, ...newNodes];
    });

    const newEdges: Edge[] = links.map((l) => buildEdge(l.connection, connectionTypes));

    setAllEdges((eds) => [...eds, ...newEdges]);
    drawIn(newEdges);
    setNetworkVerses(prev => new Set([...prev, ...connectedVerseIds]));

    setTimeout(() => {
      fitView({ duration: 400, padding: 0.2, maxZoom: 1 });
    }, 100);
  }, [networkVerses, selectedVerseId, onVerseSelect, handleRemoveNode, setNodes, setAllEdges, fitView, connectionTypes, commit, drawIn]);

  useEffect(() => {
    expandRef.current = handleExpandNetwork;
  }, [handleExpandNetwork]);

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      const verseId = event.dataTransfer.getData('verseId');
      if (!verseId || networkVerses.has(verseId)) return;

      const verse = verses.find(v => v.id === verseId);
      if (!verse) return;
      commit();

      const reactFlowBounds = event.currentTarget.getBoundingClientRect();
      const position = {
        x: event.clientX - reactFlowBounds.left - 100,
        y: event.clientY - reactFlowBounds.top - 50,
      };

      const connectedCount = expandableNeighbors(verseId, networkVerses).length;

      const newNode: Node = {
        id: verseId,
        type: 'verseNode',
        position,
        data: {
          verse,
          onSelect: () => onVerseSelect(verseId),
          onRemove: () => handleRemoveNode(verseId),
          onExpand: () => expandRef.current(verseId),
          isSelected: selectedVerseId === verseId,
          connectedCount,
        },
      };

      setNodes((nds) => [...nds, newNode]);
      setNetworkVerses(prev => new Set([...prev, verseId]));

      const newEdges: Edge[] = edgesJoining([verseId], networkVerses).map((c) =>
        buildEdge(c, connectionTypes),
      );

      if (newEdges.length > 0) {
        setAllEdges((eds) => [...eds, ...newEdges]);
        drawIn(newEdges);
      }
    },
    [networkVerses, setNodes, setAllEdges, onVerseSelect, selectedVerseId, handleRemoveNode, connectionTypes, commit, drawIn],
  );

  // Add a batch of verses (used by starter buttons), wiring edges between
  // any newly added verse and verses already (or also being) in the network.
  const addVerses = useCallback(
    (ids: string[], inStudy?: Study) => {
      const toAdd = ids.filter(
        (id) => !netRef.current.has(id) && verses.some((v) => v.id === id),
      );
      if (toAdd.length === 0) return;
      commit();

      const finalSet = new Set([...netRef.current, ...toAdd]);
      const existing = netRef.current;
      const joining = edgesJoining(toAdd, existing);
      // Dropped in the study, a card settles by the verses it is connected to.
      const origin = inStudy
        ? freeSpotNear(nodesRef.current, joining.flatMap((c) => [c.from, c.to]))
        : nextPlacementOrigin(nodesRef.current);

      const newNodes: Node[] = toAdd
        .map((vId, i) => {
          const verse = verses.find((v) => v.id === vId);
          if (!verse) return null;
          const connectedCount = expandableNeighbors(vId, finalSet).length;
          return {
            id: vId,
            type: 'verseNode',
            position: {
              x: origin.x + (i % 3) * COL_SPACING,
              y: origin.y + Math.floor(i / 3) * ROW_SPACING,
            },
            data: {
              verse,
              onSelect: () => onVerseSelect(vId),
              onRemove: () => handleRemoveNode(vId),
              onExpand: () => expandRef.current(vId),
              isSelected: selectedVerseId === vId,
              connectedCount,
            },
          } as Node;
        })
        .filter(Boolean) as Node[];

      setNodes((nds) => [...nds, ...newNodes]);

      const newEdges: Edge[] = joining.map((c) => buildEdge(c, connectionTypes));
      if (newEdges.length > 0) {
        setAllEdges((eds) => [...eds, ...newEdges]);
        drawIn(newEdges);
      }

      setNetworkVerses(finalSet);
      if (inStudy) {
        setStudyState(inStudy);
        // Leave the view alone when the new card is already in it.
        const { x, y, zoom } = getViewport();
        const box = containerRef.current?.getBoundingClientRect();
        const [left, top] = [origin.x * zoom + x, origin.y * zoom + y];
        if (box && left >= 0 && top >= 60 && left + 320 * zoom <= box.width && top + 340 * zoom <= box.height) return;
      }
      setTimeout(() => fitView({ duration: 400, padding: 0.2, maxZoom: 1 }), 100);
    },
    [onVerseSelect, handleRemoveNode, selectedVerseId, connectionTypes, setNodes, setAllEdges, fitView, getViewport, commit, drawIn],
  );

  const addVerse = useCallback((verseId: string) => addVerses([verseId]), [addVerses]);

  // "Connect to…" from the verse panel: both verses go on the canvas, then
  // the reader picks the kind of connection as usual.
  const connectVerses = useCallback((fromId: string, toId: string) => {
    if (fromId === toId) return;
    const missing = [fromId, toId].filter((id) => !netRef.current.has(id));
    if (missing.length > 0) addVerses(missing);
    cancelTap();
    setPendingConnection({ source: fromId, target: toId });
  }, [addVerses, cancelTap]);

  // Add a (possibly suggested) connection: ensure both verses are on the
  // canvas, then create the edge. Skips exact duplicate pair+type.
  const addConnection = useCallback(
    (
      fromId: string,
      toId: string,
      conn: { type: string; description: string; strength: number },
    ) => {
      if (fromId === toId) return;
      commit();

      const finalSet = new Set(netRef.current);
      const origin = nextPlacementOrigin(nodesRef.current);
      const newNodes: Node[] = [];
      [fromId, toId].forEach((vId) => {
        if (finalSet.has(vId)) return;
        const verse = verses.find((v) => v.id === vId);
        if (!verse) return;
        newNodes.push({
          id: vId,
          type: 'verseNode',
          position: {
            x: origin.x + newNodes.length * COL_SPACING,
            y: origin.y,
          },
          data: {
            verse,
            onSelect: () => onVerseSelect(vId),
            onRemove: () => handleRemoveNode(vId),
            onExpand: () => expandRef.current(vId),
            isSelected: selectedVerseId === vId,
            connectedCount: 0,
          },
        } as Node);
        finalSet.add(vId);
      });

      if (newNodes.length > 0) setNodes((nds) => [...nds, ...newNodes]);

      const newEdge = buildEdge(
        { from: fromId, to: toId, type: conn.type, description: conn.description, strength: conn.strength },
        connectionTypes,
        `suggested-${Date.now().toString(36)}`,
      );
      const exists = allEdgesRef.current.some((e) => {
        const t = (e.data?.typeId as string | undefined) ?? (e.label as string);
        return t === conn.type && pairKey(e.source, e.target) === pairKey(fromId, toId);
      });
      if (!exists) {
        setAllEdges((eds) => [...eds, newEdge]);
        drawIn([newEdge]);
        setJustConnected({
          source: fromId,
          target: toId,
          color: getTypeColor(connectionTypes, conn.type),
        });
      }

      setNetworkVerses(finalSet);
      setTimeout(() => fitView({ duration: 400, padding: 0.2, maxZoom: 1 }), 120);
    },
    [commit, onVerseSelect, handleRemoveNode, selectedVerseId, connectionTypes, setNodes, setAllEdges, fitView, drawIn],
  );

  const handleAddRandom = useCallback(() => {
    const available = verses.filter((v) => !netRef.current.has(v.id));
    if (available.length === 0) return;
    const pick = available[Math.floor(Math.random() * available.length)];
    addVerses([pick.id]);
  }, [addVerses]);

  const handleAddStarterSet = useCallback((): string | null => {
    const set = pickStarterSet(connections);
    if (set.length === 0) return null;
    addVerses(set);
    // Auto-arrange once the new nodes have mounted.
    setTimeout(() => handleAutoArrange(), 120);
    return set[0];
  }, [addVerses, handleAutoArrange]);

  // Re-apply current registry styling, filter, and parallel-edge offsets
  // entirely in derived state so labels never overlap and color tweaks
  // propagate immediately.
  // Single removal path for links: popover "Remove connection" and the
  // Delete/Backspace key both land here, so both are undoable and both
  // raise the toast.
  const removeEdges = useCallback((edgeIds: string[]) => {
    const ids = new Set(edgeIds);
    const removed = allEdgesRef.current.filter((e) => ids.has(e.id));
    if (removed.length === 0) return;
    commit();
    setAllEdges((eds) => eds.filter((e) => !ids.has(e.id)));
    onEdgesRemoved?.(
      removed.map((e) => ({
        source: e.source,
        target: e.target,
        label: getTypeLabel(connectionTypes, (e.data?.typeId as string | undefined) ?? (e.label as string) ?? ''),
      })),
    );
  }, [commit, connectionTypes, onEdgesRemoved]);

  const setLinkReason = useCallback((edgeId: string, text: string) => {
    commitTyping(`link:${edgeId}`);
    setAllEdges((eds) => eds.map((e) => (e.id === edgeId ? withReason(e, text) : e)));
  }, [commitTyping]);

  const editStudy = useCallback((edit: (study: Study) => Study, field?: string) => {
    // Nothing to undo when nothing changes.
    if (!studyRef.current || edit(studyRef.current) === studyRef.current) return;
    if (field) commitTyping(field);
    else commit();
    setStudyState((s) => s && edit(s));
  }, [commit, commitTyping]);

  const dropVerse = useCallback((verseId: string, spot: Spot) => {
    const now = studyRef.current;
    if (!now) return;
    const next = placeVerses(now, [verseId], spot.heading, spot.before);
    if (!netRef.current.has(verseId)) {
      addVerses([verseId], next);
    } else if (next !== now) {
      commit();
      setStudyState(next);
    }
  }, [addVerses, commit]);

  // A card can be carried off the canvas onto the study panel. React Flow
  // moves the card as always; over the panel a copy stands in for it, and when
  // it is dropped there the card goes back and only its verse moves.
  const cardElement = useCallback(
    (id: string) => containerRef.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`) ?? null,
    [],
  );

  const startCardDrag = useCallback((event: React.MouseEvent, moving: Node[]) => {
    const card = moving[0] && cardElement(moving[0].id);
    if (!card || !studyRef.current || !dropZone?.current) return;
    const at = pointOf(event);
    const viewport = getViewport();
    const box = card.getBoundingClientRect();
    const { panBy } = flowStore.getState();
    cardDrag.current = {
      home: new Map(moving.map((n) => [n.id, { ...n.position }])),
      held: moving[0].id,
      grab: { x: (at.x - box.left) / viewport.zoom, y: (at.y - box.top) / viewport.zoom },
      viewport,
      panBy,
      ghost: null,
    };
    // Near its edge the canvas slides along with a dragged card. Beyond the
    // edge, over the panel, it has to hold still.
    flowStore.setState({ panBy: (by) => (cardDrag.current?.ghost ? false : panBy(by)) });
  }, [cardElement, dropZone, flowStore, getViewport]);

  const moveCardDrag = useCallback((event: React.MouseEvent) => {
    const d = cardDrag.current;
    if (!d) return;
    const at = pointOf(event);
    const over = dropZone?.current?.over(at.x, at.y, d.held) ?? false;
    if (over && !d.ghost) {
      const card = cardElement(d.held)?.querySelector<HTMLElement>('.verse-node');
      if (!card) return;
      d.ghost = cardGhost(card, d.grab, getViewport().zoom, d.home.size);
      d.home.forEach((_, id) => cardElement(id)?.setAttribute('data-out', ''));
    } else if (!over && d.ghost) {
      d.ghost.remove();
      d.ghost = null;
      d.home.forEach((_, id) => cardElement(id)?.removeAttribute('data-out'));
    }
    d.ghost?.move(at.x, at.y);
  }, [cardElement, dropZone, getViewport]);

  const endCardDrag = useCallback((event: React.MouseEvent) => {
    const d = cardDrag.current;
    if (!d) return;
    // The end may come without a last move.
    moveCardDrag(event);
    cardDrag.current = null;
    flowStore.setState({ panBy: d.panBy });
    const spot = dropZone?.current?.drop() ?? null;
    if (!d.ghost) return;

    // Back home first, so undo never finds the card anywhere else.
    const goHome = (nds: Node[]) =>
      nds.map((n) => (d.home.has(n.id) ? { ...n, position: d.home.get(n.id)!, dragging: false } : n));
    nodesRef.current = goHome(nodesRef.current);
    setNodes(goHome);
    const now = studyRef.current;
    if (spot && now) {
      const ids = [...netRef.current].filter((id) => d.home.has(id));
      const next = placeVerses(now, ids, spot.heading, spot.before);
      if (next !== now) {
        commit();
        setStudyState(next);
      }
    }

    const { x, y, zoom } = d.viewport;
    const seen = getViewport();
    if (seen.x !== x || seen.y !== y) setViewport(d.viewport, { duration: 280 });
    const box = containerRef.current?.getBoundingClientRect();
    const home = d.home.get(d.held)!;
    void d.ghost
      .goHome(
        (box?.left ?? 0) + (home.x + d.grab.x) * zoom + x,
        (box?.top ?? 0) + (home.y + d.grab.y) * zoom + y,
        zoom,
      )
      .then(() => d.home.forEach((_, id) => cardElement(id)?.removeAttribute('data-out')));
  }, [cardElement, commit, dropZone, flowStore, getViewport, moveCardDrag, setNodes, setViewport]);

  useEffect(() => () => cardDrag.current?.ghost?.remove(), []);

  const setStudy = useCallback((next: Study | null) => {
    forgetHistory();
    setStudyState(next);
  }, [forgetHistory]);

  const handleDeleteEdge = useCallback((edgeId: string) => removeEdges([edgeId]), [removeEdges]);

  const filteredEdges = useMemo(() => {
    const enabled = allEdges.filter((edge) => {
      const typeId = (edge.data?.typeId as string | undefined) ?? (edge.label as string);
      return activeFilters.has(typeId);
    });

    // Collapse to one chip per node-pair: when a pair carries several
    // connection types, keep only the strongest so the canvas never shows
    // stacked chips between the same two verses.
    const strongestByPair = new Map<string, Edge>();
    enabled.forEach((e) => {
      const key = pairKey(e.source, e.target);
      const current = strongestByPair.get(key);
      const strength = (e.data?.strength as number | undefined) ?? 0;
      const currentStrength = (current?.data?.strength as number | undefined) ?? -1;
      if (!current || strength > currentStrength) {
        strongestByPair.set(key, e);
      }
    });

    const spotlight = !!selectedVerseId && networkVerses.has(selectedVerseId);

    return [...strongestByPair.values()].map((edge) => {
      const typeId = (edge.data?.typeId as string | undefined) ?? (edge.label as string);
      const color = getTypeColor(connectionTypes, typeId);
      const label = getTypeLabel(connectionTypes, typeId);
      const dimmed =
        spotlight && edge.source !== selectedVerseId && edge.target !== selectedVerseId;
      return {
        ...edge,
        label,
        style: { ...edge.style, stroke: color, opacity: dimmed ? 0.12 : 1 },
        // Only directional relations get an arrowhead; this pass rebuilds
        // every edge, so it must decide again rather than inherit.
        markerEnd: isDirectionalType(connectionTypes, typeId)
          ? { type: MarkerType.Arrow, color, width: 16, height: 16, strokeWidth: 1.6 }
          : undefined,
        data: {
          ...edge.data,
          color,
          dimmed,
          parallelIndex: 0,
          parallelTotal: 1,
          onDelete: handleDeleteEdge,
          onReason: setLinkReason,
          drawDelay: drawingIn?.get(pairKey(edge.source, edge.target)),
          // The selected verse's own lines come alive: beads travel along
          // directional ones, the rest breathe.
          flowing:
            spotlight && (edge.source === selectedVerseId || edge.target === selectedVerseId),
          directional: isDirectionalType(connectionTypes, typeId),
        },
      };
    });
  }, [allEdges, activeFilters, connectionTypes, handleDeleteEdge, setLinkReason, selectedVerseId, networkVerses, drawingIn]);

  useEffect(() => {
    setEdges(filteredEdges);
  }, [filteredEdges, setEdges]);

  useEffect(() => {
    setNodes((nds) => {
      // When the selected verse is on the canvas, spotlight it: direct
      // neighbors stay lit, everything else dims.
      const spotlight = !!selectedVerseId && nds.some((n) => n.id === selectedVerseId);
      const neighbors = new Set<string>();
      if (spotlight) {
        allEdges.forEach((e) => {
          if (e.source === selectedVerseId) neighbors.add(e.target);
          if (e.target === selectedVerseId) neighbors.add(e.source);
        });
      }

      return nds.map((node) => {
        const connectedCount = expandableNeighbors(node.id, networkVerses).length;

        const concepts = (node.data?.verse as Verse | undefined)?.concepts ?? [];
        const offConcept = !!conceptFilter && !concepts.includes(conceptFilter as Concept);
        const dimmed =
          offConcept || (spotlight && node.id !== selectedVerseId && !neighbors.has(node.id));

        const theme = (node.data?.verse as Verse | undefined)?.theme;
        return {
          ...node,
          className: dimmed ? 'node-dimmed' : '',
          ariaLabel: theme ? `Verse ${node.id}, ${theme}` : `Verse ${node.id}`,
          data: {
            ...node.data,
            isSelected: node.id === selectedVerseId,
            connectedCount,
            conceptFilter,
            onConceptSelect,
            hasNote: noteVerseIds?.has(node.id) ?? false,
            onOpenNote: onOpenNote ? () => onOpenNote(node.id) : undefined,
            connectPulse:
              justConnected?.source === node.id ? 'source'
                : justConnected?.target === node.id ? 'target'
                  : null,
            pulseColor: justConnected?.color,
            connectHover: connectTarget?.id === node.id ? (connectTarget.valid ? 'valid' : 'invalid') : null,
            connectReject: shakeId === node.id,
            // Mid-drag or mid-tap, every other card shows it can take the link.
            connectCandidate:
              (!!connectingFrom && connectingFrom !== node.id) || pickingSource || (!!tapFrom && tapFrom !== node.id),
            connectSource: tapFrom === node.id,
            // On a phone the canvas Connect button does this job; a link
            // button on a zoomed-out card is too small to tap.
            onStartConnect: isMobile ? undefined : () => toggleTapFrom(node.id),
            // While tap-to-connect is under way, tapping a card is part of it.
            onSelect: tapping ? () => tapCard(node.id) : () => onVerseSelect(node.id),
          },
        };
      });
    });
  }, [selectedVerseId, networkVerses, allEdges, setNodes, conceptFilter, onConceptSelect, noteVerseIds, onOpenNote, justConnected, connectTarget, shakeId, connectingFrom, tapFrom, pickingSource, tapping, toggleTapFrom, tapCard, onVerseSelect, isMobile]);

  /** The card being dragged while a study is open, and where it came from. */
  const cardDrag = useRef<{
    home: Map<string, Node['position']>;
    held: string;
    grab: { x: number; y: number };
    viewport: ReturnType<typeof getViewport>;
    panBy: ReturnType<typeof flowStore.getState>['panBy'];
    ghost: CardGhost | null;
  } | null>(null);
  /** Counts loads; 0 when none is under way. A newer load replaces an older one. */
  const loadingRef = useRef(0);
  const loadsRef = useRef(0);
  const getNetworkState = useCallback(() => {
    // A card held over the study panel is still at home as far as saving goes.
    const held = cardDrag.current?.ghost ? cardDrag.current.home : null;
    const cards = held ? nodes.map((n) => (held.has(n.id) ? { ...n, position: held.get(n.id)! } : n)) : nodes;
    return { nodes: cards, edges: allEdges, study, loading: loadingRef.current !== 0 };
  }, [nodes, allEdges, study]);

  const loadNetwork = useCallback((loadedNodes: Node[], loadedEdges: Edge[], loadedStudy: Study | null = null) => {
    // Undo must not carry one network's cards into a study that saves by itself.
    if (loadedStudy || studyRef.current) forgetHistory();
    const load = ++loadsRef.current;
    loadingRef.current = load;
    setStudyState(null);
    setNodes([]);
    setAllEdges([]);
    setNetworkVerses(new Set());
    onVerseSelect('');

    setTimeout(() => {
      if (loadingRef.current !== load) return;
      loadingRef.current = 0;
      // Saved nodes went through JSON.stringify, which dropped the data
      // callbacks — rebuild them (and re-resolve the verse) on hydrate.
      // Skip ids that no longer exist in the dataset.
      const hydrated = loadedNodes.flatMap((node) => {
        const verse = verses.find((v) => v.id === node.id);
        if (!verse) return [];
        return [{
          ...node,
          data: {
            ...node.data,
            verse,
            onSelect: () => onVerseSelect(node.id),
            onRemove: () => handleRemoveNode(node.id),
            onExpand: () => expandRef.current(node.id),
          },
        }];
      });
      const verseIds = new Set(hydrated.map((node) => node.id));

      setNodes(hydrated);
      setAllEdges(loadedEdges.filter((e) => verseIds.has(e.source) && verseIds.has(e.target)));
      setNetworkVerses(verseIds);
      setStudyState(loadedStudy);

      setTimeout(() => {
        fitView({ duration: 400, padding: 0.2, maxZoom: 1 });
      }, 100);
    }, 50);
  }, [setNodes, setAllEdges, onVerseSelect, handleRemoveNode, fitView, forgetHistory]);

  // Pan + zoom the canvas to a node when it exists in the network.
  const focusNode = useCallback(
    (verseId: string) => {
      const node = nodesRef.current.find((n) => n.id === verseId);
      if (!node) return;
      const w = node.width || 320;
      const h = node.height || 340;
      setCenter(node.position.x + w / 2, node.position.y + h / 2, {
        zoom: 0.85,
        duration: 600,
      });
    },
    [setCenter],
  );

  /** Bring a card into view and light its edge up for a moment. */
  const pointOut = useCallback(
    (verseId: string) => {
      focusNode(verseId);
      containerRef.current
        ?.querySelector(`.react-flow__node[data-id="${verseId}"] .verse-node`)
        ?.animate?.(
          [{ boxShadow: '0 0 0 4px var(--terracotta-400)' }, { boxShadow: '0 0 0 4px transparent' }],
          { duration: 1800, easing: 'ease-in' },
        );
    },
    [focusNode],
  );

  // Keyboard on a focused card (App 24): Enter opens it, Delete removes it,
  // arrows move focus to the linked card nearest in that direction. Capture
  // phase so React Flow's own handlers (which would nudge the node) stay out.
  const handleCanvasKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      if (!active || !active.classList.contains('react-flow__node')) return;
      const id = active.dataset.id;
      if (!id) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        onVerseSelect(id);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        handleRemoveNode(id);
        return;
      }
      if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey && onOpenNote) {
        e.preventDefault();
        e.stopPropagation();
        onOpenNote(id);
        return;
      }
      const axis = e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? 'x' : e.key === 'ArrowUp' || e.key === 'ArrowDown' ? 'y' : null;
      if (!axis) return;
      e.preventDefault();
      e.stopPropagation();

      const current = nodesRef.current.find((n) => n.id === id);
      if (!current) return;
      const linkedIds = new Set<string>();
      allEdgesRef.current.forEach((edge) => {
        if (edge.source === id) linkedIds.add(edge.target);
        if (edge.target === id) linkedIds.add(edge.source);
      });
      const linked = nodesRef.current.filter((n) => linkedIds.has(n.id));
      if (linked.length === 0) return;

      const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
      const pos = (n: Node) => n.position[axis];
      const ahead = linked.filter((n) => (forward ? pos(n) > pos(current) : pos(n) < pos(current)));
      // Nearest card in that direction; wrap to the far side when none lies ahead.
      const pool = ahead.length > 0 ? ahead : linked;
      const target = pool.reduce((best, n) =>
        forward ? (pos(n) < pos(best) ? n : best) : (pos(n) > pos(best) ? n : best),
      );
      const el = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${target.id}"]`);
      el?.focus();
    },
    [onVerseSelect, handleRemoveNode, onOpenNote],
  );

  const removeEdgesByType = useCallback((typeId: string) => {
    commit();
    setAllEdges((eds) =>
      eds.filter((edge) => {
        const t = (edge.data?.typeId as string | undefined) ?? (edge.label as string);
        return t !== typeId;
      }),
    );
  }, [commit]);

  const retypeConnection = useCallback((edgeId: string, typeId: string) => {
    const edge = allEdgesRef.current.find((e) => e.id === edgeId);
    if (!edge) return;
    commit();
    const retyped = buildEdge(
      {
        from: edge.source,
        to: edge.target,
        type: typeId,
        description: ourWordsOn(edge) || reasonOf(edge),
        strength: (edge.data?.strength as number | undefined) ?? 5,
      },
      connectionTypes,
    );
    // Keep the id so the reader's link stays the same link, just retyped.
    setAllEdges((eds) => eds.map((e) => (e.id === edgeId ? { ...retyped, id: edgeId, data: { ...edge.data, ...retyped.data } } : e)));
    drawIn([edge]);
  }, [commit, connectionTypes, drawIn]);

  const captureImage = useCallback(() => {
    const viewport = containerRef.current?.querySelector<HTMLElement>('.react-flow__viewport');
    if (!viewport || nodesRef.current.length === 0) return Promise.reject(new Error('Nothing on the canvas to export.'));
    return captureCanvas(viewport, nodesRef.current, theme);
  }, [theme]);

  useImperativeHandle(ref, () => ({
    handleAutoArrange,
    handleClearAll,
    getNetworkState,
    loadNetwork,
    setStudy,
    editStudy,
    setLinkReason,
    dropVerse,
    removeFromStudy,
    removeEdgesByType,
    undo,
    redo,
    focusNode,
    pointOut,
    captureImage,
    addVerse,
    addStarterSet: handleAddStarterSet,
    connectVerses,
    addConnection,
    retypeConnection,
  }));

  const showConnectHint = !connectHintDismissed && !hideHints && !tapping && nodes.length >= 2;

  return (
    <div
      ref={containerRef}
      className={`verse-network ${showConnectHint ? 'connect-hint-active' : ''} ${isMobile ? 'is-mobile' : ''} ${connectingFrom ? 'is-connecting' : ''}`}
      onDragOver={isMobile ? undefined : handleDragOver}
      onDrop={isMobile ? undefined : handleDrop}
      onKeyDownCapture={handleCanvasKeyDown}
    >
      <ConnectTargetContext.Provider value={connectTarget}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeDragStart={(e, _, moving) => startCardDrag(e, moving)}
          onNodeDrag={moveCardDrag}
          onNodeDragStop={endCardDrag}
          onSelectionDragStart={startCardDrag}
          onSelectionDrag={moveCardDrag}
          onSelectionDragStop={endCardDrag}
          onConnectStart={onConnectStart}
          onConnect={onConnect}
          onConnectEnd={onConnectEnd}
          isValidConnection={(c) => c.source !== c.target}
          connectionLineComponent={ConnectionLine}
          connectionRadius={40}
          onNodesDelete={handleNodesDelete}
          onEdgesDelete={(deleted) => removeEdges(deleted.map((e) => e.id))}
          // Clicking empty canvas closes the verse panel and lifts the spotlight.
          onPaneClick={() => {
            if (tapping) cancelTap();
            else onVerseSelect('');
          }}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          // Both listen on the whole page. Under the sky they would take Space
          // from its buttons, and Delete would remove cards out of sight.
          deleteKeyCode={isMobile || !active ? null : ['Delete', 'Backspace']}
          panActivationKeyCode={active ? 'Space' : null}
          fitView
          // Never zoom past 100% just to fill the view with one card.
          fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          minZoom={0.2}
          maxZoom={1.5}
          defaultViewport={{ x: 0, y: 0, zoom: isMobile ? 0.65 : 0.8 }}
          panOnDrag
          panOnScroll={false}
          zoomOnPinch
          zoomOnScroll={false}
          preventScrolling
          nodesConnectable
          elementsSelectable
        >
          {theme === 'light' && <Background color="#FBF8F4" gap={20} />}
          {(nodes.length > 0 || canUndo || canRedo) && (
            <Panel position="bottom-left" className="canvas-history">
              <button
                className="control-button icon-only"
                onClick={undo}
                disabled={!canUndo}
                title="Undo (⌘Z)"
                aria-label="Undo"
              >
                <Undo2 size={16} />
              </button>
              <button
                className="control-button icon-only"
                onClick={redo}
                disabled={!canRedo}
                title="Redo (⌘⇧Z)"
                aria-label="Redo"
              >
                <Redo2 size={16} />
              </button>
            </Panel>
          )}
          {!isMobile && nodes.length > 0 && (
            <Panel position="bottom-right" className="canvas-zoom">
              {onShowHelp && (
                <button
                  type="button"
                  className="canvas-help-fab"
                  onClick={onShowHelp}
                  title="Help and keyboard shortcuts (?)"
                  aria-label="Help and keyboard shortcuts"
                >
                  <CircleHelp size={19} />
                </button>
              )}
              <ZoomControls />
            </Panel>
          )}
        </ReactFlow>
      </ConnectTargetContext.Provider>

      {tapping && (
        <div className="tap-connect-bar" role="status">
          <span>
            {pickingSource ? (
              <>{isMobile ? 'Tap' : 'Click'} the verse to start from</>
            ) : (
              <>Now {isMobile ? 'tap' : 'click'} the verse to connect <strong>{tapFrom}</strong> to</>
            )}
          </span>
          <button type="button" className="tap-connect-cancel" onClick={cancelTap}>
            Cancel
          </button>
        </div>
      )}

      {isMobile && nodes.length >= 2 && !tapping && !pendingConnection && (
        <button
          type="button"
          className="mobile-connect-fab"
          onClick={() => {
            setPickingSource(true);
            dismissConnectHint();
          }}
        >
          <Link2 size={18} aria-hidden="true" />
          Connect verses
        </button>
      )}

      {showConnectHint && (
        <div className="connect-hint" role="status">
          <MousePointer2 size={17} className="connect-hint-icon" />
          <div className="connect-hint-text">
            <div className="connect-hint-title">Connect two verses</div>
            <div className="connect-hint-body">
              {isMobile
                ? 'Tap Connect verses at the bottom, then tap the two verses you want to link.'
                : 'Drag from either dot on a card onto another card, or click the link button and then the other card.'}
            </div>
          </div>
          <button
            type="button"
            className="connect-hint-close"
            onClick={dismissConnectHint}
            aria-label="Dismiss tip"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {nodes.length === 0 && showEmptyState && (
        <div className="network-empty-state">
          <h2 className="network-empty-state-title">{study ? 'Collect your verses' : 'Start Your Journey'}</h2>
          <p className="network-empty-state-description">
            {study
              ? sidebarOpen && !isMobile
                ? 'Drag a verse card from the chapters on the left. It lands in your study under “Not placed yet”.'
                : 'Open Chapters and add a verse. It lands in your study under “Not placed yet”.'
              : sidebarOpen && !isMobile
              ? 'Drag a verse card from the chapters on the left, or seed the canvas with a set of connected teachings.'
              : 'Open Chapters to browse all 18 chapters, or seed the canvas with a set of connected teachings.'}
          </p>
          <div className="network-empty-state-actions">
            {(!sidebarOpen || isMobile) && onOpenChapters ? (
              <>
                <button type="button" className="starter-button primary" onClick={onOpenChapters}>
                  <BookOpen size={17} />
                  Open Chapters
                </button>
                <button type="button" className="starter-button" onClick={handleAddStarterSet}>
                  Add starter set
                </button>
              </>
            ) : (
              <>
                <button type="button" className="starter-button primary" onClick={handleAddStarterSet}>
                  Add starter set
                </button>
                <button type="button" className="starter-button" onClick={handleAddRandom}>
                  Add random verse
                </button>
              </>
            )}
            {!study && onNewStudy && (
              <button type="button" className="starter-button" onClick={onNewStudy}>
                <NotebookPen size={16} aria-hidden="true" />
                New study
              </button>
            )}
          </div>
        </div>
      )}

      {snapBack && (
        <SnapBack
          key={snapBack.key}
          fromId={snapBack.from}
          x={snapBack.x}
          y={snapBack.y}
          reject={snapBack.reject}
          container={containerRef.current}
          onDone={() => setSnapBack(null)}
        />
      )}

      {pendingConnection && (
        <ConnectionDialog
          sourceVerseId={pendingConnection.source}
          targetVerseId={pendingConnection.target}
          connectionTypes={connectionTypes}
          linkedTypeIds={linkedTypeIds}
          onCancel={() => setPendingConnection(null)}
          onSwap={() => setPendingConnection((pc) => (pc ? { source: pc.target, target: pc.source } : pc))}
          onConfirm={handleConfirmConnection}
          onShowGuide={onShowConnectionGuide}
        />
      )}
    </div>
  );
}
);

VerseNetwork.displayName = 'VerseNetwork';

export default VerseNetwork;
