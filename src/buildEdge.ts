import { MarkerType, type Edge } from 'reactflow';
import { getTypeColor, getTypeLabel, isDirectionalType, type ConnectionTypeDef } from './connectionTypes.js';

/**
 * A connection as the canvas draws it and as saved networks keep it. The
 * canvas and the constellation sky both build their lines here, so a network
 * saved in one opens in the other.
 */
export function buildEdge(
  conn: { from: string; to: string; type: string; description: string; strength: number },
  connectionTypes: ConnectionTypeDef[],
  idSuffix?: string,
): Edge {
  const color = getTypeColor(connectionTypes, conn.type);
  const label = getTypeLabel(connectionTypes, conn.type);
  const baseId = `${conn.from}-${conn.to}-${conn.type}`;
  return {
    id: idSuffix ? `${baseId}-${idSuffix}` : baseId,
    source: conn.from,
    target: conn.to,
    type: 'connectionEdge',
    animated: false,
    // Directional relations (sequential, progression, goal) point from the
    // earlier or more basic verse to the later or resolving one.
    markerEnd: isDirectionalType(connectionTypes, conn.type)
      ? { type: MarkerType.Arrow, color, width: 16, height: 16, strokeWidth: 1.6 }
      : undefined,
    label,
    style: {
      stroke: color,
      strokeWidth: Math.max(1, conn.strength / 3),
    },
    data: {
      typeId: conn.type,
      description: conn.description,
      strength: conn.strength,
      color,
    },
  };
}
