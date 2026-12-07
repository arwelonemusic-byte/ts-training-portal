"use client";

import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

const INSTRUCTIONS =
  "Чтобы переместить элемент, нажмите пробел или Enter, затем стрелки вверх и вниз. " +
  "Пробел или Enter ещё раз — поставить на место, Escape — отменить.";

/**
 * A vertical list whose items can be dragged by their handle (mouse, touch,
 * or keyboard). Calls onReorder with the new order of ids.
 */
export function SortableList<T>({
  id,
  items,
  getId,
  onReorder,
  children,
}: {
  /** Stable id, so server and client render the same aria attributes. */
  id: string;
  items: T[];
  getId: (item: T) => string;
  onReorder: (ids: string[]) => void;
  children: (item: T, index: number) => ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map(getId);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from === -1 || to === -1) return;
    onReorder(arrayMove(ids, from, to));
  }

  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      accessibility={{ screenReaderInstructions: { draggable: INSTRUCTIONS } }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {items.map((item, index) => children(item, index))}
      </SortableContext>
    </DndContext>
  );
}

type HandleProps = ReturnType<typeof useSortable>["listeners"] &
  ReturnType<typeof useSortable>["attributes"];

const HandleContext = createContext<HandleProps | null>(null);

/** One item of a SortableList. Put a <DragHandle> somewhere inside it. */
export function SortableItem({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    position: "relative",
    zIndex: isDragging ? 20 : undefined,
    opacity: isDragging ? 0.85 : undefined,
  };
  return (
    <div ref={setNodeRef} style={style} className={className}>
      <HandleContext.Provider value={{ ...attributes, ...listeners } as HandleProps}>
        {children}
      </HandleContext.Provider>
    </div>
  );
}

export function DragHandle({ label }: { label: string }) {
  const props = useContext(HandleContext);
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      title="Перетащите, чтобы изменить порядок"
      className="flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-text-muted transition-colors hover:bg-bg-card-hover hover:text-text-secondary active:cursor-grabbing"
    >
      <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
        <circle cx="2" cy="2" r="1.5" />
        <circle cx="8" cy="2" r="1.5" />
        <circle cx="2" cy="8" r="1.5" />
        <circle cx="8" cy="8" r="1.5" />
        <circle cx="2" cy="14" r="1.5" />
        <circle cx="8" cy="14" r="1.5" />
      </svg>
    </button>
  );
}
