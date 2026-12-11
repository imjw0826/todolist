import { motion } from "framer-motion";
import { useState } from "react";
import { createPortal } from "react-dom";
import type { HierarchyPointNode } from "d3-hierarchy";
import type { TreeNode } from "../types";
import { useAdmin } from "../store";
import { useCreateNode, useDeleteNode, useUpdateNode } from "../hooks";
import { nodeMetrics } from "../lib/layout";
import { PencilIcon, PlusIcon, TrashIcon } from "./icons";

interface Props {
  node: HierarchyPointNode<TreeNode>;
  expanded: boolean;
  hasChildrenInData: boolean;
  /** Shared width of every box in this node's column, so edges line up. */
  boxWidth: number;
  /** Admin actions pinned open by a tap (touch screens have no hover). */
  touchActive: boolean;
  onTouchSelect: (id: number | null) => void;
  onToggle: (id: number) => void;
  ensureExpanded: (id: number) => void;
  onCreated: (id: number) => void;
  // Initial screen-space coordinates the node should mount at. For freshly
  // visible children, the caller passes the parent's prior position so they
  // appear to fly out from there as the tree unfolds.
  initialX: number;
  initialY: number;
  enterDelay: number;
}

export function MindMapNode({
  node,
  expanded,
  hasChildrenInData,
  boxWidth,
  touchActive,
  onTouchSelect,
  onToggle,
  ensureExpanded,
  onCreated,
  initialX,
  initialY,
  enterDelay,
}: Props) {
  const { isAdmin } = useAdmin();
  const [hover, setHover] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(node.data.title);
  const [addOpen, setAddOpen] = useState(false);
  const [addTitle, setAddTitle] = useState("");

  const create = useCreateNode();
  const update = useUpdateNode();
  const remove = useDeleteNode();

  // Screen coordinates: d3-tree's x is vertical, y is horizontal.
  const x = node.y;
  const y = node.x;

  const depth = node.depth;
  const isRoot = depth === 0;
  const isTrunk = depth <= 1;

  const { fontSize, padX, boxH } = nodeMetrics(depth);
  const boxW = boxWidth;
  const showActions = isAdmin && (hover || touchActive) && !editing;

  const handleAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    setAddTitle("");
    setAddOpen(true);
  };

  const submitAdd = () => {
    const title = addTitle.trim();
    if (!title) return;
    create.mutate(
      { parent_id: node.data.id, title },
      {
        onSuccess: (created) => {
          ensureExpanded(node.data.id);
          onCreated(created.id);
        },
      }
    );
    setAddOpen(false);
    setAddTitle("");
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isRoot) return;
    if (!window.confirm(`"${node.data.title}" 와 모든 하위 노드를 삭제할까요?`))
      return;
    remove.mutate(node.data.id);
  };

  const submitEdit = () => {
    const next = draft.trim();
    setEditing(false);
    if (next && next !== node.data.title) {
      update.mutate({ id: node.data.id, title: next });
    } else {
      setDraft(node.data.title);
    }
  };

  const labelFontWeight = isRoot ? 600 : isTrunk ? 500 : 400;

  return (
    <>
      <motion.g
        className={`mm-node${hover ? " is-hover" : ""}`}
        initial={{ x: initialX, y: initialY, opacity: 0, scale: 0.6 }}
        animate={{ x, y, opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.5 }}
        transition={{
          x: { type: "spring", stiffness: 220, damping: 28, delay: enterDelay },
          y: { type: "spring", stiffness: 220, damping: 28, delay: enterDelay },
          scale: {
            type: "spring",
            stiffness: 500,
            damping: 32,
            delay: enterDelay,
          },
          opacity: { duration: 0.35, ease: [0.22, 1, 0.36, 1], delay: enterDelay },
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
      >
        <rect
          x={-boxW / 2}
          y={-boxH / 2}
          width={boxW}
          height={boxH}
          rx={boxH / 2}
          ry={boxH / 2}
          className={`mm-node-box${isRoot ? " is-root" : isTrunk ? " is-trunk" : ""}`}
          strokeWidth={isRoot ? 1 : isTrunk ? 1.2 : 1}
          style={{ cursor: hasChildrenInData ? "pointer" : "default" }}
          onClick={() => hasChildrenInData && onToggle(node.data.id)}
          onPointerUp={(e) => {
            if (e.pointerType === "touch" && isAdmin) onTouchSelect(node.data.id);
          }}
        />

        {/* Tiny indicator that the node holds collapsed children */}
        {hasChildrenInData && !expanded && (
          <circle
            cx={boxW / 2 - padX * 0.55}
            cy={0}
            r={2.2}
            className={`mm-node-dot${isRoot ? " is-root" : ""}`}
            pointerEvents="none"
          />
        )}

        {/* Label OR inline editor — both occupy the same visual footprint as
            the rect so the box never grows. */}
        {editing ? (
          <foreignObject
            x={-boxW / 2}
            y={-boxH / 2}
            width={boxW}
            height={boxH}
            style={{ overflow: "visible" }}
          >
            <input
              className={`node-edit-input${isRoot ? " is-root" : ""}`}
              size={1}
              style={{
                boxSizing: "border-box",
                width: `${boxW}px`,
                height: `${boxH}px`,
                minWidth: 0,
                fontSize: `${fontSize}px`,
                fontWeight: labelFontWeight,
                lineHeight: `${boxH}px`,
                textAlign: "center",
                border: "none",
                background: "transparent",
                padding: 0,
                outline: "none",
                letterSpacing: "-0.01em",
                display: "block",
              }}
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={submitEdit}
              onKeyDown={(e) => {
                if (e.key === "Enter") submitEdit();
                if (e.key === "Escape") {
                  setEditing(false);
                  setDraft(node.data.title);
                }
              }}
            />
          </foreignObject>
        ) : (
          <text
            x={0}
            y={fontSize * 0.36}
            className={`mm-node-label${isRoot ? " is-root" : ""}`}
            fontSize={fontSize}
            fontWeight={labelFontWeight}
            textAnchor="middle"
            style={{
              userSelect: "none",
              letterSpacing: "-0.01em",
              pointerEvents: "none",
            }}
          >
            {node.data.title}
          </text>
        )}

        {/* Invisible hover bridge — fills the gap between the box and the
            action buttons so moving the cursor from one to the other doesn't
            trigger mouseleave on the group. */}
        {showActions && (
          <rect
            x={boxW / 2}
            y={-Math.max(boxH / 2, 16)}
            width={140}
            height={Math.max(boxH, 32)}
            fill="white"
            fillOpacity={0}
            pointerEvents="all"
          />
        )}

        {/* Admin hover buttons */}
        {showActions && (
          <foreignObject
            x={boxW / 2 + 6}
            y={-14}
            width={120}
            height={28}
            style={{ overflow: "visible" }}
          >
            <div className="node-actions">
              <button
                title="자식 추가"
                onClick={handleAdd}
                aria-label="자식 추가"
              >
                <PlusIcon />
              </button>
              <button
                title="이름 수정"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditing(true);
                  setDraft(node.data.title);
                }}
                aria-label="이름 수정"
              >
                <PencilIcon />
              </button>
              {!isRoot && (
                <button
                  className="danger"
                  title="삭제"
                  onClick={handleDelete}
                  aria-label="삭제"
                >
                  <TrashIcon />
                </button>
              )}
            </div>
          </foreignObject>
        )}
      </motion.g>

      {/* 노드 추가 모달 — SVG 바깥 body에 portal로 렌더 */}
      {addOpen && createPortal(
        <div className="modal-backdrop" onClick={() => setAddOpen(false)}>
          <form
            className="modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => { e.preventDefault(); submitAdd(); }}
          >
            <div className="modal-head">
              <h2>새 노드 추가</h2>
              <p className="modal-sub">"{node.data.title}" 하위</p>
            </div>
            <input
              className="input"
              type="text"
              autoFocus
              value={addTitle}
              onChange={(e) => setAddTitle(e.target.value)}
              placeholder="노드 이름 입력"
              maxLength={200}
              onKeyDown={(e) => {
                if (e.key === "Escape") { setAddOpen(false); setAddTitle(""); }
              }}
            />
            <div className="row">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => { setAddOpen(false); setAddTitle(""); }}
              >
                취소
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!addTitle.trim() || create.isPending}
              >
                {create.isPending ? "추가 중…" : "추가"}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </>
  );
}
