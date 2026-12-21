<script lang="ts">
  import type { ToastFn, UploadResult } from "../../shared/types";
  import { api, errorMessage } from "../lib/api";
  import { assetUrl } from "../lib/format";
  import Icon from "./Icon.svelte";

  interface Props {
    kind: "card" | "mini" | "faction" | "map" | "gallery" | "feat";
    id: string;
    path: string | undefined;
    label: string;
    toast: ToastFn;
    onchange: (path: string, id?: string) => void;
  }

  const { kind, id, path, label, toast, onchange }: Props = $props();

  let input = $state<HTMLInputElement | null>(null);
  let uploading = $state(false);
  let failed = $state(false);
  let dragging = $state(false);
  let dragDepth = 0;

  const url = $derived.by(() => {
    if (path === "") return "";
    if (path) return assetUrl(path);
    if (!id) return "";
    if (kind === "card") return `/media/public/img/database/${id}.avif`;
    if (kind === "mini") return `/media/public/img/database/mini/${id}.avif`;
    if (kind === "map") return `/media/public/img/maps/${id}.avif`;
    if (kind === "feat") return `/media/public/img/feats/${id}.avif`;
    if (kind === "gallery") return `/media/assets/img/gallery/${id}.avif`;
    return "";
  });

  $effect(() => {
    url;
    failed = false;
  });

  function readAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error("Не удалось прочитать файл"));
      reader.readAsDataURL(file);
    });
  }

  async function upload(file: File): Promise<void> {
    if (kind === "faction" && file.type !== "image/svg+xml" && !file.name.endsWith(".svg")) {
      toast("Эмблема должна быть SVG", "warn");
      return;
    }
    if (kind !== "faction" && !file.type.startsWith("image/")) {
      toast("Нужен файл изображения", "warn");
      return;
    }
    const trimmedId = id.trim();
    if (kind !== "gallery" && !trimmedId) {
      toast("Сначала задайте id", "warn");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      toast("Файл больше 20 МБ", "error");
      return;
    }
    uploading = true;
    try {
      const dataUrl = await readAsDataUrl(file);
      const result = await api.post<UploadResult>(
        "/api/upload",
        {
          kind,
          id: trimmedId || undefined,
          filename: file.name,
          dataUrl,
        },
        120_000,
      );
      onchange(result.path, result.id);
      toast(
        kind === "faction"
          ? "Эмблема обновлена"
          : kind === "gallery"
            ? "Скриншот загружен"
            : "Изображение загружено",
      );
    } catch (cause) {
      toast(errorMessage(cause), "error");
    } finally {
      uploading = false;
      if (input) input.value = "";
    }
  }

  function hasFiles(event: DragEvent): boolean {
    return Array.from(event.dataTransfer?.types ?? []).includes("Files");
  }

  function onDragEnter(event: DragEvent): void {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth += 1;
    dragging = true;
  }

  function onDragOver(event: DragEvent): void {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  }

  function onDragLeave(event: DragEvent): void {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dragging = false;
  }

  function onDrop(event: DragEvent): void {
    event.preventDefault();
    dragDepth = 0;
    dragging = false;
    if (uploading) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) void upload(file);
  }
</script>

<!-- biome-ignore lint/a11y/useSemanticElements: fieldset ломает grid-разметку и вложенные кнопки -->
<div
  class="image-picker"
  role="group"
  aria-label={`Загрузка изображения: ${label}`}
  ondragenter={onDragEnter}
  ondragover={onDragOver}
  ondragleave={onDragLeave}
  ondrop={onDrop}
>
  <span class="field__label">{label}</span>
  <div class={["image-picker__preview", { "image-picker__preview--drag": dragging }]}>
    {#if url && !failed}
      <img src={url} alt="" onerror={() => (failed = true)} />
    {:else}
      <div class="image-picker__empty">
        {kind === "faction"
          ? "Нет эмблемы — загрузите SVG"
          : kind === "card"
            ? "Без картинки — будут инициалы"
            : kind === "mini"
              ? "Мини-иконка не добавлена"
              : kind === "gallery"
                ? "Скриншот ещё не загружен"
                : "Нет изображения"}
      </div>
    {/if}
    {#if dragging}
      <div class="image-picker__drop">
        <Icon name="image" size={18} />
        <span>Отпустите файл, чтобы загрузить</span>
      </div>
    {/if}
  </div>
  <div class="image-picker__actions">
    <button class="btn btn--ghost btn--xs" type="button" disabled={uploading} onclick={() => input?.click()}>
      <Icon name="image" size={14} />
      {uploading ? "Загрузка…" : path ? "Заменить" : "Загрузить"}
    </button>
    {#if kind === "card" && path !== ""}
      <button class="btn btn--ghost btn--xs" type="button" onclick={() => onchange("")}>
        Без картинки
      </button>
    {/if}
    {#if kind === "mini" && path !== ""}
      <button class="btn btn--ghost btn--xs" type="button" onclick={() => onchange("")}>
        Убрать иконку
      </button>
    {/if}
  </div>
  <div class="image-picker__hint">Файл можно перетащить в область предпросмотра.</div>
  <div class="image-picker__path">
    {#if kind === "gallery" && path === ""}
      Скриншот не загружен
    {:else if path === ""}
      Без изображения
    {:else}
      {path ||
        (kind === "card" && id
          ? `img/database/${id}.avif (по умолчанию)`
          : kind === "mini" && id
            ? `img/database/mini/${id}.avif (по умолчанию)`
            : kind === "map" && id
              ? `img/maps/${id}.avif (по умолчанию)`
              : kind === "feat" && id
                ? `img/feats/${id}.avif (по умолчанию)`
                : kind === "gallery" && id
                  ? `assets/img/gallery/${id}.avif (по умолчанию)`
                  : "—")}
    {/if}
  </div>
  <input
    bind:this={input}
    type="file"
    accept={kind === "faction" ? ".svg,image/svg+xml" : "image/*"}
    hidden
    onchange={(event) => {
      const file = event.currentTarget.files?.[0];
      if (file) void upload(file);
    }}
  />
</div>
