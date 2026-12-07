"use client";

// Interactive versions of the custom blocks, shown inside the visual editor.
// They look like the portal's blocks, with inline fields to change them.
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import type { CalloutVariant, FormationAttrs, MarkerAttrs, PictureAttrs } from "./schema";

export interface EditorAssets {
  /** Formation GIF file names in /public/animations. */
  animations: string[];
  /** Uploads an image; resolves to its URL, or null (the error is shown). */
  upload: (file: File) => Promise<string | null>;
}

export const EditorAssetsContext = createContext<EditorAssets>({
  animations: [],
  upload: async () => null,
});

const fieldClass =
  "w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 outline-none transition-colors hover:border-border-military focus:border-accent-red focus:bg-bg-primary";

/** Small bar of controls shown above a block when it is hovered or selected. */
function BlockBar({ label, children, onDelete }: { label: string; children?: ReactNode; onDelete: () => void }) {
  return (
    <div
      contentEditable={false}
      className="absolute -top-3 right-3 z-10 flex items-center gap-1 rounded-lg border border-border-military bg-bg-card px-1.5 py-1 text-[11px] text-text-secondary opacity-0 shadow-lg transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
    >
      <span
        data-drag-handle
        className="cursor-grab px-1 font-semibold text-text-muted"
        title="Перетащите, чтобы переместить блок"
      >
        ⋮⋮ {label}
      </span>
      {children}
      <button
        type="button"
        onClick={onDelete}
        className="cursor-pointer rounded px-1.5 py-0.5 text-[#e06c60] hover:bg-failure/15"
        title="Удалить блок"
      >
        Удалить
      </button>
    </div>
  );
}

const VARIANTS: { value: CalloutVariant; label: string }[] = [
  { value: "info", label: "Инфо" },
  { value: "warning", label: "Внимание" },
  { value: "important", label: "Важно" },
];

export function CalloutView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const variant = node.attrs.variant as CalloutVariant;
  return (
    <NodeViewWrapper className={`group relative callout callout-${variant}`}>
      <BlockBar label="Выноска" onDelete={deleteNode}>
        {VARIANTS.map((v) => (
          <button
            key={v.value}
            type="button"
            onClick={() => updateAttributes({ variant: v.value })}
            aria-pressed={variant === v.value}
            className={`cursor-pointer rounded px-1.5 py-0.5 ${
              variant === v.value ? "bg-bg-card-hover text-text-primary" : "hover:text-text-primary"
            }`}
          >
            {v.label}
          </button>
        ))}
      </BlockBar>
      <NodeViewContent />
    </NodeViewWrapper>
  );
}

/** One editable list of short lines (pros or cons). */
function LineList({
  items,
  sign,
  badgeClass,
  placeholder,
  onChange,
}: {
  items: string[];
  sign: string;
  badgeClass: string;
  placeholder: string;
  onChange: (next: string[]) => void;
}) {
  return (
    <ul className={sign === "+" ? "formation-pros" : "formation-cons"}>
      {items.map((item, i) => (
        <li key={i} className="flex items-center gap-1">
          <span className={`formation-badge ${badgeClass}`}>{sign}</span>
          <input
            className={fieldClass}
            value={item}
            placeholder={placeholder}
            onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
          />
          <button
            type="button"
            onClick={() => onChange(items.filter((_, j) => j !== i))}
            className="cursor-pointer px-1 text-text-muted hover:text-[#e06c60]"
            aria-label="Удалить строку"
          >
            ×
          </button>
        </li>
      ))}
      <li>
        <button
          type="button"
          onClick={() => onChange([...items, ""])}
          className="cursor-pointer text-xs font-semibold text-text-muted hover:text-text-primary"
        >
          + добавить
        </button>
      </li>
    </ul>
  );
}

export function FormationView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const a = node.attrs as FormationAttrs;
  const { animations } = useContext(EditorAssetsContext);
  const [picking, setPicking] = useState(!a.gif);
  return (
    <NodeViewWrapper className="group relative" contentEditable={false}>
      <BlockBar label="Построение" onDelete={deleteNode}>
        <button
          type="button"
          onClick={() => setPicking((p) => !p)}
          className="cursor-pointer rounded px-1.5 py-0.5 hover:text-text-primary"
        >
          Сменить анимацию
        </button>
      </BlockBar>
      <div className="formation-card">
        {picking ? (
          <div className="mb-3 rounded-xl border border-border-military p-3">
            <p className="mb-2 text-xs text-text-secondary">Выберите анимацию построения:</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {animations.map((gif) => (
                <button
                  key={gif}
                  type="button"
                  onClick={() => {
                    updateAttributes({ gif });
                    setPicking(false);
                  }}
                  className={`cursor-pointer overflow-hidden rounded-lg border p-1 text-[10px] text-text-secondary hover:border-accent-red ${
                    gif === a.gif ? "border-accent-red" : "border-border-military"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/animations/${gif}`} alt="" className="aspect-square w-full object-contain" />
                  {gif.replace(/\.gif$/i, "")}
                </button>
              ))}
              {animations.length === 0 && (
                <p className="col-span-full text-xs text-text-muted">
                  В /public/animations нет GIF-файлов.
                </p>
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="formation-img block w-full cursor-pointer"
            onClick={() => setPicking(true)}
            title="Сменить анимацию"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/animations/${a.gif}`} alt={a.name} />
          </button>
        )}
        <input
          className={`formation-name ${fieldClass} text-center`}
          value={a.name}
          placeholder="Название построения"
          onChange={(e) => updateAttributes({ name: e.target.value })}
        />
        <textarea
          className={`formation-desc ${fieldClass} resize-y`}
          value={a.description}
          rows={2}
          placeholder="Краткое описание"
          onChange={(e) => updateAttributes({ description: e.target.value })}
        />
        <div className="formation-grid">
          <div>
            <h5 className="formation-pros-title">Плюсы</h5>
            <LineList
              items={a.pros}
              sign="+"
              badgeClass="formation-pro"
              placeholder="Преимущество"
              onChange={(pros) => updateAttributes({ pros })}
            />
          </div>
          <div>
            <h5 className="formation-cons-title">Минусы</h5>
            <LineList
              items={a.cons}
              sign="−"
              badgeClass="formation-con"
              placeholder="Недостаток"
              onChange={(cons) => updateAttributes({ cons })}
            />
          </div>
        </div>
      </div>
    </NodeViewWrapper>
  );
}

/** «https://youtu.be/ID», «...watch?v=ID» or a bare id → id. */
export function youtubeIdFrom(input: string): string {
  const match = input.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{6,})/);
  return (match ? match[1] : input).trim().replace(/[^A-Za-z0-9_-]/g, "");
}

export function YouTubeView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const videoId = node.attrs.videoId as string;
  const [draft, setDraft] = useState(videoId ? `https://youtu.be/${videoId}` : "");
  return (
    <NodeViewWrapper className="group relative" contentEditable={false}>
      <BlockBar label="Видео YouTube" onDelete={deleteNode} />
      <div className="rounded-xl border border-border-military p-3">
        <form
          className="mb-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            updateAttributes({ videoId: youtubeIdFrom(draft) });
          }}
        >
          <input
            className="w-full rounded-lg border border-border-military bg-bg-primary px-3 py-1.5 text-sm text-text-primary outline-none focus:border-accent-red"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ссылка на видео YouTube"
            autoFocus={!videoId}
          />
          <button
            type="submit"
            className="cursor-pointer rounded-lg bg-bg-card-hover px-3 text-xs font-semibold text-text-primary"
          >
            Показать
          </button>
        </form>
        {videoId ? (
          <div className="video-embed pointer-events-none">
            <iframe src={`https://www.youtube.com/embed/${videoId}`} title="Видео YouTube" />
          </div>
        ) : (
          <p className="text-xs text-text-muted">Вставьте ссылку и нажмите «Показать».</p>
        )}
      </div>
    </NodeViewWrapper>
  );
}

/** A button that opens the file picker and uploads the chosen image. */
function UploadButton({
  label,
  className,
  onUploaded,
}: {
  label: ReactNode;
  className: string;
  onUploaded: (url: string, file: File) => void;
}) {
  const { upload } = useContext(EditorAssetsContext);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className={className}
      >
        {busy ? "Загрузка..." : label}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          const url = await upload(file);
          setBusy(false);
          if (url) onUploaded(url, file);
        }}
      />
    </>
  );
}

const baseName = (file: File) => file.name.replace(/\.[^.]+$/, "");

export function ImageRowView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const images = node.attrs.images as PictureAttrs[];
  const set = (next: PictureAttrs[]) => updateAttributes({ images: next });
  return (
    <NodeViewWrapper className="group relative" contentEditable={false}>
      <BlockBar label="Ряд фото" onDelete={deleteNode} />
      <div className="image-row">
        {images.map((img, i) => (
          <figure key={i} className="relative m-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img.src} alt={img.alt} />
            <input
              className={`${fieldClass} mt-1 text-xs text-text-secondary`}
              value={img.alt}
              placeholder="Подпись (для незрячих и при наведении)"
              onChange={(e) => set(images.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))}
            />
            <button
              type="button"
              onClick={() => set(images.filter((_, j) => j !== i))}
              className="absolute right-1 top-1 cursor-pointer rounded bg-black/70 px-1.5 text-sm text-white hover:bg-failure"
              aria-label="Убрать фото"
            >
              ×
            </button>
          </figure>
        ))}
        {images.length < 4 && (
          <UploadButton
            label="+ Фото"
            className="flex min-h-32 cursor-pointer items-center justify-center rounded-lg border border-dashed border-border-military text-sm font-semibold text-text-secondary hover:border-text-muted hover:text-text-primary"
            onUploaded={(url, file) => set([...images, { src: url, alt: baseName(file) }])}
          />
        )}
      </div>
    </NodeViewWrapper>
  );
}

export function MarkerGridView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const markers = node.attrs.markers as MarkerAttrs[];
  const set = (next: MarkerAttrs[]) => updateAttributes({ markers: next });
  return (
    <NodeViewWrapper className="group relative" contentEditable={false}>
      <BlockBar label="Сетка значков" onDelete={deleteNode} />
      <div className="marker-grid">
        {markers.map((m, i) => (
          <div key={i} className="marker-card relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.src} alt={m.alt} />
            <input
              className={`${fieldClass} text-center text-xs`}
              value={m.label}
              placeholder="Подпись"
              onChange={(e) =>
                set(markers.map((x, j) => (j === i ? { ...x, label: e.target.value, alt: e.target.value } : x)))
              }
            />
            <button
              type="button"
              onClick={() => set(markers.filter((_, j) => j !== i))}
              className="absolute right-1 top-1 cursor-pointer rounded px-1 text-text-muted hover:text-[#e06c60]"
              aria-label="Удалить значок"
            >
              ×
            </button>
          </div>
        ))}
        <UploadButton
          label="+ Значок"
          className="marker-card cursor-pointer border border-dashed border-border-military text-sm font-semibold text-text-secondary hover:text-text-primary"
          onUploaded={(url, file) =>
            set([...markers, { src: url, alt: baseName(file), label: baseName(file) }])
          }
        />
      </div>
    </NodeViewWrapper>
  );
}
