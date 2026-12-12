"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Cloud, GripVertical, X } from "lucide-react";

const ACCEPT = "image/jpeg,image/png,image/webp";

function PhotoTile({
  id,
  index,
  preview,
  colorName,
  disabled,
  onRemove,
}: {
  id: string;
  index: number;
  preview: string;
  colorName: string;
  disabled: boolean;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  const label = index === 0 ? "Cover" : `Photo ${index + 1}`;

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 20 : undefined,
        opacity: isDragging ? 0.6 : 1,
      }}
      className="group relative aspect-square overflow-hidden rounded-md border bg-muted"
    >
      <img src={preview} alt={`${colorName} ${label}`} className="h-full w-full object-cover" draggable={false} />
      <span className="absolute left-1 top-1 rounded bg-background/90 px-1.5 py-0.5 text-[10px] font-medium shadow-sm">
        {label}
      </span>
      <button
        type="button"
        disabled={disabled}
        aria-label={`Drag to reorder ${colorName} ${label}`}
        className="absolute right-1 top-1 cursor-grab touch-none rounded bg-background/90 p-1 text-muted-foreground shadow-sm active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onRemove}
        aria-label={`Remove ${colorName} ${label}`}
        className="absolute bottom-1 right-1 rounded bg-background/90 p-1 text-destructive shadow-sm"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

/**
 * Sortable photo grid for one colour. `images` holds gallery refs in display
 * order; the first one is the cover. Reordering only moves refs, so the
 * existing upload and save logic keeps working.
 */
export default function ColorPhotoGallery({
  colorName,
  images,
  limit,
  disabled,
  previewFor,
  onReorder,
  onAdd,
  onRemove,
}: {
  colorName: string;
  images: string[];
  limit: number;
  disabled: boolean;
  previewFor: (ref?: string) => string;
  onReorder: (images: string[]) => void;
  onAdd: (file: File) => void;
  onRemove: (ref: string) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = images.indexOf(String(active.id));
    const to = images.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(images, from, to));
  };

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={images} strategy={rectSortingStrategy}>
          {images.map((ref, index) => (
            <PhotoTile
              key={ref}
              id={ref}
              index={index}
              preview={previewFor(ref)}
              colorName={colorName}
              disabled={disabled}
              onRemove={() => onRemove(ref)}
            />
          ))}
        </SortableContext>
      </DndContext>

      {images.length < limit && (
        <label className="relative flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed bg-muted text-xs text-muted-foreground transition-colors hover:border-primary focus-within:ring-2 focus-within:ring-primary">
          <Cloud className="size-5" />
          <span>{images.length ? "Add photo" : "Cover photo"}</span>
          <input
            type="file"
            accept={ACCEPT}
            className="sr-only"
            disabled={disabled}
            aria-label={`Upload ${colorName} photo`}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) onAdd(file);
              event.currentTarget.value = "";
            }}
          />
        </label>
      )}
    </div>
  );
}
